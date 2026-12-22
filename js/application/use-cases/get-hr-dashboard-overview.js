import { fetchHrDashboardCounts } from "../../data/hr-dashboard-repository.js";

/**
 * HR dashboard use case. Authorization remains enforced by Supabase RLS;
 * this role check prevents accidental invocation by unrelated UI modules.
 */
export async function getHrDashboardOverview({ supabase, profile } = {}) {
  if (profile?.role !== "hr_manager" || profile.is_active !== true || !profile.hospital_id) {
    return null;
  }
  return fetchHrDashboardCounts({ supabase, hospitalId: profile.hospital_id });
}
