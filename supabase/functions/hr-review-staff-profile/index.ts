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
    if (!url || !anonKey || !serviceKey) {
      return respond({ error: "Server configuration error" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Authentication required" }, 401);
    }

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
    if (!["hr_manager", "hospital_admin"].includes(profile.role)) {
      return respond({ error: "Permission denied" }, 403);
    }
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
      .select("id, onboarding_status, experience_years, previously_employed, approved_by, approved_at, rejection_reason, profile_photo_url")
      .eq("id", staffId)
      .eq("hospital_id", profile.hospital_id)
      .maybeSingle();

    if (staffError || !staff) return respond({ error: "Staff profile not found" }, 404);
    if (!["submitted", "under_review"].includes(staff.onboarding_status)) {
      return respond({
        error: "This profile is not awaiting HR review",
        status: staff.onboarding_status,
      }, 409);
    }


    let profilePhotoPath: string | null = null;

    if (decision === "approved") {
      const requiredDocuments = [
        { type: "identity_document", label: "Identity Proof" },
        { type: "passport_photo", label: "Passport Size Photo" },
        { type: "class_10_certificate", label: "Class 10 Marksheet / Certificate" },
        { type: "class_12_certificate", label: "Class 12 Marksheet / Certificate" },
        { type: "qualification_certificate", label: "Nursing Qualification Certificate" },
        { type: "nursing_marksheet", label: "Nursing Qualification Marksheet / Transcript" },
        { type: "nursing_registration", label: "Nursing Registration Certificate" },
      ];
      if (Number(staff.experience_years || 0) > 0) {
        requiredDocuments.push({ type: "experience_certificate", label: "Experience Certificate" });
      }
      if (staff.previously_employed === true) {
        requiredDocuments.push({ type: "relieving_letter", label: "Relieving Letter" });
      }

      const { data: documents, error: documentsError } = await adminClient
        .from("staff_documents")
        .select("document_type, file_path, verification_status, uploaded_at")
        .eq("staff_id", staff.id)
        .eq("hospital_id", profile.hospital_id)
        .order("uploaded_at", { ascending: false })
        .order("id", { ascending: false });

      if (documentsError) {
        console.error("HR approval document check failed:", documentsError);
        return respond({ error: "Unable to verify staff documents. Please try again." }, 500);
      }

      const latestByType = new Map<string, { verification_status: string; file_path: string }>();
      for (const document of documents || []) {
        if (!latestByType.has(document.document_type)) {
          latestByType.set(document.document_type, document);
        }
      }

      const missingDocuments = requiredDocuments.filter(
        (document) => !latestByType.has(document.type),
      );
      const unverifiedDocuments = requiredDocuments.filter((document) => {
        const latest = latestByType.get(document.type);
        return latest && latest.verification_status !== "verified";
      });

      profilePhotoPath = latestByType.get("passport_photo")?.file_path || null;

      if (missingDocuments.length || unverifiedDocuments.length) {
        return respond({
          error: "Profile approval is blocked until every required document is uploaded and HR-verified.",
          missing_documents: missingDocuments.map((document) => document.type),
          unverified_documents: unverifiedDocuments.map((document) => document.type),
        }, 409);
      }
    }

    const update = decision === "approved"
      ? {
          onboarding_status: "approved",
          approved_by: authData.user.id,
          approved_at: new Date().toISOString(),
          rejection_reason: null,
          profile_photo_url: profilePhotoPath,
        }
      : {
          onboarding_status: "correction_required",
          approved_by: null,
          approved_at: null,
          rejection_reason: remarks,
        };

    // Compare-and-set the review state so two HR decisions cannot overwrite
    // each other after both read the same submitted profile.
    const { data: updatedStaff, error: updateError } = await adminClient
      .from("nursing_staff")
      .update(update)
      .eq("id", staffId)
      .eq("hospital_id", profile.hospital_id)
      .in("onboarding_status", ["submitted", "under_review"])
      .select("id")
      .maybeSingle();

    if (updateError) {
      console.error("Staff profile review update failed:", updateError);
      return respond({ error: "Unable to save profile review" }, 500);
    }
    if (!updatedStaff) {
      return respond({
        error: "This profile was reviewed or changed by another HR user. Refresh before taking another action.",
      }, 409);
    }

    if (decision === "approved") {
      // Permanent ID assignment is an internal service-role operation. Keep it
      // in this trusted workflow; never expose the mutator to browser clients.
      const { data: idAssigned, error: idAssignmentError } = await adminClient.rpc(
        "nms_try_assign_permanent_employee_id",
        { p_staff_id: staffId },
      );

      if (idAssignmentError || idAssigned !== true) {
        console.error("Permanent Employee ID assignment failed after HR approval:", idAssignmentError);

        // Restore the exact prior review state when possible so an approved
        // profile cannot silently remain without its permanent ID.
        const { data: restoredStaff, error: restoreError } = await adminClient
          .from("nursing_staff")
          .update({
            onboarding_status: staff.onboarding_status,
            approved_by: staff.approved_by,
            approved_at: staff.approved_at,
            rejection_reason: staff.rejection_reason,
            profile_photo_url: staff.profile_photo_url,
          })
          .eq("id", staffId)
          .eq("hospital_id", profile.hospital_id)
          .eq("onboarding_status", "approved")
          .eq("approved_by", authData.user.id)
          .select("id")
          .maybeSingle();

        if (restoreError || !restoredStaff) {
          console.error("HR approval rollback failed after permanent ID assignment failure:", restoreError);
          return respond({
            error: "Permanent Employee ID assignment failed and the approval state could not be restored. Manual reconciliation is required.",
            code: "APPROVAL_ID_ASSIGNMENT_RECONCILIATION_REQUIRED",
          }, 500);
        }

        return respond({
          error: "Profile approval was not retained because permanent Employee ID assignment failed. Please verify the temporary Employee ID and retry.",
          code: "PERMANENT_EMPLOYEE_ID_ASSIGNMENT_FAILED",
        }, 500);
      }
    }

    return respond({
      success: true,
      staff_id: staffId,
      onboarding_status: decision,
      permanent_employee_id_assigned: decision === "approved",
      message: decision === "approved"
        ? "Staff profile approved and permanent Employee ID assigned successfully."
        : "Correction request sent to the staff member.",
    });
  } catch (error) {
    console.error("HR staff profile review error:", error);
    return respond({
      error: error instanceof Error ? error.message : "Internal server error",
    }, 400);
  }
});
