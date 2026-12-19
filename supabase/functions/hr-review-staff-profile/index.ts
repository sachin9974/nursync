import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("NURSYNC_SECRET_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "Server configuration error" }, 500);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return respond({ error: "Authentication required" }, 401);

    const token = authHeader.slice(7).trim();
    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return respond({ error: "Invalid authentication" }, 401);

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id, hospital_id, role, is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError || !profile) return respond({ error: "User profile not found" }, 403);
    if (!profile.is_active) return respond({ error: "Account is inactive" }, 403);
    if (!["hr_manager", "hospital_admin"].includes(profile.role)) return respond({ error: "Permission denied" }, 403);
    if (!profile.hospital_id) return respond({ error: "Hospital not assigned" }, 403);

    const body = await req.json();
    const staffId = String(body.staff_id || "").trim();
    const decision = String(body.decision || "").trim();
    const remarks = String(body.remarks || "").trim();

    if (!staffId || !["approved", "correction_required"].includes(decision)) {
      return respond({ error: "Invalid profile review request" }, 400);
    }
    if (decision === "correction_required" && !remarks) {
      return respond({ error: "Please enter correction remarks" }, 400);
    }
    if (remarks.length > 1000) return respond({ error: "Remarks are too long" }, 400);

    const { data: staff, error: staffError } = await adminClient
      .from("nursing_staff")
      .select("id, onboarding_status")
      .eq("id", staffId)
      .eq("hospital_id", profile.hospital_id)
      .maybeSingle();

    if (staffError || !staff) return respond({ error: "Staff profile not found" }, 404);
    if (!["submitted", "under_review"].includes(staff.onboarding_status)) {
      return respond({ error: "This profile is not awaiting HR review", status: staff.onboarding_status }, 409);
    }

    const update = decision === "approved"
      ? {
          onboarding_status: "approved",
          approved_by: authData.user.id,
          approved_at: new Date().toISOString(),
          rejection_reason: null,
        }
      : {
          onboarding_status: "correction_required",
          approved_by: null,
          approved_at: null,
          rejection_reason: remarks,
        };

    const { error: updateError } = await adminClient
      .from("nursing_staff")
      .update(update)
      .eq("id", staffId)
      .eq("hospital_id", profile.hospital_id);

    if (updateError) {
      console.error("Staff profile review update failed:", updateError);
      return respond({ error: "Unable to save profile review" }, 400);
    }

    return respond({
      success: true,
      staff_id: staffId,
      onboarding_status: decision,
      message: decision === "approved"
        ? "Staff profile approved successfully."
        : "Correction request sent to the staff member.",
    });
  } catch (error) {
    console.error("HR staff profile review error:", error);
    return respond({ error: error instanceof Error ? error.message : "Internal server error" }, 400);
  }
});
