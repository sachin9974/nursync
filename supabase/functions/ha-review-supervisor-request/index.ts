
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sha256(value: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function encryptPayload(payload: object): Promise<string> {
  const secret = Deno.env.get("NURSYNC_INVITATION_ENCRYPTION_KEY");

  if (!secret) throw new Error("Encryption not configured");

  const keyBytes = fromBase64(secret);

  if (keyBytes.length !== 32) {
    throw new Error("Invalid encryption key");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(payload)),
  );

  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(encrypted))}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");

    if (!supabaseUrl || !publishableKey || !secretKey) {
      return response({ error: "Server configuration error" }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentication required" }, 401);
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return response({ error: "Authentication required" }, 401);
    }

    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return response({ error: "Invalid authentication" }, 401);
    }

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id, hospital_id, role, is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return response({ error: "User profile not found" }, 403);
    }

    if (
      !profile.is_active ||
      !profile.hospital_id ||
      profile.role !== "hospital_admin"
    ) {
      return response({ error: "Permission denied" }, 403);
    }

    const body = await req.json();

    const requestId = String(body.request_id ?? "").trim();
    const decision = String(body.decision ?? "").trim().toLowerCase();
    const reason = String(body.decision_reason ?? "").trim();

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(requestId)) {
      return response({ error: "Invalid request ID" }, 400);
    }

    if (!["approved", "rejected"].includes(decision)) {
      return response({ error: "Invalid decision" }, 400);
    }

    if (
      decision === "rejected" &&
      (reason.length < 3 || reason.length > 1000)
    ) {
      return response(
        { error: "Rejection reason must be 3–1000 characters" },
        400,
      );
    }

    let tokenHash: string | null = null;
    let expiresAt: string | null = null;
    let encryptedPayload: string | null = null;

    if (decision === "approved") {
      const { data: request, error: requestError } = await adminClient
        .from("nursing_role_requests")
        .select("full_name, email")
        .eq("id", requestId)
        .eq("hospital_id", profile.hospital_id)
        .eq("status", "pending")
        .maybeSingle();

      if (requestError) {
        throw new Error("Unable to read request");
      }

      if (!request) {
        return response({ error: "Pending request not found" }, 404);
      }

      const rawToken = base64Url(
        crypto.getRandomValues(new Uint8Array(32)),
      );

      tokenHash = await sha256(rawToken);

      expiresAt = new Date(
        Date.now() + 72 * 60 * 60 * 1000,
      ).toISOString();

      const appUrl = Deno.env.get("NURSYNC_APP_URL");

      if (!appUrl) {
        throw new Error("Application URL not configured");
      }

      const baseUrl = appUrl.endsWith("/") ? appUrl : `${appUrl}/`;
      const invitationUrl = new URL(
        "accept-invitation.html",
        baseUrl,
      );

      invitationUrl.searchParams.set("token", rawToken);

      encryptedPayload = await encryptPayload({
        full_name: request.full_name,
        email: request.email,
        invitation_url: invitationUrl.toString(),
        role: "assistant_nursing_superintendent",
        invitation_type: "approved_request",
      });
    }

    const { data: invitationId, error: reviewError } =
      await adminClient.rpc("nms_review_supervisor_request", {
        p_request_id: requestId,
        p_actor_id: profile.id,
        p_hospital_id: profile.hospital_id,
        p_decision: decision,
        p_decision_reason: decision === "rejected" ? reason : null,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
        p_encrypted_payload: encryptedPayload,
      });

    if (reviewError) {
      console.error("Review RPC failed:", reviewError.message);

      return response({
        error: "Request review failed. Please refresh and try again.",
      }, 400);
    }

    let emailWorkerTriggered = false;
    let emailSent = false;
    let emailFailed = false;

    if (decision === "approved" && invitationId) {
      try {
        const workerSecret = secretKey;
        if (!workerSecret) {
          emailFailed = true;
        } else {
          const workerResponse = await fetch(
            `${supabaseUrl}/functions/v1/send-invitation-email`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-worker-secret": workerSecret,
              },
              body: JSON.stringify({
                hospital_id: profile.hospital_id,
                invitation_id: invitationId,
              }),
            },
          );
          const workerResult = await workerResponse.json().catch(() => ({}));
          emailWorkerTriggered = workerResponse.ok;
          emailSent = workerResponse.ok &&
            Number(workerResult.sent || 0) > 0 &&
            Number(workerResult.failed || 0) === 0;
          emailFailed = !workerResponse.ok || Number(workerResult.failed || 0) > 0;
          if (emailFailed) {
            console.error("Assistant Nursing Superintendent invitation email delivery failed", {
              invitation_id: invitationId,
              worker_status: workerResponse.status,
              failed: workerResult.failed || 0,
            });
          }
        }
      } catch (error) {
        emailFailed = true;
        console.error("Assistant Nursing Superintendent invitation email trigger failed:", error);
      }
    }

    return response({
      success: true,
      status: decision,
      invitation_id: invitationId ?? null,
      email_worker_triggered: emailWorkerTriggered,
      email_sent: emailSent,
      email_delivery_status: decision !== "approved" ? "not_required" : emailSent ? "sent" : emailFailed ? "failed" : "pending",
      message: decision !== "approved"
        ? "Assistant Nursing Superintendent request rejected."
        : emailSent
          ? "Request approved and invitation email sent."
          : emailFailed
            ? "Request approved, but invitation email delivery failed. Verify the sender domain and retry."
            : "Request approved; invitation email remains queued.",
    });
  } catch (error) {
    console.error("Function error:", error);

    return response({
      error: "Server configuration or processing error",
    }, 500);
  }
});
