
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function encodeBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

async function encryptPayload(payload: object, secret: string) {
  const keyBytes = decodeBase64(secret);
  if (keyBytes.length !== 32) throw new Error("Invalid invitation encryption key");

  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return `v1.${encodeBase64(iv)}.${encodeBase64(new Uint8Array(encrypted))}`;
}

async function authorizeSuperintendent(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    throw new Error("Server configuration error");
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    throw new Error("Authentication required");
  }

  const token = authHeader.slice(7).trim();
  if (!token) throw new Error("Authentication required");

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) throw new Error("Invalid authentication");

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("id, hospital_id, role, is_active")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (profileError || !profile) throw new Error("User profile not found");
  if (!profile.is_active) throw new Error("Account is inactive");
  if (!profile.hospital_id) throw new Error("Hospital not assigned");
  if (profile.role !== "nursing_superintendent") throw new Error("Permission denied");

  return { user: authData.user, profile, adminClient };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const { user, profile, adminClient } = await authorizeSuperintendent(req);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const fullName = String(body.full_name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const targetRole = String(body.target_role ?? "").trim();

    if (fullName.length < 2 || fullName.length > 120) {
      return jsonResponse({ error: "Valid full name is required" }, 400);
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: "Valid email is required" }, 400);
    }
    if (!["deputy_superintendent", "ward_incharge"].includes(targetRole)) {
      return jsonResponse({ error: "Invalid target role" }, 400);
    }
    if (!profile.hospital_id) return jsonResponse({ error: "Hospital not assigned" }, 403);

    const encryptionKey = Deno.env.get("NURSYNC_INVITATION_ENCRYPTION_KEY");
    const appUrl = Deno.env.get("NURSYNC_APP_URL");
    const workerSecret = Deno.env.get("NURSYNC_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    if (!encryptionKey || !appUrl || !workerSecret || !supabaseUrl) {
      return jsonResponse({ error: "Required server configuration is missing" }, 500);
    }
    if (!appUrl.startsWith("https://")) {
      return jsonResponse({ error: "Application URL must use HTTPS" }, 500);
    }

    // Safe validation-only test: never creates an invitation or queues/sends email.
    if (body.dry_run === true) {
      return jsonResponse({
        success: true,
        dry_run: true,
        invitation_created: false,
        email_sent: false,
        email_worker_triggered: false,
        role: targetRole,
        message: "Dry run successful. No invitation was created and no email was sent.",
      });
    }

    const rawToken = encodeBase64(crypto.getRandomValues(new Uint8Array(32)))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
    const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawToken));
    const tokenHash = Array.from(new Uint8Array(hashBuffer))
      .map((byte) => byte.toString(16).padStart(2, "0")).join("");

    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const invitationUrl =
      `${appUrl.replace(/\/+$/, "")}/accept-invitation.html?token=${encodeURIComponent(rawToken)}`;

    const encryptedPayload = await encryptPayload({
      full_name: fullName,
      email,
      invitation_url: invitationUrl,
      role: targetRole,
      invitation_type: "normal_invitation",
    }, encryptionKey);

    const { data, error } = await adminClient.rpc(
      "nms_create_superintendent_role_invitation",
      {
        p_actor_id: user.id,
        p_full_name: fullName,
        p_email: email,
        p_target_role: targetRole,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
        p_encrypted_payload: encryptedPayload,
      },
    );

    if (error) {
      console.error("Invitation RPC failed:", error.message);
      return jsonResponse({ error: "Could not create invitation" }, 400);
    }

    const invitation = Array.isArray(data) ? data[0] : data;
    if (!invitation?.invitation_id) {
      return jsonResponse({ error: "Invitation was not created" }, 500);
    }

    let emailWorkerTriggered = false;
    let emailSent = false;
    let emailFailed = false;
    try {
      const workerResponse = await fetch(
        `${supabaseUrl}/functions/v1/send-invitation-email`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-worker-secret": workerSecret,
          },
          body: JSON.stringify({ hospital_id: profile.hospital_id, invitation_id: invitation.invitation_id }),
        },
      );
      const workerResult = await workerResponse.json().catch(() => ({}));
      emailWorkerTriggered = workerResponse.ok;
      emailSent = workerResponse.ok && Number(workerResult.sent || 0) > 0 && Number(workerResult.failed || 0) === 0;
      emailFailed = !workerResponse.ok || Number(workerResult.failed || 0) > 0;
      if (emailFailed) {
        console.error("Email worker returned status:", workerResponse.status);
      }
    } catch (error) {
      console.error("Email worker trigger failed:", error);
      emailFailed = true;
    }

    return jsonResponse({
      success: true,
      invitation_created: true,
      invitation_id: invitation.invitation_id,
      role: invitation.invited_role,
      invitation_type: invitation.invitation_type,
      email_worker_triggered: emailWorkerTriggered,
      email_sent: emailSent,
      email_delivery_status: emailSent ? "sent" : emailFailed ? "failed" : "pending",
      email_delivery_message: emailSent ? "Invitation email sent." : emailFailed ? "Invitation created, but email delivery failed. Verify the sender domain and retry." : "Invitation created; email remains queued.",
    });
  } catch (error) {
    console.error("Nursing role provisioning failed:", error);
    const message = error instanceof Error ? error.message : "";
    if (message === "Authentication required" || message === "Invalid authentication") {
      return jsonResponse({ error: "Authentication required" }, 401);
    }
    if (message === "Permission denied" || message === "Account is inactive" ||
        message === "Hospital not assigned") {
      return jsonResponse({ error: "Permission denied" }, 403);
    }
    return jsonResponse({ error: "Request could not be processed" }, 500);
  }
});
