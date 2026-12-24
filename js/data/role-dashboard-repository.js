/**
 * Read-only role dashboard aggregates.
 * Every query uses the authenticated profile hospital and relies on RLS
 * for the final role/ward scope. No user or hospital identifiers are inferred.
 */
function indiaDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

function indiaDayBounds(now) {
  const today = indiaDateKey(now);
  const [year, month, day] = today.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const nextKey = next.getUTCFullYear() + "-" +
    String(next.getUTCMonth() + 1).padStart(2, "0") + "-" +
    String(next.getUTCDate()).padStart(2, "0");
  return {
    today,
    start: new Date(today + "T00:00:00+05:30").toISOString(),
    end: new Date(nextKey + "T00:00:00+05:30").toISOString()
  };
}

function countQuery(supabase, table, configure) {
  let query = supabase.from(table).select("id", { count: "exact", head: true });
  if (configure) query = configure(query);
  return query;
}

function rowsQuery(supabase, table, columns, configure) {
  let query = supabase.from(table).select(columns);
  if (configure) query = configure(query);
  return query;
}

async function fetchHospitalWideOverview({ supabase, hospitalId, role, bounds }) {
  const base = query => query.eq("hospital_id", hospitalId);
  const common = [
    countQuery(supabase, "nursing_staff", base),
    countQuery(supabase, "patients", base),
    countQuery(supabase, "admissions", query => base(query).is("discharge_date", null)),
    countQuery(supabase, "departments", query => base(query).eq("is_active", true)),
    countQuery(supabase, "wards", query => base(query).eq("is_active", true)),
    rowsQuery(supabase, "staff_attendance", "nursing_staff_id,check_in_at,check_out_at", query =>
      base(query).gte("check_in_at", bounds.start).lt("check_in_at", bounds.end)),
    rowsQuery(supabase, "staff_attendance", "nursing_staff_id", query =>
      base(query).is("check_out_at", null)),
    countQuery(supabase, "staff_attendance", query =>
      base(query).eq("approval_status", "pending").not("check_out_at", "is", null))
  ];

  if (role === "hospital_admin") {
    common.push(
      countQuery(supabase, "nursing_staff", query =>
        base(query).in("onboarding_status", ["submitted", "under_review"])),
      countQuery(supabase, "nursing_role_requests", query =>
        base(query).eq("status", "pending")),
      countQuery(supabase, "user_invitations", query =>
        base(query).eq("status", "invited"))
    );
  } else {
    common.push(
      countQuery(supabase, "nursing_handover_alerts", query =>
        base(query).eq("status", "open"))
    );
  }

  const results = await Promise.all(common);
  const [staff, patients, admissions, departments, wards, todayAttendance,
    openAttendance, pendingAttendance] = results;
  const extra = role === "hospital_admin"
    ? { pendingProfiles: results[8], pendingRoleRequests: results[9], pendingInvitations: results[10] }
    : { openHandoverAlerts: results[8] };

  return Object.freeze({
    role, staff, patients, admissions, departments, wards,
    todayAttendance, openAttendance, pendingAttendance, ...extra
  });
}

async function fetchWardInchargeOverview({ supabase, hospitalId, profileId, today }) {
  const { data: assignments, error: assignmentError } = await supabase.from("nursing_incharge_ward_assignments")
    .select("ward_id")
    .eq("hospital_id", hospitalId)
    .eq("nursing_incharge_id", profileId)
    .eq("is_active", true);
  if (assignmentError) {
    const unavailable = { data: null, count: null, error: assignmentError };
    return Object.freeze({
      role: "ward_incharge",
      assignedWards: unavailable,
      assignedStaff: unavailable,
      admissions: unavailable,
      rosterToday: unavailable,
      patientAssignments: unavailable
    });
  }

  const wardIds = [...new Set((assignments || []).map(row => row.ward_id).filter(Boolean))];
  if (!wardIds.length) {
    return Object.freeze({
      role: "ward_incharge",
      assignedWards: { count: 0, error: null },
      assignedStaff: { data: [], error: null },
      admissions: { count: 0, error: null },
      rosterToday: { data: [], error: null },
      patientAssignments: { data: [], error: null }
    });
  }

  const [assignedStaff, legacyStaff, admissions, rosterToday, patientAssignments] = await Promise.all([
    rowsQuery(supabase, "nursing_staff_ward_assignments", "nursing_staff_id", query =>
      query.eq("hospital_id", hospitalId).eq("is_active", true).in("ward_id", wardIds)
        .lte("effective_from", today).or("effective_to.is.null,effective_to.gte." + today)),
    rowsQuery(supabase, "nursing_staff", "id", query =>
      query.eq("hospital_id", hospitalId).in("ward_id", wardIds)),
    countQuery(supabase, "admissions", query =>
      query.eq("hospital_id", hospitalId).in("ward_id", wardIds).is("discharge_date", null)),
    rowsQuery(supabase, "duty_rosters", "staff_id,status", query =>
      query.eq("hospital_id", hospitalId).eq("duty_date", today).in("ward_id", wardIds)),
    rowsQuery(supabase, "nursing_patient_assignments", "admission_id,status", query =>
      query.eq("hospital_id", hospitalId).eq("status", "active").in("ward_id", wardIds))
  ]);

  const staffIds = new Set([
    ...(assignedStaff.data || []).map(row => row.nursing_staff_id),
    ...(legacyStaff.data || []).map(row => row.id)
  ].filter(Boolean));

  return Object.freeze({
    role: "ward_incharge",
    assignedWards: { count: wardIds.length, error: null },
    assignedStaff: { data: [...staffIds].map(id => ({ id })), error: assignedStaff.error || legacyStaff.error || null },
    admissions,
    rosterToday,
    patientAssignments
  });
}

export async function fetchRoleDashboardData({ supabase, profile, now = new Date() } = {}) {
  if (!supabase || typeof supabase.from !== "function") throw new TypeError("Supabase data adapter is required.");
  if (!profile?.hospital_id || !profile?.id) throw new Error("Authenticated hospital scope is required.");
  const bounds = indiaDayBounds(now);

  if (profile.role === "ward_incharge") {
    return fetchWardInchargeOverview({
      supabase, hospitalId: profile.hospital_id, profileId: profile.id, today: bounds.today
    });
  }

  if (!["hospital_admin", "deputy_superintendent", "assistant_nursing_superintendent"].includes(profile.role)) {
    throw new Error("This dashboard role is not supported by this data adapter.");
  }
  return fetchHospitalWideOverview({
    supabase, hospitalId: profile.hospital_id, role: profile.role, bounds
  });
}
