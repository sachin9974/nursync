export async function fetchPatientDirectory({ supabase, hospitalId }) {
  const [patients, admissions, departments] = await Promise.all([
    supabase.from("patients")
      .select("id,patient_number,full_name,date_of_birth,gender,created_at")
      .eq("hospital_id", hospitalId)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("admissions")
      .select("id,patient_id,admission_number,ward_id,bed_id,bed_number,admission_date,status,discharge_date,wards(ward_name,department_id)")
      .eq("hospital_id", hospitalId)
      .is("discharge_date", null)
      .order("admission_date", { ascending: false }),
    supabase.from("departments")
      .select("id,name")
      .eq("hospital_id", hospitalId)
  ]);
  for (const result of [patients, admissions, departments]) if (result.error) throw result.error;
  const departmentById = new Map((departments.data || []).map(row => [row.id, row.name]));
  const currentByPatient = new Map();
  for (const admission of admissions.data || []) {
    if (currentByPatient.has(admission.patient_id)) continue;
    const ward = Array.isArray(admission.wards) ? admission.wards[0] : admission.wards;
    currentByPatient.set(admission.patient_id, {
      admission_number: admission.admission_number,
      admission_date: admission.admission_date,
      status: admission.status || "admitted",
      ward_name: ward?.ward_name || "—",
      department_name: departmentById.get(ward?.department_id) || "—",
      bed_number: admission.bed_number || "—"
    });
  }
  return (patients.data || []).map(patient => ({
    ...patient,
    current_admission: currentByPatient.get(patient.id) || null
  }));
}

export async function fetchAdmissionWorkspace({ supabase, hospitalId }) {
  const [wards, departments, floors, rooms, admissions, beds] = await Promise.all([
    supabase.from("wards")
      .select("id,ward_name,department_id,room_id")
      .eq("hospital_id", hospitalId)
      .eq("is_active", true)
      .order("ward_name"),
    supabase.from("departments")
      .select("id,name,floor_id,is_active")
      .eq("hospital_id", hospitalId)
      .eq("is_active", true)
      .order("name"),
    supabase.from("nursing_floors")
      .select("id,name,is_active")
      .eq("hospital_id", hospitalId)
      .eq("is_active", true)
      .order("name"),
    supabase.from("nursing_rooms")
      .select("id,name,department_id,floor_id,is_active")
      .eq("hospital_id", hospitalId)
      .eq("is_active", true)
      .order("name"),
    supabase.from("admissions")
      .select("id,admission_number,patient_id,ward_id,bed_id,bed_number,admission_date,status,patients(patient_number,full_name),wards(ward_name,department_id)")
      .eq("hospital_id", hospitalId)
      .is("discharge_date", null)
      .order("admission_date", { ascending: false }),
    supabase.from("nursing_beds")
      .select("id,bed_name,bed_type,ward_id,room_id,is_active")
      .eq("hospital_id", hospitalId)
      .eq("is_active", true)
  ]);

  for (const result of [wards, departments, floors, rooms, admissions, beds]) {
    if (result.error) throw result.error;
  }

  const departmentById = new Map((departments.data || []).map(item => [item.id, item]));
  const wardRows = (wards.data || []).map(ward => ({
    ...ward,
    departments: departmentById.get(ward.department_id) || null
  }));
  const admissionRows = (admissions.data || []).map(admission => {
    const ward = Array.isArray(admission.wards) ? admission.wards[0] : admission.wards;
    return {
      ...admission,
      wards: ward ? {
        ...ward,
        departments: departmentById.get(ward.department_id) || null
      } : null
    };
  });

  return {
    wards: wardRows,
    departments: departments.data || [],
    floors: floors.data || [],
    rooms: rooms.data || [],
    admissions: admissionRows,
    beds: beds.data || []
  };
}

export async function insertPatient({ supabase, payload }) {
  const { error } = await supabase.from("patients").insert(payload);
  if (error) throw error;
}

export async function insertAdmission({ supabase, payload }) {
  const { error } = await supabase.from("admissions").insert(payload);
  if (error) throw error;
}


export async function fetchPatientPurgePreview({ supabase }) {
  const { data, error } = await supabase.rpc("nms_preview_patient_data_purge");
  if (error) throw error;
  return data;
}

export async function executePatientDataPurge({ supabase, hospitalName, confirmationPhrase }) {
  const { data, error } = await supabase.rpc("nms_delete_all_patient_data", {
    p_hospital_name: hospitalName,
    p_confirmation_phrase: confirmationPhrase
  });
  if (error) throw error;
  return data;
}


export async function executeSinglePatientDelete({ supabase, patientId, confirmationPatientNumber }) {
  const { data, error } = await supabase.rpc("nms_delete_single_patient", {
    p_patient_id: patientId,
    p_confirmation_patient_number: confirmationPatientNumber
  });
  if (error) throw error;
  return data;
}
