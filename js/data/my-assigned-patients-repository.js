export async function findOwnStaffId({ supabase, hospitalId, userId }) {
  const { data, error } = await supabase.from("nursing_staff").select("id, employment_status")
    .eq("hospital_id", hospitalId).eq("user_id", userId).limit(2);
  if (error) throw error;
  const active = (data || []).filter(item => (item.employment_status || "active") === "active");
  return active.length === 1 ? active[0].id : null;
}

export async function fetchMyAssignedPatients({ supabase, hospitalId, staffId }) {
  if (!staffId) throw new Error("Linked Staff Nurse record is required.");
  const { data: links, error: linkError } = await supabase.from("nursing_patient_assignments")
    .select("admission_id, ward_id, assigned_at")
    .eq("hospital_id", hospitalId).eq("nursing_staff_id", staffId)
    .eq("status", "active").order("assigned_at", { ascending: false });
  if (linkError) throw linkError;
  const assignments = links || [];
  if (!assignments.length) return { assignments: [], admissions: [], wards: [] };

  const admissionIds = [...new Set(assignments.map(item => item.admission_id).filter(Boolean))];
  if (!admissionIds.length) return { assignments: [], admissions: [], wards: [] };
  const { data: admissions, error: admissionError } = await supabase.from("admissions")
    .select("id, ward_id, bed_number, admission_date, patient:patients!admissions_patient_hospital_fkey(id, patient_number, full_name, date_of_birth, gender, created_at)")
    .eq("hospital_id", hospitalId).in("id", admissionIds).is("discharge_date", null);
  if (admissionError) throw admissionError;

  const admissionById = new Map((admissions || []).map(item => [item.id, item]));
  // Hide stale, discharged, and ward-mismatched assignment links.
  const visibleAssignments = assignments.filter(link => {
    const admission = admissionById.get(link.admission_id);
    return Boolean(admission && admission.ward_id && admission.ward_id === link.ward_id);
  });
  const visibleIds = new Set(visibleAssignments.map(item => item.admission_id));
  const visibleAdmissions = (admissions || []).filter(item => visibleIds.has(item.id));
  const wardIds = [...new Set(visibleAdmissions.map(item => item.ward_id).filter(Boolean))];
  let wards = [];
  if (wardIds.length) {
    const result = await supabase.from("wards").select("id, ward_name")
      .eq("hospital_id", hospitalId).in("id", wardIds);
    if (result.error) throw result.error;
    wards = result.data || [];
  }
  return { assignments: visibleAssignments, admissions: visibleAdmissions, wards };
}
