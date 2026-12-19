import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const clean = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");
    if (!url || !publishableKey || !secretKey) {
      return response({ error: "Server configuration missing." }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentication required." }, 401);
    }

    const token = authHeader.slice(7);
    const userClient = createClient(url, publishableKey);
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "Invalid session." }, 401);

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: caller, error: callerError } = await admin
      .from("profiles")
      .select("id,hospital_id,role,is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (callerError || !caller || caller.is_active !== true) {
      return response({ error: "Active HR account required." }, 403);
    }
    if (!["hr_manager", "hospital_admin"].includes(caller.role)) {
      return response({ error: "Only HR Manager or Hospital Admin can link staff IDs." }, 403);
    }
    if (!caller.hospital_id) return response({ error: "Hospital is not configured." }, 400);

    const body = await req.json().catch(() => ({}));
    const reservationId = clean(body.reservation_id);
    if (!reservationId) return response({ error: "Reservation ID is required." }, 400);

    const { data: reservation, error: reservationError } = await admin
      .from("staff_id_reservations")
      .select("id,hospital_id,temp_employee_id,email,mobile_number,status,linked_staff_id")
      .eq("id", reservationId)
      .eq("hospital_id", caller.hospital_id)
      .maybeSingle();

    if (reservationError || !reservation) return response({ error: "Reservation not found for this hospital." }, 404);
    if (reservation.status !== "reserved") return response({ error: "Only reserved IDs can be linked." }, 409);
    if (reservation.linked_staff_id) return response({ error: "This reservation is already linked." }, 409);

    const email = reservation.email.toLowerCase();
    const { data: staffRows, error: staffError } = await admin
      .from("nursing_staff")
      .select("id,user_id,employee_id,temp_employee_id,permanent_employee_id,onboarding_status,id_assigned_by,mobile_number,email,full_name")
      .eq("hospital_id", caller.hospital_id)
      .ilike("email", email)
      .limit(2);

    if (staffError) return response({ error: "Unable to verify existing staff record." }, 500);
    if (!staffRows || staffRows.length !== 1) {
      return response({ error: staffRows?.length ? "Multiple staff records use this email. Resolve duplicates before linking." : "No existing nursing staff record found for this email." }, 409);
    }

    const staff = staffRows[0];
    if (staff.permanent_employee_id) {
      return response({ error: "This Staff Nurse already has a permanent Employee ID. A new temporary ID cannot be linked." }, 409);
    }
    const editableStatuses = [null, "id_assigned", "profile_in_progress", "correction_required"];
    if (!editableStatuses.includes(staff.onboarding_status)) {
      return response({ error: "This staff profile has already been submitted or approved. Do not reset its onboarding status to link another ID." }, 409);
    }
    if (!staff.user_id) return response({ error: "Existing staff record has no linked login account." }, 409);

    const { data: staffProfile, error: staffProfileError } = await admin
      .from("profiles")
      .select("id,role,is_active,hospital_id")
      .eq("id", staff.user_id)
      .maybeSingle();

    if (staffProfileError || !staffProfile || staffProfile.is_active !== true ||
        staffProfile.role !== "staff_nurse" || staffProfile.hospital_id !== caller.hospital_id) {
      return response({ error: "Matched account is not an active Staff Nurse in this hospital." }, 409);
    }

    if (staff.mobile_number && staff.mobile_number !== reservation.mobile_number) {
      return response({ error: "Mobile number does not match the existing staff record. Correct it before linking." }, 409);
    }

    const { data: duplicateId, error: duplicateError } = await admin
      .from("nursing_staff")
      .select("id")
      .eq("hospital_id", caller.hospital_id)
      .or(`temp_employee_id.eq.${reservation.temp_employee_id},employee_id.eq.${reservation.temp_employee_id},permanent_employee_id.eq.${reservation.temp_employee_id}`)
      .neq("id", staff.id)
      .limit(1);

    if (duplicateError) return response({ error: "Unable to verify temporary ID uniqueness." }, 500);
    if (duplicateId?.length) return response({ error: "Temporary ID is already assigned to another staff record." }, 409);

    const oldValues = {
      employee_id: staff.employee_id,
      temp_employee_id: staff.temp_employee_id,
      mobile_number: staff.mobile_number,
      onboarding_status: staff.onboarding_status,
      id_assigned_by: staff.id_assigned_by,
    };

    const { error: staffUpdateError } = await admin
      .from("nursing_staff")
      .update({
        employee_id: reservation.temp_employee_id,
        temp_employee_id: reservation.temp_employee_id,
        mobile_number: reservation.mobile_number,
        onboarding_status: staff.onboarding_status || "id_assigned",
        id_assigned_by: staff.id_assigned_by || caller.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", staff.id)
      .eq("hospital_id", caller.hospital_id);

    if (staffUpdateError) {
      if (staffUpdateError.code === "23505") return response({ error: "Temporary ID conflicts with another employee ID." }, 409);
      return response({ error: "Unable to update existing staff record." }, 500);
    }

    const { data: linked, error: linkError } = await admin
      .from("staff_id_reservations")
      .update({ linked_staff_id: staff.id, updated_at: new Date().toISOString() })
      .eq("id", reservation.id)
      .eq("hospital_id", caller.hospital_id)
      .is("linked_staff_id", null)
      .select("id")
      .maybeSingle();

    if (linkError || !linked) {
      await admin.from("nursing_staff").update(oldValues).eq("id", staff.id).eq("hospital_id", caller.hospital_id);
      return response({ error: "Could not safely complete the link. Existing staff values were restored; refresh and retry." }, 409);
    }

    return response({
      success: true,
      message: "Reserved Employee ID linked to the existing Staff Nurse record. No duplicate account or staff record was created.",
      temp_employee_id: reservation.temp_employee_id,
      staff_name: staff.full_name,
      staff_id: staff.id,
    });
  } catch (error) {
    console.error("HR link reserved ID error:", error);
    return response({ error: "Internal server error." }, 500);
  }
});