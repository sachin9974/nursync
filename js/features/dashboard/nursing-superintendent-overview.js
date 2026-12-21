// Nursing Superintendent dashboard overview: hospital-scoped nursing operations summary.
// Existing read-only counts and attendance date boundaries are preserved.
// NURSING SUPERINTENDENT: LIVE DASHBOARD OVERVIEW (READ FROM THIS HOSPITAL ONLY)
export async function loadNsDashboardOverview({ supabase, profile }) {
  const grid = document.getElementById("ns-overview-cards");
  const message = document.getElementById("ns-overview-message");
  if (profile?.role !== "nursing_superintendent" || !profile.hospital_id || !grid || !message) return;

  grid.replaceChildren();
  message.textContent = "Loading live nursing overview...";
  const hospitalId = profile.hospital_id;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [staffResult, departmentResult, wardResult, attendanceResult] = await Promise.all([
    supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("departments").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("wards").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("staff_attendance").select("nursing_staff_id, check_out_at").eq("hospital_id", hospitalId).gte("check_in_at", start.toISOString()).lt("check_in_at", end.toISOString())
  ]);

  const attendanceRows = attendanceResult.error ? [] : (attendanceResult.data || []);
  const present = new Set(attendanceRows.map(row => row.nursing_staff_id).filter(Boolean)).size;
  const working = attendanceRows.filter(row => !row.check_out_at).length;
  const metrics = [
    ["Nursing Staff", staffResult.error ? "Unavailable" : (staffResult.count ?? 0), "Registered nursing staff records"],
    ["Departments", departmentResult.error ? "Unavailable" : (departmentResult.count ?? 0), "Registered nursing departments"],
    ["Wards", wardResult.error ? "Unavailable" : (wardResult.count ?? 0), "Registered nursing wards"],
    ["Today's Present", attendanceResult.error ? "Unavailable" : present, "Unique staff checked in today"],
    ["Currently Working", attendanceResult.error ? "Unavailable" : working, "Open attendance records today"]
  ];

  metrics.forEach(([label, value, note]) => {
    const card = document.createElement("article");
    card.className = "dashboard-card ns-overview-card";
    const title = document.createElement("span");
    title.textContent = label;
    const number = document.createElement("h3");
    number.textContent = String(value);
    const description = document.createElement("p");
    description.textContent = note;
    card.append(title, number, description);
    grid.appendChild(card);
  });

  const failures = [staffResult, departmentResult, wardResult, attendanceResult].filter(result => result.error).length;
  message.textContent = failures ? "Some live counts could not be loaded due to hospital data access or query restrictions. Unavailable values are shown above." : "Overview updated from live hospital records.";
  message.className = failures ? "form-message info" : "form-message success";
}
