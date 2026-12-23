import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");
    if (!supabaseUrl || !publishableKey || !secretKey) {
      return response({ error: "Server configuration error" }, 500);
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return response({ error: "Authentication required" }, 401);
    }

    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await userClient.auth.getUser(
      authorization.slice(7).trim(),
    );
    if (authError || !authData.user) return response({ error: "Invalid authentication" }, 401);

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id, hospital_id, role, is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError || !profile) return response({ error: "User profile not found" }, 403);
    if (!profile.is_active || profile.role !== "nursing_superintendent" || !profile.hospital_id) {
      return response({ error: "Permission denied" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const invitationId = String(body.invitation_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitationId)) {
      return response({ error: "Valid invitation ID is required" }, 400);
    }

    const { data: invitation, error: invitationError } = await adminClient
      .from("user_invitations")
      .select("id, hospital_id, invited_by, role, status, expires_at")
      .eq("id", invitationId)
      .eq("hospital_id", profile.hospital_id)
      .eq("invited_by", authData.user.id)
      .maybeSingle();

    if (invitationError || !invitation) return response({ error: "Invitation not found" }, 404);
    if (!["deputy_superintendent", "ward_incharge"].includes(invitation.role)) {
      return response({ error: "Invitation role is not eligible for NS retry" }, 403);
    }
    if (invitation.status !== "invited" || new Date(invitation.expires_at).getTime() <= Date.now()) {
      return response({ error: "Only active, unexpired invitations can be retried" }, 409);
    }

    const { data: outbox, error: outboxError } = await adminClient
      .from("notification_outbox")
      .select("id, status, attempts")
      .eq("hospital_id", profile.hospital_id)
      .eq("invitation_id", invitationId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (outboxError || !outbox) return response({ error: "Invitation email queue item not found" }, 404);
    if (outbox.status !== "failed") {
      return response({ error: "Only failed invitation emails can be retried" }, 409);
    }
    if (Number(outbox.attempts || 0) >= 5) {
      return response({ error: "Maximum email retry attempts reached" }, 429);
    }

    const { data: queued, error: queueError } = await adminClient
      .from("notification_outbox")
      .update({ status: "pending", next_attempt_at: new Date().toISOString(), last_error: null })
      .eq("id", outbox.id)
      .eq("hospital_id", profile.hospital_id)
      .eq("status", "failed")
      .lt("attempts", 5)
      .select("id")
      .maybeSingle();

    if (queueError || !queued) {
      return response({ error: "Email retry could not be queued; refresh and try again" }, 409);
    }

    const workerResponse = await fetch(
      `${supabaseUrl}/functions/v1/send-invitation-email`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-worker-secret": secretKey,
        },
        body: JSON.stringify({
          hospital_id: profile.hospital_id,
          invitation_id: invitationId,
          outbox_id: outbox.id,
        }),
      },
    );
    const workerResult = await workerResponse.json().catch(() => ({}));

    if (!workerResponse.ok) {
      await adminClient
        .from("notification_outbox")
        .update({
          status: "failed",
          last_error: "Email worker could not process the retry.",
          next_attempt_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        })
        .eq("id", outbox.id)
        .eq("status", "pending");
      return response({ error: "Email retry could not be processed" }, 502);
    }

    const sent = Number(workerResult.sent || 0) > 0 && Number(workerResult.failed || 0) === 0;
    return response({
      success: true,
      email_sent: sent,
      email_delivery_status: sent ? "sent" : Number(workerResult.failed || 0) > 0 ? "failed" : "pending",
      message: sent
        ? "Invitation email sent."
        : "Retry processed; email delivery is not confirmed.",
    });
  } catch (error) {
    console.error("NS invitation email retry failed:", error instanceof Error ? error.message : String(error));
    return response({ error: "Invitation email retry could not be processed" }, 500);
  }
});
