export async function fetchPatientDirectory({supabase,hospitalId}){const {data,error}=await supabase.from("patients").select("id,patient_number,full_name,date_of_birth,gender,created_at").eq("hospital_id",hospitalId).order("created_at",{ascending:false}).limit(1000);if(error)throw error;return data||[];}
export async function fetchAdmissionWorkspace({supabase,hospitalId}){const [wards,admissions,beds]=await Promise.all([
 supabase.from("wards").select("id,ward_name,department_id,departments(name)").eq("hospital_id",hospitalId).eq("is_active",true).order("ward_name"),
 supabase.from("admissions").select("id,admission_number,patient_id,ward_id,bed_id,bed_number,admission_date,status,patients(patient_number,full_name),wards(ward_name,department_id,departments(name))").eq("hospital_id",hospitalId).is("discharge_date",null).order("admission_date",{ascending:false}),
 supabase.from("nursing_beds").select("id,bed_name,bed_type,nursing_rooms!inner(id,name,ward_id,is_active)").eq("hospital_id",hospitalId).eq("is_active",true).eq("nursing_rooms.is_active",true)
 ]);for(const r of [wards,admissions,beds])if(r.error)throw r.error;return {wards:wards.data||[],admissions:admissions.data||[],beds:beds.data||[]};}
export async function insertPatient({supabase,payload}){const {error}=await supabase.from("patients").insert(payload);if(error)throw error;}
export async function insertAdmission({supabase,payload}){const {error}=await supabase.from("admissions").insert(payload);if(error)throw error;}
