// Shared nursing staff data access.
// Keeps hospital-scoped Supabase queries and staff lookups in one reusable module.

export function getStaffDepartmentName(staff, departments) {
    return departments.find(department => department.id === staff.department_id)?.name || "Not Assigned";
}

export function getStaffWardName(staff, wards, wardAssignments) {
    const assignment = wardAssignments.find(value => value.nursing_staff_id === staff.id);
    const wardId = assignment?.ward_id || staff.ward_id;
    return wards.find(ward => ward.id === wardId)?.ward_name || "Not Assigned";
}

export async function fetchDepartments(supabase, hospitalId) {
    const { data, error } = await supabase.from("departments").select("id,name").eq("hospital_id", hospitalId).order("name");
    if (error) throw error;
    return data || [];
}

export async function fetchWards(supabase, hospitalId) {
    const { data, error } = await supabase.from("wards").select("id,ward_name,department_id").eq("hospital_id", hospitalId).order("ward_name");
    if (error) throw error;
    return data || [];
}

export async function fetchActiveWardAssignments(supabase, hospitalId, staffId) {
    const { data, error } = await supabase
        .from("nursing_staff_ward_assignments")
        .select("nursing_staff_id, ward_id, effective_from")
        .eq("hospital_id", hospitalId)
        .eq("nursing_staff_id", staffId)
        .eq("is_active", true)
        .lte("effective_from", new Date().toISOString().slice(0, 10));
    if (error) throw error;
    return data || [];
}

export async function fetchNursingStaffRecords(supabase, hospitalId) {
    const [staffResult, assignmentResult] = await Promise.all([
        supabase
            .from("nursing_staff")
            .select(`
                id, employee_id, temp_employee_id, permanent_employee_id,
                full_name, qualification, registration_number, gender, designation,
                joining_date, date_of_birth, mobile_number, email, address,
                employment_type, blood_group, experience_years, registration_authority,
                registration_expiry_date, emergency_contact_name, emergency_contact_number,
                emergency_contact_relationship, previously_employed, department_id, ward_id,
                employment_status, profile_photo_url, created_at
            `)
            .eq("hospital_id", hospitalId)
            .order("created_at", { ascending: false })
            .limit(1000),
        supabase
            .from("nursing_staff_ward_assignments")
            .select("nursing_staff_id, ward_id, effective_from")
            .eq("hospital_id", hospitalId)
            .eq("is_active", true)
            .lte("effective_from", new Date().toISOString().slice(0, 10))
    ]);

    if (staffResult.error) throw staffResult.error;
    if (assignmentResult.error) throw assignmentResult.error;

    return {
        staff: staffResult.data || [],
        wardAssignments: assignmentResult.data || []
    };
}

export async function getStaffPhotoUrl(supabase, path) {
    if (!path) return null;

    // Current onboarding stores passport_photo files in staff-documents.
    // Older profile-photo records use staff-photos. Try the matching bucket
    // first, then retain the other bucket as a compatibility fallback.
    const buckets = path.includes("/passport_photo/")
        ? ["staff-documents", "staff-photos"]
        : ["staff-photos", "staff-documents"];

    for (const bucket of buckets) {
        const { data, error } = await supabase.storage
            .from(bucket)
            .createSignedUrl(path, 3600);

        if (!error && data?.signedUrl) return data.signedUrl;
    }

    console.error("Unable to create a signed URL for staff photo:", path);
    return null;
}
