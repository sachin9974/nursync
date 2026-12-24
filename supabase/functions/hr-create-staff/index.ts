import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const response = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const clean = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_";
  const random = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(random, byte => alphabet[byte % alphabet.length]).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  let admin: ReturnType<typeof createClient> | null = null;
  let createdUserId: string | null = null;
  let createdStaffId: string | null = null;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");
    if (!supabaseUrl || !publishableKey || !secretKey) {
      return response({ error: "Server configuration is missing." }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentication required." }, 401);
    }

    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    admin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await userClient.auth.getUser(authHeader.slice(7).trim());
    if (authError || !authData.user) return response({ error: "Invalid session." }, 401);

    const { data: caller, error: callerError } = await admin
      .from("profiles")
      .select("id,hospital_id,role,is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (callerError || !caller || caller.is_active !== true) {
      return response({ error: "Active HR account required." }, 403);
    }
    if (!["hr_manager", "hospital_admin"].includes(caller.role)) {
      return response({ error: "Only HR Manager or Hospital Admin can create Staff Nurse accounts." }, 403);
    }
    if (!caller.hospital_id) return response({ error: "Hospital is not assigned to this account." }, 400);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return response({ error: "Invalid request body." }, 400);
    }

    const fullName = clean(body.full_name);
    const tempId = clean(body.temp_employee_id).toUpperCase();
    const email = clean(body.email).toLowerCase();
    const mobile = clean(body.mobile_number);

    if (fullName.length < 2 || fullName.length > 120) {
      return response({ error: "Enter a valid employee full name." }, 400);
    }
    if (!/^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$/.test(tempId)) {
      return response({ error: "Invalid Temporary Employee ID format." }, 400);
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return response({ error: "Enter a valid login email address." }, 400);
    }
    if (!/^[0-9]{10}$/.test(mobile)) {
      return response({ error: "Enter a valid 10-digit mobile number." }, 400);
    }

    const { data: hospital, error: hospitalError } = await admin
      .from("hospitals")
      .select("id")
      .eq("id", caller.hospital_id)
      .maybeSingle();
    if (hospitalError || !hospital) return response({ error: "Hospital not found." }, 404);

    const { data: duplicateReservation, error: reservationCheckError } = await admin
      .from("staff_id_reservations")
      .select("id")
      .eq("hospital_id", caller.hospital_id)
      .eq("temp_employee_id", tempId)
      .maybeSingle();
    if (reservationCheckError) throw new Error("Unable to verify Employee ID availability.");
    if (duplicateReservation) return response({ error: "This Temporary Employee ID is already reserved." }, 409);

    const { data: duplicateStaffId, error: staffIdCheckError } = await admin
      .from("nursing_staff")
      .select("id")
      .eq("hospital_id", caller.hospital_id)
      .or(`temp_employee_id.eq.${tempId},employee_id.eq.${tempId},permanent_employee_id.eq.${tempId}`)
      .limit(1);
    if (staffIdCheckError) throw new Error("Unable to verify Employee ID availability.");
    if (duplicateStaffId?.length) return response({ error: "This Employee ID is already assigned." }, 409);

    const { data: duplicateStaffEmail, error: staffEmailCheckError } = await admin
      .from("nursing_staff")
      .select("id")
      .ilike("email", email)
      .limit(1);
    if (staffEmailCheckError) throw new Error("Unable to verify the employee email address.");
    if (duplicateStaffEmail?.length) return response({ error: "This email is already linked to a nursing staff record." }, 409);

    const temporaryPassword = generateTemporaryPassword();
    const { data: createdAuth, error: createAuthError } = await admin.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role: "staff_nurse",
        hospital_id: caller.hospital_id,
        employee_id: tempId,
      },
    });
    if (createAuthError || !createdAuth.user) {
      const duplicate = /already|exists|registered/i.test(createAuthError?.message || "");
      return response({
        error: duplicate
          ? "This email already has a NurSync login account. Use a different email or the existing-account workflow."
          : "Unable to create the login account. Please verify the email and try again.",
      }, duplicate ? 409 : 400);
    }
    createdUserId = createdAuth.user.id;

    const { error: profileInsertError } = await admin.from("profiles").insert({
      id: createdUserId,
      hospital_id: caller.hospital_id,
      full_name: fullName,
      email,
      role: "staff_nurse",
      is_active: true,
    });
    if (profileInsertError) throw new Error("Login account was created, but the staff profile could not be saved.");

    const { data: staff, error: staffInsertError } = await admin
      .from("nursing_staff")
      .insert({
        hospital_id: caller.hospital_id,
        user_id: createdUserId,
        employee_id: tempId,
        temp_employee_id: tempId,
        full_name: fullName,
        email,
        mobile_number: mobile,
        onboarding_status: "id_assigned",
        id_assigned_by: caller.id,
        employment_status: "active",
      })
      .select("id")
      .single();
    if (staffInsertError || !staff) {
      throw new Error("Login account was created, but the nursing staff record could not be saved.");
    }
    createdStaffId = staff.id;

    const { error: reservationInsertError } = await admin.from("staff_id_reservations").insert({
      hospital_id: caller.hospital_id,
      temp_employee_id: tempId,
      email,
      mobile_number: mobile,
      status: "invited",
      created_by: caller.id,
      linked_staff_id: staff.id,
      invited_at: new Date().toISOString(),
    });
    if (reservationInsertError) {
      throw new Error("Login account was created, but the Employee ID reservation could not be saved.");
    }

    return response({
      success: true,
      message: "Staff Nurse login account and temporary Employee ID created successfully.",
      full_name: fullName,
      temp_employee_id: tempId,
      email,
      temporary_password: temporaryPassword,
      mobile_number: mobile,
      onboarding_status: "id_assigned",
      account_created: true,
      email_sent: false,
      whatsapp_sent: false,
    });
  } catch (error) {
    console.error("HR create staff account failed:", error);

    // Best-effort rollback prevents a half-created login/staff record.
    if (admin && createdStaffId) {
      const { error: staffRollbackError } = await admin.from("nursing_staff").delete().eq("id", createdStaffId);
      if (staffRollbackError) console.error("Staff rollback failed:", staffRollbackError);
    }
    if (admin && createdUserId) {
      const { error: userRollbackError } = await admin.auth.admin.deleteUser(createdUserId);
      if (userRollbackError) console.error("Auth user rollback failed:", userRollbackError);
    }
    return response({ error: error instanceof Error ? error.message : "Unable to create employee account." }, 500);
  }
});
