
import { authorizeUser } from "../_shared/authorize-user.ts";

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  try {
    const { profile, adminClient } = await authorizeUser(
      req,
      ["staff_nurse"],
    );

    const body = await req.json();

    const fullName = String(body.full_name ?? "").trim();
    const dateOfBirth = String(body.date_of_birth ?? "").trim();
    const gender = String(body.gender ?? "").trim();
    const mobile = String(body.mobile_number ?? "").trim();
    const address = String(body.address ?? "").trim();
    const qualification = String(body.qualification ?? "").trim();
    const registrationNumber =
      String(body.registration_number ?? "").trim();
    const registrationAuthority =
      String(body.registration_authority ?? "").trim();

    const registrationExpiry =
      body.registration_expiry_date
        ? String(body.registration_expiry_date).trim()
        : null;

    const bloodGroup = String(body.blood_group ?? "").trim();
    const experienceYears =
      body.experience_years === "" ||
      body.experience_years === null ||
      body.experience_years === undefined
        ? null
        : Number(body.experience_years);

    const emergencyName =
      String(body.emergency_contact_name ?? "").trim();
    const emergencyNumber =
      String(body.emergency_contact_number ?? "").trim();
    const emergencyRelationship =
      String(body.emergency_contact_relationship ?? "").trim();

    if (
      !fullName ||
      !dateOfBirth ||
      !gender ||
      !mobile ||
      !address ||
      !qualification ||
      !registrationNumber ||
      !registrationAuthority ||
      !emergencyName ||
      !emergencyNumber
    ) {
      return response(
        { error: "Please complete all required profile fields." },
        400,
      );
    }

    if (fullName.length < 2 || fullName.length > 150) {
      return response({ error: "Invalid full name." }, 400);
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
      return response({ error: "Invalid mobile number." }, 400);
    }

    if (!/^[0-9]{10}$/.test(emergencyNumber)) {
      return response(
        { error: "Invalid emergency contact number." },
        400,
      );
    }

    if (
      !["male", "female", "other"].includes(gender.toLowerCase())
    ) {
      return response({ error: "Invalid gender selection." }, 400);
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ||
      Number.isNaN(Date.parse(dateOfBirth))
    ) {
      return response({ error: "Invalid date of birth." }, 400);
    }

    if (
      registrationExpiry &&
      (
        !/^\d{4}-\d{2}-\d{2}$/.test(registrationExpiry) ||
        Number.isNaN(Date.parse(registrationExpiry))
      )
    ) {
      return response(
        { error: "Invalid registration expiry date." },
        400,
      );
    }

    if (
      experienceYears !== null &&
      (
        !Number.isFinite(experienceYears) ||
        experienceYears < 0 ||
        experienceYears > 60
      )
    ) {
      return response({ error: "Invalid experience years." }, 400);
    }

    const { data: staff, error: staffError } = await adminClient
      .from("nursing_staff")
      .select("id, onboarding_status")
      .eq("user_id", profile.id)
      .eq("hospital_id", profile.hospital_id)
      .maybeSingle();

    if (staffError || !staff) {
      console.error("Staff record lookup failed:", staffError);
      return response(
        { error: "Your linked nursing staff record was not found." },
        404,
      );
    }

    const currentStatus = staff.onboarding_status;

    const editableStatuses = [
      null,
      "id_assigned",
      "correction_required",
      "rejected",
    ];

    if (!editableStatuses.includes(currentStatus)) {
      return response(
        {
          error:
            "Your profile cannot be submitted in its current onboarding status.",
          status: currentStatus,
        },
        409,
      );
    }

    const { error: updateError } = await adminClient
      .from("nursing_staff")
      .update({
        full_name: fullName,
        date_of_birth: dateOfBirth,
        gender: gender.toLowerCase(),
        mobile_number: mobile,
        address,
        qualification,
        registration_number: registrationNumber,
        registration_authority: registrationAuthority,
        registration_expiry_date: registrationExpiry,
        blood_group: bloodGroup || null,
        experience_years: experienceYears,
        emergency_contact_name: emergencyName,
        emergency_contact_number: emergencyNumber,
        emergency_contact_relationship:
          emergencyRelationship || null,
        onboarding_status: "profile_submitted",
        profile_submitted_at: new Date().toISOString(),
      })
      .eq("id", staff.id)
      .eq("user_id", profile.id)
      .eq("hospital_id", profile.hospital_id);

    if (updateError) {
      console.error("Profile submission update failed:", updateError);
      return response(
        { error: "Unable to submit your profile. Please try again." },
        400,
      );
    }

    return response({
      success: true,
      message: "Your profile has been submitted for HR verification.",
      onboarding_status: "profile_submitted",
    });
  } catch (error) {
    console.error("Staff onboarding submission error:", error);

    const message = error instanceof Error
      ? error.message
      : "Internal server error";

    const status =
      message === "Authentication required" ||
      message === "Invalid authentication"
        ? 401
        : message === "Permission denied" ||
            message === "Account is inactive"
          ? 403
          : 400;

    return response({ error: message }, status);
  }
});

