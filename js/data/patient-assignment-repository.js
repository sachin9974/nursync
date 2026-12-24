import { getIndiaDateKey } from "../core/india-date.js";

export async function fetchPatientAssignmentWorkspace({ supabase, hospitalId, inchargeId }) {
  const { data: wardLinks, error: wardError } = await supabase
    .from("nursing_incharge_ward_assignments")
    .select("ward_id,ward:wards!nursing_incharge_ward_assignments_ward_fk(id,ward_name,is_active)")
    .eq("hospital_id", hospitalId)
    .eq("nursing_incharge_id", inchargeId)
    .eq("is_active", true);
  if (wardError) throw wardError;

  const wards = (wardLinks || [])
    .map(link => Array.isArray(link.ward) ? link.ward[0] : link.ward)
    .filter(ward => ward && ward.is_active);
  const wardIds = [...new Set(wards.map(ward => ward.id))];
  if (!wardIds.length) return { wards, admissions: [], staff: [], wardStaff: [], assignments: [] };

  const todayKey = getIndiaDateKey();
  const [admissions, staff, wardStaff, assignments] = await Promise.all([
    supabase.from("admissions")
      .select("id,ward_id,bed_number,admission_date,status,patient:patients!admissions_patient_hospital_fkey(id,patient_number,full_name,date_of_birth,gender,created_at)")
      .eq("hospital_id", hospitalId).in("ward_id", wardIds).is("discharge_date", null).order("bed_number"),
    supabase.from("nursing_staff")
      .select("id,full_name,employee_id,ward_id,employment_status")
      .eq("hospital_id", hospitalId).eq("employment_status", "active").in("ward_id", wardIds),
    supabase.from("nursing_staff_ward_assignments")
      .select("nursing_staff_id,ward_id,effective_from,effective_to")
      .eq("hospital_id", hospitalId).in("ward_id", wardIds).eq("is_active", true)
      .lte("effective_from", todayKey)
      .or(`effective_to.is.null,effective_to.gte.${todayKey}`),
    supabase.from("nursing_patient_assignments")
      .select("id,admission_id,ward_id,nursing_staff_id,status,assigned_at,ended_at,notes,patient_name_snapshot,patient_number_snapshot,bed_number_snapshot,ward_name_snapshot,staff_name_snapshot,employee_id_snapshot")
      .eq("hospital_id", hospitalId).in("ward_id", wardIds).order("assigned_at", { ascending: false }).limit(500)
  ]);

  for (const result of [admissions, staff, wardStaff, assignments]) {
    if (result.error) throw result.error;
  }
  return {
    wards,
    admissions: admissions.data || [],
    staff: staff.data || [],
    wardStaff: wardStaff.data || [],
    assignments: assignments.data || []
  };
}

export async function fetchAdditionalAssignmentStaff({ supabase, hospitalId, staffIds }) {
  const { data, error } = await supabase.from("nursing_staff")
    .select("id,full_name,employee_id,ward_id,employment_status")
    .eq("hospital_id", hospitalId).eq("employment_status", "active").in("id", staffIds);
  if (error) throw error;
  return data || [];
}

export async function savePatientAssignment({ supabase, admissionId, staffId }) {
  const { error } = await supabase.rpc("nms_assign_patient_to_staff", {
    p_admission_id: admissionId,
    p_nursing_staff_id: staffId,
    p_notes: null
  });
  if (error) throw error;
}
