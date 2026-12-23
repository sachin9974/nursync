import { authorizeUser } from "../_shared/authorize-user.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  try {
    const { profile, adminClient } = await authorizeUser(req, ["hospital_admin"]);
    const body = await req.json();
    const invitationId = String(body.invitation_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitationId)) {
      return Response.json({ error: "Valid invitation_id is required" }, { status: 400, headers: corsHeaders });
    }

    let query = adminClient.from("user_invitations")
      .select("id, hospital_id, status, expires_at")
      .eq("id", invitationId);
    if (profile.role === "hospital_admin") query = query.eq("hospital_id", profile.hospital_id);

    const { data: invitation, error: invitationError } = await query.maybeSingle();
    if (invitationError || !invitation) {
      return Response.json({ error: "Invitation not found or access denied" }, { status: 404, headers: corsHeaders });
    }
    if (invitation.status !== "invited" || new Date(invitation.expires_at).getTime() <= Date.now()) {
      return Response.json({ error: "Invitation is not active or has expired. Do not resend this invitation." }, { status: 409, headers: corsHeaders });
    }

    // A single invitation can have multiple historical outbox rows. Select
    // the newest retryable row and pass its exact ID so manual retry cannot
    // accidentally resend older queue entries for the same invitation.
    const { data: outbox, error: outboxError } = await adminClient.from("notification_outbox")
      .select("id, status")
      .eq("hospital_id", invitation.hospital_id)
      .eq("invitation_id", invitation.id)
      .in("status", ["pending", "failed"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (outboxError || !outbox) {
      return Response.json({ error: "Existing retryable email queue record not found" }, { status: 404, headers: corsHeaders });
    }
    if (!["pending", "failed"].includes(outbox.status)) {
      return Response.json({ error: "Email is not pending or failed; current status: " + outbox.status }, { status: 409, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const workerSecret = Deno.env.get("NURSYNC_SECRET_KEY");
    if (!supabaseUrl || !workerSecret) {
      return Response.json({ error: "Email worker configuration is missing" }, { status: 500, headers: corsHeaders });
    }

    const response = await fetch(`${supabaseUrl}/functions/v1/send-invitation-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-worker-secret": workerSecret },
      body: JSON.stringify({ hospital_id: invitation.hospital_id, invitation_id: invitation.id, outbox_id: outbox.id }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || Number(result.failed || 0) > 0) {
      console.error("Scoped invitation retry failed", { invitation_id: invitation.id, status: response.status, failed: result.failed || 0, error: result.error || "worker delivery failure" });
      return Response.json({ success: false, error: "Email retry did not deliver. Verify the sender domain and check delivery logs.", worker_status: response.status, result }, { status: 502, headers: corsHeaders });
    }
    if (Number(result.sent || 0) === 0) {
      return Response.json({ success: false, error: "No email was sent. The queue may already be processing or no pending item remains.", result }, { status: 409, headers: corsHeaders });
    }
    return Response.json({ success: true, invitation_id: invitation.id, result }, { headers: corsHeaders });
  } catch (error) {
    console.error("Retry invitation email error", error instanceof Error ? error.message : String(error));
    return Response.json({ error: "Request could not be processed" }, { status: 500, headers: corsHeaders });
  }
});
