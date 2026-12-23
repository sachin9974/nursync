import { getIndiaDateKey } from "../core/india-date.js";

export async function fetchStaffWardWorkspace({ supabase, hospitalId, profileId }) {
  const { data: links, error: linkError } = await supabase.from("nursing_incharge_ward_assignments")
    .select("ward_id").eq("hospital_id", hospitalId).eq("nursing_incharge_id", profileId).eq("is_active", true);
  if (linkError) throw linkError;
  const wardIds = [...new Set((links || []).map(link => link.ward_id).filter(Boolean))];
  if (!wardIds.length) return { wards: [], staff: [], assignments: [] };

  const [wards, staff, assignments] = await Promise.all([
    supabase.from("wards").select("id,ward_name").eq("hospital_id", hospitalId).eq("is_active", true).in("id", wardIds).order("ward_name"),
    supabase.from("nursing_staff").select("id,employee_id,full_name,qualification,employment_status,ward_id").eq("hospital_id", hospitalId).eq("employment_status", "active").order("full_name"),
    supabase.from("nursing_staff_ward_assignments")
      .select("id,nursing_staff_id,ward_id,assignment_type,effective_from,effective_to,is_active")
      .eq("hospital_id", hospitalId).eq("is_active", true).in("ward_id", wardIds)
  ]);
  for (const result of [wards, staff, assignments]) if (result.error) throw result.error;

  const todayKey = getIndiaDateKey();
  const activeAssignments = (assignments.data || []).filter(item =>
    item.is_active === true && item.effective_from <= todayKey && (!item.effective_to || item.effective_to >= todayKey)
  );
  const linkedStaffIds = new Set(activeAssignments.map(item => item.nursing_staff_id));
  const scopedStaff = (staff.data || []).filter(item =>
    !item.ward_id || wardIds.includes(item.ward_id) || linkedStaffIds.has(item.id)
  );
  return { wards: wards.data || [], staff: scopedStaff, assignments: activeAssignments };
}

export async function createStaffWardAssignment({ supabase, payload }) {
  const { error } = await supabase.from("nursing_staff_ward_assignments").insert(payload);
  if (error) throw error;
}

export async function endStaffWardAssignment({ supabase, hospitalId, assignmentId, effectiveTo }) {
  const { error } = await supabase.from("nursing_staff_ward_assignments")
    .update({ is_active: false, effective_to: effectiveTo }).eq("id", assignmentId).eq("hospital_id", hospitalId);
  if (error) throw error;
}
