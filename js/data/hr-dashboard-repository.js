/**
 * Data adapter for HR dashboard aggregate counts.
 * Every query is constrained to the authenticated profile's hospital.
 */
export async function fetchHrDashboardCounts({ supabase, hospitalId } = {}) {
  if (!supabase || typeof supabase.from !== "function") throw new TypeError("Supabase data adapter is required.");
  if (typeof hospitalId !== "string" || !hospitalId.trim()) throw new Error("Hospital scope is required.");

  const countQuery = (table, configure) => {
    let query = supabase.from(table)
      .select("id", { count: "exact", head: true })
      .eq("hospital_id", hospitalId);
    return configure ? configure(query) : query;
  };

  const results = await Promise.all([
    countQuery("nursing_staff"),
    countQuery("nursing_staff", query => query.eq("employment_status", "active")),
    countQuery("nursing_staff", query => query.in("onboarding_status", ["submitted", "under_review"])),
    countQuery("nursing_staff", query => query.eq("onboarding_status", "approved")),
    countQuery("staff_documents", query => query.neq("verification_status", "verified"))
  ]);

  const failure = results.find(result => result?.error)?.error;
  if (failure) throw failure;

  return Object.freeze({
    totalStaffRecords: results[0]?.count ?? 0,
    activeStaff: results[1]?.count ?? 0,
    pendingProfileReviews: results[2]?.count ?? 0,
    approvedProfiles: results[3]?.count ?? 0,
    documentsToVerify: results[4]?.count ?? 0
  });
}
