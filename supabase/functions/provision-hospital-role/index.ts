
import { authorizeUser } from "../_shared/authorize-user.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function encodeBase64(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value));
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

async function encryptPayload(payload: object, secret: string) {
  const keyBytes = decodeBase64(secret);
  if (keyBytes.length !== 32) {
    throw new Error("Invitation encryption key must decode to exactly 32 bytes");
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

  return `v1.${encodeBase64(iv)}.${encodeBase64(
    new Uint8Array(encrypted),
  )}`;
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
) {
  return Response.json(body, {
    status,
    headers: corsHeaders,
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    // 1. Authorize user
    const { user, profile, adminClient } = await authorizeUser(
      req,
      ["super_admin", "hospital_admin"],
    );

    // 2. Parse request
    const body = await req.json();

    const fullName = String(body.full_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const targetRole = String(body.target_role || "").trim();

    const verificationReference = String(
      body.verification_reference || "",
    ).trim();

    const dryRun = body.dry_run === true;

    // 3. Validate full name
    if (!fullName || fullName.length < 2 || fullName.length > 120) {
      return jsonResponse(
        { error: "Valid full name is required" },
        400,
      );
    }

    // 4. Validate email
    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return jsonResponse(
        { error: "Valid email is required" },
        400,
      );
    }

    // 5. Validate target role
    if (
      targetRole !== "hospital_admin" &&
      targetRole !== "nursing_superintendent"
    ) {
      return jsonResponse(
        { error: "Invalid target role" },
        400,
      );
    }

    // 6. Role restrictions
    if (
      profile.role === "super_admin" &&
      targetRole !== "hospital_admin"
    ) {
      return jsonResponse(
        { error: "Super Admin can invite only Hospital Admin" },
        403,
      );
    }

    if (
      profile.role === "hospital_admin" &&
      targetRole !== "nursing_superintendent"
    ) {
      return jsonResponse(
        {
          error:
            "Hospital Admin can invite only Nursing Superintendent",
        },
        403,
      );
    }

    // 7. Verification reference validation
    if (
      targetRole === "hospital_admin" &&
      (
        !verificationReference ||
        verificationReference.length < 3 ||
        verificationReference.length > 200
      )
    ) {
      return jsonResponse(
        {
          error:
            "Valid hospital verification reference is required",
        },
        400,
      );
    }

    if (
      targetRole === "nursing_superintendent" &&
      verificationReference
    ) {
      return jsonResponse(
        {
          error:
            "Verification reference is not allowed for this invitation",
        },
        400,
      );
    }

    // 8. Check server configuration
    const encryptionKey = Deno.env.get(
      "NURSYNC_INVITATION_ENCRYPTION_KEY",
    );

    const appUrl = Deno.env.get("NURSYNC_APP_URL");
    const workerSecret = Deno.env.get("NURSYNC_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    if (!encryptionKey || !appUrl || !workerSecret || !supabaseUrl) {
      return jsonResponse(
        { error: "Required server configuration is missing" },
        500,
      );
    }

    // 9. SAFE DRY RUN
    // No invitation record is created.
    // No notification is queued.
    // No email worker is called.
    if (dryRun) {
      return jsonResponse({
        success: true,
        dry_run: true,
        invitation_created: false,
        email_sent: false,
        email_worker_triggered: false,
        message:
          "Dry run successful. No invitation was created and no email was sent.",
        role: targetRole,
      });
    }

    // 10. Generate invitation token
    const rawToken = encodeBase64(
      crypto.getRandomValues(new Uint8Array(32)),
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");

    const tokenHashBuffer = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rawToken),
    );

    const tokenHash = Array.from(
      new Uint8Array(tokenHashBuffer),
    )
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const expiresAt = new Date(
      Date.now() + 72 * 60 * 60 * 1000,
    ).toISOString();

    const invitationType = targetRole === "hospital_admin"
      ? "initial_admin"
      : "normal_invitation";

    const invitationUrl =
      `${appUrl.replace(/\/+$/, "")}/accept-invitation.html?token=${encodeURIComponent(rawToken)}`;

    const encryptedPayload = await encryptPayload(
      {
        full_name: fullName,
        email,
        invitation_url: invitationUrl,
        role: targetRole,
        invitation_type: invitationType,
      },
      encryptionKey,
    );

    // 11. Create invitation in database
    const { data, error } = await adminClient.rpc(
      "nms_create_role_invitation",
      {
        p_actor_id: user.id,
        p_full_name: fullName,
        p_email: email,
        p_target_role: targetRole,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
        p_verification_reference:
          targetRole === "hospital_admin"
            ? verificationReference
            : null,
        p_encrypted_payload: encryptedPayload,
      },
    );

    if (error) {
      console.error(
        "Invitation creation failed:",
        error.message,
      );

      return jsonResponse(
        { error: error.message || "Could not create invitation" },
        400,
      );
    }

    const invitation = Array.isArray(data) ? data[0] : data;

    if (!invitation?.invitation_id) {
      return jsonResponse(
        { error: "Invitation was not created" },
        500,
      );
    }

    // 12. Trigger email worker only for real invitations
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
          body: JSON.stringify({ hospital_id: invitation.hospital_id, invitation_id: invitation.invitation_id }),
        },
      );

      const workerResult = await workerResponse.json().catch(() => ({}));
      emailWorkerTriggered = workerResponse.ok;
      emailSent = workerResponse.ok && Number(workerResult.sent || 0) > 0 && Number(workerResult.failed || 0) === 0;
      emailFailed = !workerResponse.ok || Number(workerResult.failed || 0) > 0;
    } catch (error) {
      emailFailed = true;
      console.error(
        "Email worker trigger failed:",
        error,
      );
    }

    // 13. Success response
    return jsonResponse({
      success: true,
      dry_run: false,
      invitation_created: true,
      invitation_id: invitation.invitation_id,
      role: invitation.invited_role,
      invitation_type: invitation.invitation_type,
      email_worker_triggered: emailWorkerTriggered,
      email_sent: emailSent,
      email_delivery_status: emailSent ? "sent" : emailFailed ? "failed" : "pending",
      message: emailSent ? "Invitation created and email sent." : emailFailed ? "Invitation created, but email delivery failed. Verify the sender domain and retry." : "Invitation created; email remains queued.",
    });

  } catch (error) {
    console.error("Provisioning error:", error);

    return jsonResponse(
      { error: "Request could not be processed" },
      500,
    );
  }
});