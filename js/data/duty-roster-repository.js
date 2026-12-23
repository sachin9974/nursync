export async function listAssignedWardIds({ supabase, hospitalId, profileId }) {
  const { data, error } = await supabase.from("nursing_incharge_ward_assignments")
    .select("ward_id").eq("hospital_id", hospitalId).eq("nursing_incharge_id", profileId).eq("is_active", true);
  if (error) throw error;
  return [...new Set((data || []).map(item => item.ward_id).filter(Boolean))];
}

export async function listRosterDepartments({ supabase, hospitalId }) {
  const { data, error } = await supabase.from("departments").select("id,name")
    .eq("hospital_id", hospitalId).eq("is_active", true).order("name");
  if (error) throw error;
  return data || [];
}

export async function listRosterWards({ supabase, hospitalId, wardIds = null }) {
  let query = supabase.from("wards").select("id,ward_name,department_id")
    .eq("hospital_id", hospitalId).eq("is_active", true);
  if (wardIds) query = query.in("id", wardIds);
  const { data, error } = await query.order("ward_name");
  if (error) throw error;
  return data || [];
}

export async function listRosterShifts({ supabase, hospitalId }) {
  const { data, error } = await supabase.from("shifts").select("id,shift_name,start_time,end_time")
    .eq("hospital_id", hospitalId).order("start_time");
  if (error) throw error;
  return data || [];
}

export async function listRosterStaff({ supabase, hospitalId, userId = null, wardIds = null, todayKey = null }) {
  if (userId) {
    const { data, error } = await supabase.from("nursing_staff")
      .select("id,employee_id,full_name,department_id,ward_id,employment_status")
      .eq("hospital_id", hospitalId).eq("user_id", userId).limit(2);
    if (error) throw error;
    const active = (data || []).filter(item => (item.employment_status || "active") === "active");
    // A user must map to exactly one active staff record. Never choose an arbitrary row.
    return active.length === 1 ? [active[0]] : [];
  }

  const { data, error } = await supabase.from("nursing_staff")
    .select("id,employee_id,full_name,department_id,ward_id,employment_status")
    .eq("hospital_id", hospitalId).order("full_name");
  if (error) throw error;

  const wardMap = new Map();
  if (wardIds?.length) {
    const { data: links, error: linkError } = await supabase.from("nursing_staff_ward_assignments")
      .select("nursing_staff_id,ward_id").eq("hospital_id", hospitalId).eq("is_active", true)
      .in("ward_id", wardIds)
      .or(`effective_from.is.null,effective_from.lte.${todayKey}`)
      .or(`effective_to.is.null,effective_to.gte.${todayKey}`);
    if (linkError) throw linkError;
    (links || []).forEach(item => {
      const list = wardMap.get(item.nursing_staff_id) || [];
      list.push(item.ward_id);
      wardMap.set(item.nursing_staff_id, list);
    });
  }

  return (data || [])
    .filter(item => (item.employment_status || "active") === "active")
    .map(item => ({
      ...item,
      assigned_ward_ids: [...new Set([item.ward_id, ...(wardMap.get(item.id) || [])].filter(Boolean))]
    }))
    .filter(item => !wardIds?.length || item.assigned_ward_ids.some(id => wardIds.includes(id)));
}

export async function listDutyRoster({ supabase, hospitalId, staffId, wardIds = null, startDate, endDate }) {
  let query = supabase.from("duty_rosters")
    .select("id,staff_id,ward_id,shift_id,duty_date,status").eq("hospital_id", hospitalId);
  if (staffId) query = query.eq("staff_id", staffId);
  if (wardIds?.length) query = query.in("ward_id", wardIds);
  const { data, error } = await query.gte("duty_date", startDate).lte("duty_date", endDate);
  if (error) throw error;
  return data || [];
}

export async function saveDutyRosterEntry({ supabase, hospitalId, recordId, payload, wardIds = null }) {
  if (!payload) {
    let query = supabase.from("duty_rosters").delete().eq("id", recordId).eq("hospital_id", hospitalId);
    if (wardIds) query = query.in("ward_id", wardIds);
    const { error } = await query;
    if (error) throw error;
    return null;
  }
  if (recordId) {
    let query = supabase.from("duty_rosters").update(payload).eq("id", recordId).eq("hospital_id", hospitalId);
    if (wardIds) query = query.in("ward_id", wardIds);
    const { error } = await query;
    if (error) throw error;
    return recordId;
  }
  const { data, error } = await supabase.from("duty_rosters").insert(payload).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function listStaffRosterWards({ supabase, hospitalId, wardIds }) {
  if (!wardIds?.length) return [];
  const { data, error } = await supabase.from("wards").select("id,ward_name,department_id")
    .eq("hospital_id", hospitalId).in("id", wardIds);
  if (error) throw error;
  return data || [];
}
