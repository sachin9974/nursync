
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function authorizeUser(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) throw new Error("Server configuration error");

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) throw new Error("Authentication required");
  const token = authHeader.slice(7).trim();
  if (!token) throw new Error("Authentication required");

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) throw new Error("Invalid authentication");

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("id, hospital_id, role, is_active")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (profileError || !profile) throw new Error("User profile not found");
  if (!profile.is_active) throw new Error("Account is inactive");
  if (profile.role !== "super_admin" && !profile.hospital_id) throw new Error("Hospital not assigned");
  if (profile.role !== "staff_nurse") throw new Error("Permission denied");
  return { profile, adminClient };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const { profile, adminClient } = await authorizeUser(req);
    const body = await req.json();

    const fullName = String(body.full_name ?? "").trim();
    const dateOfBirth = String(body.date_of_birth ?? "").trim();
    const gender = String(body.gender ?? "").trim();
    const mobile = String(body.mobile_number ?? "").trim();
    const address = String(body.address ?? "").trim();
    const qualification = String(body.qualification ?? "").trim();
    const registrationNumber = String(body.registration_number ?? "").trim();
    const registrationAuthority = String(body.registration_authority ?? "").trim();
    const registrationExpiry = body.registration_expiry_date ? String(body.registration_expiry_date).trim() : null;
    const bloodGroup = String(body.blood_group ?? "").trim();
    const experienceYears = body.experience_years === "" || body.experience_years == null ? null : Number(body.experience_years);
    const previouslyEmployed = body.previously_employed === true;
    const emergencyName = String(body.emergency_contact_name ?? "").trim();
    const emergencyNumber = String(body.emergency_contact_number ?? "").trim();
    const emergencyRelationship = String(body.emergency_contact_relationship ?? "").trim();

    if (!fullName || !dateOfBirth || !gender || !mobile || !address || !qualification ||
        !registrationNumber || !registrationAuthority || !emergencyName || !emergencyNumber) {
      return response({ error: "Please complete all required profile fields." }, 400);
    }
    if (fullName.length < 2 || fullName.length > 150) return response({ error: "Invalid full name." }, 400);
    if (!/^[0-9]{10}$/.test(mobile)) return response({ error: "Invalid mobile number." }, 400);
    if (!/^[0-9]{10}$/.test(emergencyNumber)) return response({ error: "Invalid emergency contact number." }, 400);
    if (!["male", "female", "other"].includes(gender.toLowerCase())) return response({ error: "Invalid gender selection." }, 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || Number.isNaN(Date.parse(dateOfBirth))) {
      return response({ error: "Invalid date of birth." }, 400);
    }
    if (registrationExpiry && (!/^\d{4}-\d{2}-\d{2}$/.test(registrationExpiry) ||
        Number.isNaN(Date.parse(registrationExpiry)))) {
      return response({ error: "Invalid registration expiry date." }, 400);
    }
    if (experienceYears !== null && (!Number.isFinite(experienceYears) || experienceYears < 0 || experienceYears > 60)) {
      return response({ error: "Invalid experience years." }, 400);
    }

    const { data: staff, error: staffError } = await adminClient
      .from("nursing_staff")
      .select("id, onboarding_status, experience_years, previously_employed")
      .eq("user_id", profile.id)
      .eq("hospital_id", profile.hospital_id)
      .maybeSingle();

    if (staffError || !staff) {
      console.error("Staff record lookup failed:", staffError);
      return response({ error: "Your linked nursing staff record was not found." }, 404);
    }

    const editableStatuses = [null, "id_assigned", "profile_in_progress", "correction_required"];
    if (!editableStatuses.includes(staff.onboarding_status)) {
      return response({
        error: "Your profile cannot be submitted in its current onboarding status.",
        status: staff.onboarding_status,
      }, 409);
    }

    const requiredDocuments = [
      { type: "identity_document", label: "Identity Proof" },
      { type: "passport_photo", label: "Passport Size Photo" },
      { type: "class_10_certificate", label: "Class 10 Marksheet / Certificate" },
      { type: "class_12_certificate", label: "Class 12 Marksheet / Certificate" },
      { type: "qualification_certificate", label: "Nursing Qualification Certificate" },
      { type: "nursing_marksheet", label: "Nursing Qualification Marksheet / Transcript" },
      { type: "nursing_registration", label: "Nursing Registration Certificate" },
    ];
    if (experienceYears !== null && experienceYears > 0) {
      requiredDocuments.push({ type: "experience_certificate", label: "Experience Certificate" });
    }
    if (previouslyEmployed) {
      requiredDocuments.push({ type: "relieving_letter", label: "Relieving Letter" });
    }

    const { data: documents, error: documentsError } = await adminClient
      .from("staff_documents")
      .select("id,document_type,verification_status,uploaded_at")
      .eq("staff_id", staff.id)
      .eq("hospital_id", profile.hospital_id)
      .order("uploaded_at", { ascending: false })
      .order("id", { ascending: false });

    if (documentsError) {
      console.error("Required document lookup failed:", documentsError);
      return response({ error: "Unable to verify uploaded documents. Please try again." }, 500);
    }

    // A rejected older upload must not satisfy the requirement when no valid
    // replacement exists. Use only the latest upload for each document type.
    const latestDocumentByType = new Map<string, { verification_status: string | null }>();
    for (const document of documents || []) {
      if (!latestDocumentByType.has(document.document_type)) {
        latestDocumentByType.set(document.document_type, {
          verification_status: document.verification_status ?? null,
        });
      }
    }
    const acceptableStatuses = new Set(["pending", "approved"]);
    const uploadedTypes = new Set(
      [...latestDocumentByType.entries()]
        .filter(([, document]) => acceptableStatuses.has(document.verification_status ?? ""))
        .map(([type]) => type),
    );
    const missingDocuments = requiredDocuments.filter((document) => !uploadedTypes.has(document.type));

    if (missingDocuments.length) {
      return response({
        error: "Upload all required documents before submitting your profile: " +
          missingDocuments.map((document) => document.label).join(", "),
        missing_documents: missingDocuments.map((document) => document.type),
      }, 400);
    }

    // Re-check the editable state in the UPDATE itself. The earlier read is
    // not sufficient: HR may approve/review the profile while documents are
    // being checked. This conditional write prevents a stale submit from
    // downgrading a profile that has already moved to another state.
    const { data: updatedStaff, error: updateError } = await adminClient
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
        previously_employed: previouslyEmployed,
        emergency_contact_name: emergencyName,
        emergency_contact_number: emergencyNumber,
        emergency_contact_relationship: emergencyRelationship || null,
        onboarding_status: "submitted",
        profile_submitted_at: new Date().toISOString(),
      })
      .eq("id", staff.id)
      .eq("user_id", profile.id)
      .eq("hospital_id", profile.hospital_id)
      .or("onboarding_status.is.null,onboarding_status.in.(id_assigned,profile_in_progress,correction_required)")
      .select("id")
      .maybeSingle();

    if (updateError) {
      console.error("Profile submission update failed:", updateError);
      return response({ error: "Unable to submit your profile. Please try again." }, 400);
    }
    if (!updatedStaff) {
      return response({
        error: "Your profile status changed while submitting. Refresh the page and review the latest status.",
      }, 409);
    }

    return response({
      success: true,
      message: "Your profile has been submitted for HR verification.",
      onboarding_status: "submitted",
    });
  } catch (error) {
    console.error("Staff onboarding submission error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    const status = message === "Authentication required" || message === "Invalid authentication"
      ? 401
      : message === "Permission denied" || message === "Account is inactive"
        ? 403 : 400;
    return response({ error: message }, status);
  }
});
