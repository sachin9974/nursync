import { fetchSuperAdminAggregateSummary } from "../../data/super-admin-aggregate-repository.js";

/**
 * Super Admin aggregate-only use case. It never accepts a hospital ID from
 * the caller; the trusted database RPC derives scope from auth.uid().
 */
export async function getSuperAdminAggregateSummary({ supabase, profile, now } = {}) {
  if (profile?.role !== "super_admin" || profile.is_active !== true || !profile.hospital_id) {
    return null;
  }
  return fetchSuperAdminAggregateSummary({ supabase, now });
}
