/**
 * Read-only Super Admin aggregate data adapter.
 * The hospital is resolved server-side by the RPC; the browser sends only day bounds.
 */
function getLocalDayBounds(now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { p_day_start: start.toISOString(), p_day_end: end.toISOString() };
}

export async function fetchSuperAdminAggregateSummary({ supabase, now = new Date() } = {}) {
  if (!supabase || typeof supabase.rpc !== "function") throw new TypeError("Supabase RPC adapter is required.");
  const { data, error } = await supabase.rpc("nms_super_admin_aggregate_summary", getLocalDayBounds(now));
  if (error) throw error;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The aggregate summary response was invalid.");
  }
  return data;
}
