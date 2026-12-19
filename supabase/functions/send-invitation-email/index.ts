
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-worker-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

async function decryptPayload(encrypted: string, secret: string) {
  const parts = encrypted.split(".");

  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted payload format");
  }

  const keyBytes = decodeBase64(secret);
  const iv = decodeBase64(parts[1]);
  const ciphertext = decodeBase64(parts[2]);

  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext,
  );

  return JSON.parse(new TextDecoder().decode(decrypted));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] || char);
}

function getInvitationContent(role: string, invitationType: string) {
  switch (role) {
    case "hospital_admin":
      return {
        title: "Hospital Administrator",
        subject: "Your NurSync Hospital Admin Invitation",
        message:
          "You have been invited to become the Hospital Administrator of a NurSync hospital.",
      };

    case "nursing_superintendent":
      return {
        title: "Nursing Superintendent",
        subject: "Your NurSync Nursing Superintendent Invitation",
        message:
          "You have been invited to join NurSync as a Nursing Superintendent.",
      };

    case "deputy_superintendent":
      return {
        title: "Deputy Superintendent",
        subject: "Your NurSync Deputy Superintendent Invitation",
        message:
          "You have been invited to join NurSync as a Deputy Superintendent.",
      };

    case "ward_incharge":
      return {
        title: "Ward Incharge",
        subject: "Your NurSync Ward Incharge Invitation",
        message:
          "You have been invited to join NurSync as a Ward Incharge.",
      };

    case "nursing_supervisor":
      return {
        title: "Nursing Supervisor",
        subject: "Your NurSync Nursing Supervisor Invitation",
        message: invitationType === "approved_request"
          ? "Your Nursing Supervisor account request has been approved."
          : "You have been invited to join NurSync as a Nursing Supervisor.",
      };

    default:
      throw new Error("Unsupported invitation role");
  }
}

Deno.serve(async (req) => {
  try {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json(
      { error: "Method not allowed" },
      { status: 405, headers: corsHeaders },
    );
  }

  const workerSecret = Deno.env.get("NURSYNC_SECRET_KEY");
  const suppliedSecret = req.headers.get("x-worker-secret");

  if (!workerSecret || suppliedSecret !== workerSecret) {
    return Response.json(
      { error: "Unauthorized" },
      { status: 401, headers: corsHeaders },
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const encryptionKey = Deno.env.get(
    "NURSYNC_INVITATION_ENCRYPTION_KEY",
  );

  const fromEmail = Deno.env.get("NURSYNC_EMAIL_FROM") ||
    "NurSync <onboarding@resend.dev>";

  if (!supabaseUrl || !resendKey || !encryptionKey) {
    console.error("Email worker configuration check failed", {
      SUPABASE_URL: Boolean(supabaseUrl),
      RESEND_API_KEY: Boolean(resendKey),
      NURSYNC_INVITATION_ENCRYPTION_KEY: Boolean(encryptionKey),
    });
    return Response.json(
      { error: "Required server secrets are missing" },
      { status: 500, headers: corsHeaders },
    );
  }

  const requestBody = await req.json().catch(() => ({}));
  const hospitalId = String(requestBody.hospital_id || "").trim();
  const invitationId = String(requestBody.invitation_id || "").trim();

  // Never process the global queue. Every call must target one invitation.
  if (!hospitalId || !invitationId) {
    return Response.json(
      { error: "hospital_id and invitation_id are required" },
      { status: 400, headers: corsHeaders },
    );
  }

  const supabase = createClient(supabaseUrl, workerSecret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: pending, error: fetchError } = await supabase
    .from("notification_outbox")
    .select("id, recipient_email, encrypted_payload, attempts")
    .eq("hospital_id", hospitalId)
    .eq("invitation_id", invitationId)
    .in("status", ["pending", "failed"])
    .order("created_at", { ascending: true })
    .limit(10);

  if (fetchError) {
    return Response.json(
      { error: "Could not read email queue" },
      { status: 500, headers: corsHeaders },
    );
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const item of pending || []) {
    const { data: claimed, error: claimError } = await supabase
      .from("notification_outbox")
      .update({
        status: "processing",
        attempts: (item.attempts || 0) + 1,
      })
      .eq("id", item.id)
      .in("status", ["pending", "failed"])
      .select("id")
      .maybeSingle();

    if (claimError || !claimed) {
      skipped++;
      continue;
    }

    try {
      const payload = await decryptPayload(
        item.encrypted_payload,
        encryptionKey,
      );

      const recipient = String(
        payload.email || item.recipient_email || "",
      );

      const fullName = String(
        payload.full_name || "User",
      );

      const invitationUrl = String(
        payload.invitation_url || "",
      );

      // Old supervisor invitations remain compatible.
      const role = String(
        payload.role || "nursing_supervisor",
      );

      const invitationType = String(
        payload.invitation_type || "normal_invitation",
      );

      if (!recipient || !invitationUrl.startsWith("https://")) {
        throw new Error("Invalid invitation recipient or URL");
      }

      const content = getInvitationContent(role, invitationType);

      const emailResponse = await fetch(
        "https://api.resend.com/emails",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [recipient],
            subject: content.subject,
            html: `
              <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#18385F;line-height:1.6">
                <h2 style="color:#2456A6">Welcome to NurSync</h2>

                <p>Hello ${escapeHtml(fullName)},</p>

                <p>${escapeHtml(content.message)}</p>

                <p>
                  <strong>Assigned Role:</strong>
                  ${escapeHtml(content.title)}
                </p>

                <p>
                  Use the secure button below to complete your account setup:
                </p>

                <p>
                  <a
                    href="${escapeHtml(invitationUrl)}"
                    style="display:inline-block;padding:12px 22px;background:#2456A6;color:#ffffff;text-decoration:none;border-radius:6px"
                  >
                    Accept Invitation
                  </a>
                </p>

                <p>This invitation link expires in 72 hours.</p>

                <p>
                  If you were not expecting this invitation,
                  please ignore this email.
                </p>

                <p>
                  Regards,<br>
                  NurSync Team
                </p>
              </div>
            `,
          }),
        },
      );

      const emailResult = await emailResponse.json();

      if (!emailResponse.ok) {
        throw new Error(
          emailResult.message || "Resend email delivery failed",
        );
      }

      const { error: updateError } = await supabase
        .from("notification_outbox")
        .update({
          status: "sent",
          provider_message_id: emailResult.id || null,
          sent_at: new Date().toISOString(),
          last_error: null,
        })
        .eq("id", item.id)
        .eq("status", "processing");

      if (updateError) {
        throw new Error(
          "Email sent, but queue status update failed",
        );
      }

      sent++;
    } catch (error) {
      console.error("Invitation email delivery failed", {
        outbox_id: item.id,
        error: error instanceof Error ? error.message : String(error),
      });
      await supabase
        .from("notification_outbox")
        .update({
          status: "failed",
          last_error: String(error).slice(0, 1000),
          next_attempt_at: new Date(
            Date.now() + 15 * 60 * 1000,
          ).toISOString(),
        })
        .eq("id", item.id)
        .eq("status", "processing");

      failed++;
    }
  }

  return Response.json(
    { success: true, sent, failed, skipped },
    { headers: corsHeaders },
  );
  } catch (error) {
    console.error("Email worker unhandled error", error instanceof Error ? error.message : String(error));
    return Response.json(
      { error: "Internal email worker error" },
      { status: 500, headers: corsHeaders },
    );
  }
});
