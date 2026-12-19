
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const clean = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  return value.trim() || null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("NURSYNC_SECRET_KEY");

    if (!url || !anonKey || !serviceKey) {
      return response({ error: "Server configuration missing" }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentication required" }, 401);
    }

    const token = authHeader.slice(7);

    const userClient = createClient(url, anonKey);
    const admin = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Verify login
    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return response({ error: "Invalid session" }, 401);
    }

    const callerId = authData.user.id;

    // Verify active HR profile
    const { data: caller, error: profileError } = await admin
      .from("profiles")
      .select("id, hospital_id, role, is_active")
      .eq("id", callerId)
      .maybeSingle();

    if (profileError || !caller || caller.is_active !== true) {
      return response({ error: "Active account required" }, 403);
    }

    if (
      !["hr_manager", "hospital_admin"]
        .includes(caller.role)
    ) {
      return response({ error: "Not authorized" }, 403);
    }

    const body = await req.json();

    const tempId = clean(body.temp_employee_id);
    const email = clean(body.email)?.toLowerCase();
    const mobile = clean(body.mobile_number);

    if (!tempId || !email || !mobile) {
      return response({ error: "All fields are required" }, 400);
    }

    if (!/^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$/.test(tempId)) {
      return response({ error: "Invalid Temporary Employee ID format" }, 400);
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return response({ error: "Invalid email address" }, 400);
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
      return response({ error: "Invalid mobile number" }, 400);
    }

    // Hospital is always taken from the verified profile.
    // Super Admin must explicitly select a hospital.
    const hospitalId =
      caller.role === "super_admin"
        ? clean(body.hospital_id)
        : caller.hospital_id;

    if (!hospitalId) {
      return response({ error: "Hospital selection required" }, 400);
    }

    const { data: hospital, error: hospitalError } = await admin
      .from("hospitals")
      .select("id")
      .eq("id", hospitalId)
      .maybeSingle();

    if (hospitalError || !hospital) {
      return response({ error: "Hospital not found" }, 404);
    }

    // Check duplicate in reservations
    const { data: duplicate, error: duplicateError } = await admin
      .from("staff_id_reservations")
      .select("id")
      .eq("hospital_id", hospitalId)
      .eq("temp_employee_id", tempId)
      .maybeSingle();

    if (duplicateError) {
      throw new Error("Could not verify existing reservations");
    }

    if (duplicate) {
      return response({ error: "Temporary ID already reserved" }, 409);
    }

    // Check existing staff records
    const { data: existingStaff, error: staffError } = await admin
      .from("nursing_staff")
      .select("id")
      .eq("hospital_id", hospitalId)
      .or(`temp_employee_id.eq.${tempId},employee_id.eq.${tempId},permanent_employee_id.eq.${tempId}`)
      .limit(1);

    if (staffError) {
      throw new Error("Could not verify existing staff IDs");
    }

    if (existingStaff?.length) {
      return response({ error: "Employee ID already exists" }, 409);
    }

    // Create reservation only. No Auth user or staff profile.
    const { data: reservation, error: insertError } = await admin
      .from("staff_id_reservations")
      .insert({
        hospital_id: hospitalId,
        temp_employee_id: tempId,
        email,
        mobile_number: mobile,
        status: "reserved",
        created_by: callerId,
      })
      .select("id, temp_employee_id, email, mobile_number, status, created_at")
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return response({ error: "Temporary ID already reserved" }, 409);
      }
      throw new Error("Reservation failed: " + insertError.message);
    }

    return response({
      success: true,
      message: "Temporary Employee ID reserved successfully",
      reservation,
    });

  } catch (error) {
    return response({
      error: error instanceof Error
        ? error.message
        : "Unexpected server error",
    }, 500);
  }
});
