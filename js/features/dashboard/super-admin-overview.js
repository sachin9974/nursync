// Super Admin dashboard: read-only assigned-hospital summaries and navigation.
// All queries remain scoped to the authenticated profile's hospital_id.
// SUPER ADMIN: LIVE, READ-ONLY DASHBOARD SUMMARY FOR THE ASSIGNED HOSPITAL
async function loadSuperAdminDashboardSummary({ supabase, profile }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return;

  const grid = document.querySelector(".dashboard-cards");
  if (!grid) return;

  grid.replaceChildren();
  const hospitalId = profile.hospital_id;
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [patientResult, staffResult, attendanceResult, pendingResult] = await Promise.all([
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("staff_attendance")
      .select("nursing_staff_id, check_in_at, check_out_at, approval_status")
      .eq("hospital_id", hospitalId)
      .gte("check_in_at", start.toISOString())
      .lt("check_in_at", end.toISOString()),
    supabase.from("staff_attendance")
      .select("id", { count: "exact", head: true })
      .eq("hospital_id", hospitalId)
      .eq("approval_status", "pending")
      .not("check_out_at", "is", null)
  ]);

  const attendanceRows = attendanceResult.error ? [] : (attendanceResult.data || []);
  const present = new Set(attendanceRows.map(row => row.nursing_staff_id)).size;
  const working = attendanceRows.filter(row => !row.check_out_at).length;
  const pending = attendanceRows.filter(row => row.approval_status === "pending").length;
  const completed = attendanceRows.filter(row => Boolean(row.check_out_at)).length;

  const metrics = [
    ["Patient Records", patientResult.error ? "Restricted" : (patientResult.count ?? 0), patientResult.error ? "Database read access not enabled" : "Assigned hospital records"],
    ["Nursing Staff", staffResult.error ? "Unavailable" : (staffResult.count ?? 0), "Registered staff records"],
    ["Today's Present", attendanceResult.error ? "Unavailable" : present, "Unique staff with a check-in today"],
    ["Currently Working", attendanceResult.error ? "Unavailable" : working, "Today's open attendance records"],
    ["Pending Approval", pendingResult.error ? "Unavailable" : (pendingResult.count ?? 0), "Completed attendance requests awaiting review"],
    ["Completed Shifts", attendanceResult.error ? "Unavailable" : completed, "Today's checked-out records"]
  ];

  metrics.forEach(([label, value, note]) => {
    const card = document.createElement("article");
    card.className = "dashboard-card";
    const title = document.createElement("span");
    title.textContent = label;
    const number = document.createElement("h3");
    number.textContent = String(value);
    const description = document.createElement("p");
    description.textContent = note;
    card.append(title, number, description);
    grid.appendChild(card);
  });

  if (attendanceResult.error) {
    console.error("Super Admin attendance summary failed:", attendanceResult.error);
  }
}

// SUPER ADMIN: READ-ONLY VIEW OF THE SINGLE ASSIGNED HOSPITAL
async function loadSuperAdminHospitalOverview({ supabase, profile }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return;
  const hospitalCard = document.getElementById("super-admin-hospital-card");
  const cards = document.getElementById("super-admin-overview-cards");
  const message = document.getElementById("super-admin-overview-message");
  const breakdown = document.getElementById("super-admin-department-breakdown");
  if (!hospitalCard || !cards || !message || !breakdown) return;

  hospitalCard.textContent = "Loading assigned hospital...";
  message.textContent = "Loading live records...";
  cards.replaceChildren();
  breakdown.replaceChildren();

  try {
    const hospitalId = profile.hospital_id;
    const [hospitalResult, patientResult, staffResult, departmentResult] = await Promise.all([
      supabase.from("hospitals").select("hospital_name, address, phone").eq("id", hospitalId).maybeSingle(),
      supabase.from("patients").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
      supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
      supabase.from("departments").select("id, name").eq("hospital_id", hospitalId).order("name")
    ]);

    if (hospitalResult.error) throw hospitalResult.error;
    if (staffResult.error) throw staffResult.error;
    if (departmentResult.error) throw departmentResult.error;

    const hospital = hospitalResult.data;
    const name = document.createElement("p");
    name.className = "super-admin-hospital-name";
    name.textContent = hospital?.hospital_name || "Assigned Hospital";
    hospitalCard.replaceChildren(name);
    if (hospital?.address) {
      const address = document.createElement("p");
      address.textContent = hospital.address;
      hospitalCard.appendChild(address);
    }
    if (hospital?.phone) {
      const phone = document.createElement("p");
      phone.textContent = "Phone: " + hospital.phone;
      hospitalCard.appendChild(phone);
    }

    const metrics = [
      ["Patient Records", patientResult.error ? "Restricted" : (patientResult.count ?? 0), "Assigned hospital patient records"],
      ["Nursing Staff", staffResult.count ?? 0, "Registered nursing staff records"],
      ["Departments", departmentResult.data?.length ?? 0, "Registered departments"]
    ];
    metrics.forEach(([label, value, note]) => {
      const card = document.createElement("article");
      card.className = "dashboard-card";
      const title = document.createElement("span");
      title.textContent = label;
      const number = document.createElement("h3");
      number.textContent = String(value);
      const description = document.createElement("p");
      description.textContent = note;
      card.append(title, number, description);
      cards.appendChild(card);
    });

    const heading = document.createElement("h3");
    heading.className = "super-admin-department-heading";
    heading.textContent = "Department-wise Patient Records";
    breakdown.appendChild(heading);

    const note = document.createElement("p");
    if (patientResult.error) {
      note.textContent = "Patient totals are restricted by the current database read policy. A Super Admin read-only policy is required.";
      message.textContent = "Hospital, staff and department data loaded. Patient totals are restricted.";
      message.className = "form-message info";
    } else {
      note.textContent = "Department-wise patient counts are not available yet: the current patients table has no department_id field linking a patient to a department.";
      message.textContent = "Assigned-hospital overview loaded. Department-wise patient counts need a patient-to-department data link.";
      message.className = "form-message info";
    }
    breakdown.appendChild(note);
  } catch (error) {
    console.error("Super Admin hospital overview failed:", error);
    hospitalCard.textContent = "Unable to load assigned hospital details.";
    message.textContent = error.message || "Unable to load the hospital overview.";
    message.className = "form-message error";
  }
}

function setupSuperAdminNavigation({ supabase, profile }) {
  if (profile?.role !== "super_admin") return;
  const nav = document.getElementById("main-sidebar-nav");
  const welcome = document.querySelector(".welcome-section");
  const mainSections = [
    welcome,
    document.querySelector(".dashboard-cards"),
    ...document.querySelectorAll(".dashboard-content"),
    document.getElementById("hospitals"),
    document.getElementById("hospital-overview")
  ].filter(Boolean);
  const showSection = (target) => {
    mainSections.forEach(section => { section.hidden = true; });
    const selected = target === "dashboard" ? null : document.getElementById(target);
    if (selected) selected.hidden = false;
    if (target === "dashboard" && welcome) {
      welcome.hidden = false;
      const summary = document.querySelector(".dashboard-cards");
      if (summary) summary.hidden = false;
    }
    nav?.querySelectorAll("a").forEach(link => {
      const hash = link.getAttribute("href")?.split("#")[1] || "";
      link.classList.toggle("active", target === "dashboard" ? (!hash && link.textContent.trim() === "Dashboard") : hash === target);
    });
    if (target === "hospitals" || target === "hospital-overview") loadSuperAdminHospitalOverview({ supabase, profile });
  };
  nav?.querySelectorAll("a").forEach(link => {
    const href = link.getAttribute("href") || "";
    if (href.startsWith("dashboard.html#")) {
      link.addEventListener("click", event => {
        event.preventDefault();
        const target = href.split("#")[1];
        history.replaceState(null, "", "#" + target);
        showSection(target);
      });
    } else if (href === "dashboard.html") {
      link.addEventListener("click", event => {
        event.preventDefault();
        history.replaceState(null, "", "dashboard.html");
        showSection("dashboard");
      });
    }
  });
  const initial = window.location.hash.slice(1);
  showSection(["hospitals","hospital-overview","reports","settings","account-management"].includes(initial) ? initial : "dashboard");
}

export async function initializeSuperAdminDashboard({ supabase, profile }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return;
  setupSuperAdminNavigation({ supabase, profile });
  await loadSuperAdminDashboardSummary({ supabase, profile });
}
