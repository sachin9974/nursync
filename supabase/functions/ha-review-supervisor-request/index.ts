
import { authorizeUser } from "../_shared/authorize-user.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(data: unknown, status = 200) {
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

  if (!secret) {
    throw new Error("Invitation encryption is not configured");
  }

  const keyBytes = fromBase64(secret);

  if (keyBytes.length !== 32) {
    throw new Error("Invalid invitation encryption key");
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
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const { profile, adminClient } = await authorizeUser(
      req,
      ["hospital_admin"],
    );

    const body = await req.json();

    const requestId = String(body.request_id ?? "").trim();
    const decision = String(body.decision ?? "").trim().toLowerCase();
    const reason = String(body.decision_reason ?? "").trim();

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(requestId)) {
      return jsonResponse({ error: "Invalid request ID" }, 400);
    }

    if (!["approved", "rejected"].includes(decision)) {
      return jsonResponse({ error: "Invalid decision" }, 400);
    }

    if (
      decision === "rejected" &&
      (reason.length < 3 || reason.length > 1000)
    ) {
      return jsonResponse(
        { error: "Rejection reason must be 3–1000 characters" },
        400,
      );
    }

    let tokenHash: string | null = null;
    let expiresAt: string | null = null;
    let encryptedPayload: string | null = null;

    if (decision === "approved") {
      // Read invitation details from the database, not frontend input.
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
        return jsonResponse(
          { error: "Pending request not found" },
          404,
        );
      }

      const rawToken = base64Url(
        crypto.getRandomValues(new Uint8Array(32)),
      );

      tokenHash = await sha256(rawToken);

      const expiry = new Date(Date.now() + 72 * 60 * 60 * 1000);
      expiresAt = expiry.toISOString();

      const appUrl = Deno.env.get("NURSYNC_APP_URL");

      if (!appUrl) {
        throw new Error("Application URL is not configured");
      }

      const baseUrl = appUrl.endsWith("/") ? appUrl : `${appUrl}/`;
      const invitationUrl = new URL("accept-invitation.html", baseUrl);
      invitationUrl.searchParams.set("token", rawToken);

      encryptedPayload = await encryptPayload({
        full_name: request.full_name,
        email: request.email,
        invitation_url: invitationUrl.toString(),
      });
    }

    // Review request and create invitation atomically through RPC.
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
      console.error("Request review RPC failed:", reviewError.message);

      return jsonResponse(
        { error: "Request review failed. Please refresh and try again." },
        400,
      );
    }

    // Trigger email worker after successful approval.
    // Email failure must not reverse the approved request.
    let emailDeliveryTriggered = false;

    if (decision === "approved" && invitationId) {
      try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const workerSecret = Deno.env.get("NURSYNC_SECRET_KEY");

        if (!supabaseUrl || !workerSecret) {
          throw new Error("Email worker configuration missing");
        }

        const emailResponse = await fetch(
          `${supabaseUrl.replace(/\/$/, "")}/functions/v1/send-invitation-email`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-worker-secret": workerSecret,
            },
            body: JSON.stringify({}),
          },
        );

        if (emailResponse.ok) {
          const emailResult = await emailResponse.json();

          emailDeliveryTriggered = emailResult.success === true;

          if (!emailDeliveryTriggered) {
            console.error("Email worker returned an unsuccessful result");
          }
        } else {
          console.error(
            "Email worker failed:",
            emailResponse.status,
            await emailResponse.text(),
          );
        }
      } catch (emailError) {
        console.error("Email delivery trigger error:", emailError);
      }
    }

    return jsonResponse({
      success: true,
      status: decision,
      invitation_id: invitationId ?? null,
      email_delivery_triggered: emailDeliveryTriggered,
      message: decision === "approved"
        ? emailDeliveryTriggered
          ? "Request approved. Email delivery worker processed the queue."
          : "Request approved. Invitation is queued; email delivery needs attention."
        : "Supervisor request rejected.",
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unexpected server error";

    console.error("HA review function error:", message);

    if (
      message.includes("Authentication") ||
      message.includes("Invalid authentication")
    ) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    if (
      message.includes("Permission denied") ||
      message.includes("inactive")
    ) {
      return jsonResponse({ error: "Permission denied" }, 403);
    }

    return jsonResponse(
      { error: "Server configuration or processing error" },
      500,
    );
  }
});
