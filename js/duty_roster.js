import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();

import { supabase } from "./core/supabase.js";
import { getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=20261224-menu-stability-2";
import { getAssignedWardIds, getRosterDepartments, getRosterWards, getRosterShifts, getRosterStaff, getDutyRosterEntries, saveDutyRosterWorkflow, getStaffRosterWards, getRosterAttendanceRows } from "./application/use-cases/duty-roster-workflows.js?v=ward-attendance-20261224-1";

const $ = (id) => document.getElementById(id);

const monthInput = $("roster-month");
const periodInput = $("roster-period");
const departmentInput = $("roster-department");
const wardInput = $("roster-ward");
const tableHead = $("roster-table-head");
const tableBody = $("roster-table-body");
const messageBox = $("roster-message");

const SHIFT_INFO = {
    M: { className: "morning" },
    E: { className: "evening" },
    N: { className: "night" },
    G: { className: "general" },
    OFF: { className: "off" },
    "": { className: "unassigned" }
};

const EDIT_ROLES = [
    "assistant_nursing_superintendent",
    "deputy_superintendent",
    "nursing_superintendent",
    "hospital_admin",
    "ward_incharge"
];

let profile = null;
let staffList = [];
let departments = [];
let wards = [];
let shifts = [];
let rosterRecords = [];
let attendanceRows = [];
let rosterData = [];
let visibleDates = [];
let canEdit = false;
let assignedWardIds = [];
let loading = false;
let initialized = false;

const today = new Date();

function localDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function showMessage(message, type = "success") {
    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.className = `roster-message ${type}`;
}

function setLoading(value) {
    loading = value;

    [
        "generate-roster-button",
        "print-roster-button",
        "download-pdf-button"
    ].forEach(id => {
        const button = $(id);
        if (button) button.disabled = value;
    });
}

function redirectToLogin() {
    window.location.replace("index.html");
}

function getSelectedMonth() {
    if (!monthInput.value) {
        return new Date(today.getFullYear(), today.getMonth(), 1);
    }

    const [year, month] = monthInput.value.split("-").map(Number);
    return new Date(year, month - 1, 1);
}

function getVisibleDates() {
    const selected = getSelectedMonth();
    const year = selected.getFullYear();
    const month = selected.getMonth();

    if (periodInput.value === "monthly") {
        const totalDays = new Date(year, month + 1, 0).getDate();

        return Array.from(
            { length: totalDays },
            (_, i) => new Date(year, month, i + 1)
        );
    }

    const reference =
        year === today.getFullYear() && month === today.getMonth()
            ? new Date(today)
            : new Date(year, month, 1);

    const mondayOffset = (reference.getDay() + 6) % 7;
    const monday = new Date(reference);

    monday.setDate(reference.getDate() - mondayOffset);

    return Array.from({ length: 7 }, (_, i) => {
        const date = new Date(monday);
        date.setDate(monday.getDate() + i);
        return date;
    });
}

/* =========================================
   AUTHENTICATION
========================================= */

function setupAuthentication() {
    const logoutButton = $("logout-button");

    logoutButton?.addEventListener("click", async () => {
        try {
            await logout();
            redirectToLogin();
        } catch (error) {
            showMessage(error.message, "error");
        }
    });

    // Sign-out in another tab also redirects this page.
    supabase.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT" || !session) {
            redirectToLogin();
        }
    });

    // Recheck session when browser restores this page.
    window.addEventListener("pageshow", async () => {
        if (!initialized) return;

        try {
            const { data, error } = await supabase.auth.getSession();

            if (error || !data.session) {
                redirectToLogin();
            }
        } catch {
            redirectToLogin();
        }
    });
}

async function checkAccess() {
    profile = await getProfile();
    applyRoleSidebar(profile);
    if (profile?.role === "super_admin") {
        window.location.replace("dashboard.html");
        return false;
    }

    if (!profile.hospital_id) {
        throw new Error("Your account has no hospital assigned.");
    }

    canEdit = EDIT_ROLES.includes(profile.role);

    if (profile.role === "ward_incharge") {
        assignedWardIds = await getAssignedWardIds({ supabase, profile });

        if (!assignedWardIds.length) {
            showMessage("No Ward / Unit has been assigned to your account. Contact the Nursing Superintendent.", "info");
        }
    }

    // Keep all sidebar modules visible; Staff Nurse data remains limited to own schedule.
const staffProfileNav = $("staff-profile-nav");
    if (staffProfileNav) staffProfileNav.hidden = profile.role !== "staff_nurse";

    if (profile.role === "ward_incharge") {
        const panelTitle = document.querySelector(".roster-panel-header h2");
        const panelDescription = document.querySelector(".roster-panel-header p");
        if (panelTitle) panelTitle.textContent = "Assigned Ward Roster Management";
        if (panelDescription) panelDescription.textContent = "Create and manage weekly or monthly duty schedules only for your assigned Wards / Units.";
        $("roster-table-title").textContent = "Assigned Ward Duty Roster";
    }

    if (profile.role === "staff_nurse") {
        document.querySelector(".roster-summary")?.setAttribute("hidden", "");
        document.querySelector(".roster-authority")?.setAttribute("hidden", "");
        document.querySelector(".shift-settings-grid")?.closest(".roster-panel")?.setAttribute("hidden", "");
        document.getElementById("staff-personal-roster")?.removeAttribute("hidden");
        document.querySelectorAll(".roster-controls .roster-field").forEach(field => {
            field.setAttribute("hidden", "");
        });
        $("generate-roster-button")?.setAttribute("hidden", "");
        $("roster-table-title").textContent = "My Weekly Duty Roster";
        const managementPanel = document.querySelector(".roster-panel");
        const panelTitle = managementPanel?.querySelector(".roster-panel-header h2");
        const panelDescription = managementPanel?.querySelector(".roster-panel-header p");
        if (panelTitle) panelTitle.textContent = "My Duty Roster";
        if (panelDescription) panelDescription.textContent = "Your personal duty schedule. View-only access.";
        periodInput.value = "weekly";
    }

    const adminName = $("admin-name");
    const adminRole = $("admin-role");

    if (adminName) {
        adminName.textContent = profile.full_name || "User";
    }

    if (adminRole) {
        adminRole.textContent = profile.role.replaceAll("_", " ");
    }

    if (!canEdit) {
        showMessage(
            "View-only access: your role cannot modify the duty roster.",
            "info"
        );
    }
    return true;
}

/* =========================================
   DATABASE LOAD
========================================= */

async function loadDepartments() {
    departments = await getRosterDepartments({ supabase, profile });

    if (profile.role === "ward_incharge") {
        const allowedDepartmentIds = new Set(wards.map(ward => ward.department_id).filter(Boolean));
        departments = departments.filter(department => allowedDepartmentIds.has(department.id));
    }
}

async function loadWards() {
    if (profile.role === "ward_incharge" && !assignedWardIds.length) {
        wards = [];
        return;
    }
    wards = await getRosterWards({ supabase, profile, wardIds: assignedWardIds });
}

async function loadShifts() {
    shifts = await getRosterShifts({ supabase, profile });
}

async function loadStaff() {
    if (profile.role === "ward_incharge" && !assignedWardIds.length) {
        staffList = [];
        return;
    }
    staffList = await getRosterStaff({
        supabase,
        profile,
        wardIds: assignedWardIds,
        todayKey: localDateString(today)
    });
}

async function loadRosterRecords() {
    const ownStaffId = profile.role === "staff_nurse" ? staffList[0]?.id : null;
    if (profile.role === "staff_nurse" && !ownStaffId) {
        rosterRecords = [];
        return;
    }

    if (!visibleDates.length) {
        rosterRecords = [];
        return;
    }

    let firstDate = localDateString(visibleDates[0]);
    let lastDate = localDateString(visibleDates[visibleDates.length - 1]);

    if (profile.role === "staff_nurse") {
        const rangeStart = new Date(today);
        const rangeEnd = new Date(today);
        rangeStart.setDate(rangeStart.getDate() - 30);
        rangeEnd.setDate(rangeEnd.getDate() + 30);
        firstDate = localDateString(rangeStart);
        lastDate = localDateString(rangeEnd);
    }

    rosterRecords = await getDutyRosterEntries({
        supabase,
        profile,
        staffId: ownStaffId,
        wardIds: assignedWardIds,
        startDate: firstDate,
        endDate: lastDate
    });
}

/* =========================================
   FILTER DROPDOWNS
========================================= */

function populateSelect(select, items, valueKey, labelKey, allLabel) {
    const previous = select.value;

    select.innerHTML = "";

    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = allLabel;
    select.appendChild(allOption);

    items.forEach(item => {
        const option = document.createElement("option");
        option.value = item[valueKey];
        option.textContent = item[labelKey];
        select.appendChild(option);
    });

    if ([...select.options].some(o => o.value === previous)) {
        select.value = previous;
    } else {
        select.value = "all";
    }
}

function populateFilters() {
    populateSelect(
        departmentInput,
        departments,
        "id",
        "name",
        "All Departments"
    );

    populateSelect(
        wardInput,
        wards,
        "id",
        "ward_name",
        "All Wards"
    );
}

/* =========================================
   FILTER STAFF
========================================= */

function getFilteredStaff() {
    if (profile?.role === "staff_nurse") return staffList;

    const departmentId = departmentInput.value;
    const wardId = wardInput.value;

    return staffList.filter(staff => {
        const staffWardIds = staff.assigned_ward_ids || [staff.ward_id].filter(Boolean);
        const departmentMatch =
            departmentId === "all" ||
            staff.department_id === departmentId ||
            staffWardIds.some(id => wards.find(ward => ward.id === id)?.department_id === departmentId);

        const wardMatch =
            wardId === "all" ||
            staffWardIds.includes(wardId);

        const assignedWardMatch =
            profile?.role !== "ward_incharge" ||
            staffWardIds.some(id => assignedWardIds.includes(id));

        return departmentMatch && wardMatch && assignedWardMatch;
    });
}

/* =========================================
   ROSTER DATA
========================================= */

function getShiftName(shiftId) {
    const shift = shifts.find(item => item.id === shiftId);
    return shift ? shift.shift_name : "";
}

function getShiftLabel(shiftId) {
    const shift = shifts.find(item => item.id === shiftId);
    if (!shift) return "Shift not specified";
    const start = shift.start_time ? shift.start_time.slice(0, 5) : "";
    const end = shift.end_time ? shift.end_time.slice(0, 5) : "";
    const timing = start && end ? ` · ${start}–${end}` : "";
    return `${shift.shift_name}${timing}`;
}

function createRosterData() {
    visibleDates = getVisibleDates();

    const filtered = getFilteredStaff();

    rosterData = filtered.map(staff => {
        const staffRoster = {};

        visibleDates.forEach(date => {
            const dateKey = localDateString(date);

            const record = rosterRecords.find(item =>
                item.staff_id === staff.id &&
                item.duty_date === dateKey
            );

            const staffWardIds = profile.role === "ward_incharge"
                ? (staff.assigned_ward_ids || []).filter(id => assignedWardIds.includes(id))
                : (staff.assigned_ward_ids || [staff.ward_id].filter(Boolean));
            const selectedWardId = wardInput.value !== "all" && staffWardIds.includes(wardInput.value)
                ? wardInput.value
                : null;
            staffRoster[dateKey] = {
                shift: record ? getShiftName(record.shift_id) : "",
                recordId: record?.id || null,
                wardId: record?.ward_id || selectedWardId || staffWardIds[0] || null
            };
        });

        return {
            ...staff,
            shifts: staffRoster
        };
    });
}

/* =========================================
   TABLE HEADER
========================================= */

function renderTableHeader() {
    tableHead.innerHTML = "";

    const baseHeaders = ["Employee Name", "Employee ID", "Ward"];
    if (profile?.role === "ward_incharge") baseHeaders.push("Attendance Today");
    baseHeaders.forEach(label => {
        const th = document.createElement("th");
        th.textContent = label;
        tableHead.appendChild(th);
    });

    visibleDates.forEach(date => {
        const th = document.createElement("th");

        th.textContent =
            `${date.getDate()} ` +
            date.toLocaleDateString("en-IN", { weekday: "short" });

        tableHead.appendChild(th);
    });
}

/* =========================================
   SHIFT OPTIONS
========================================= */

function createShiftOptions(selectedShift) {
    const options = [
        { value: "", label: "—" },
        ...shifts.map(shift => ({
            value: shift.shift_name,
            label: shift.shift_name
        }))
    ];

    return options.map(item => {
        const option = document.createElement("option");

        option.value = item.value;
        option.textContent = item.label;
        option.selected = item.value === selectedShift;

        return option;
    });
}

/* =========================================
   TABLE BODY
========================================= */

function renderTableBody() {
    tableBody.innerHTML = "";

    if (!rosterData.length) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = visibleDates.length + (profile?.role === "ward_incharge" ? 4 : 3);
        if (profile?.role === "ward_incharge") {
            cell.textContent = assignedWardIds.length
                ? "Is Ward / Unit mein abhi koi Staff Nurse assigned nahi hai. Staff Ward Assignment page par jaakar nurse assign karein."
                : "Aapko abhi koi Ward / Unit assign nahi hua hai. Nursing Superintendent se assignment karwayein.";
            if (assignedWardIds.length) {
                const link = document.createElement("a");
                link.href = "staff-ward-assignment.html";
                link.textContent = " Open Staff Ward Assignment";
                link.className = "roster-empty-action";
                cell.appendChild(link);
            }
        } else {
            cell.textContent = "No nursing staff found for this selection.";
        }

        row.appendChild(cell);
        tableBody.appendChild(row);

        updateSummary();
        return;
    }

    rosterData.forEach((staff, staffIndex) => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = staff.full_name || "Unnamed";

        const idCell = document.createElement("td");
        idCell.textContent = staff.employee_id || "—";

        const wardCell = document.createElement("td");
        const visibleStaffWardIds = profile.role === "ward_incharge"
            ? (staff.assigned_ward_ids || []).filter(id => assignedWardIds.includes(id))
            : (staff.assigned_ward_ids || [staff.ward_id].filter(Boolean));
        const displayWardId = wardInput.value !== "all" && visibleStaffWardIds.includes(wardInput.value)
            ? wardInput.value
            : visibleStaffWardIds[0];
        const ward = wards.find(w => w.id === displayWardId);
        wardCell.textContent = ward?.ward_name || "Not Assigned";

        row.append(nameCell, idCell, wardCell);

        if (profile.role === "ward_incharge") {
            const attendanceCell = document.createElement("td");
            const todayAttendance = attendanceRows
                .filter(item => item.nursing_staff_id === staff.id)
                .sort((a, b) => String(b.check_in_at || "").localeCompare(String(a.check_in_at || "")))[0];
            const status = !todayAttendance
                ? "Not Checked In"
                : todayAttendance.check_out_at
                    ? "Checked Out"
                    : "Checked In";
            attendanceCell.textContent = status;
            attendanceCell.className = "attendance-status-cell " + (
                status === "Checked In" ? "is-checked-in" :
                status === "Checked Out" ? "is-checked-out" : "is-not-checked-in"
            );
            row.appendChild(attendanceCell);
        }

        visibleDates.forEach(date => {
            const dateKey = localDateString(date);
            const assignment = staff.shifts[dateKey];
            const shift = assignment.shift || "";

            const cell = document.createElement("td");

            cell.className =
                `shift-cell ${(SHIFT_INFO[shift] || SHIFT_INFO[""]).className}`;

            const select = document.createElement("select");

            select.className = "shift-select";
            select.dataset.staffIndex = staffIndex;
            select.dataset.date = dateKey;

            select.disabled = !canEdit || loading;

            createShiftOptions(shift).forEach(option => {
                select.appendChild(option);
            });

            const printLabel = document.createElement("span");
            printLabel.className = "print-shift";
            printLabel.textContent = shift || "—";

            cell.append(select, printLabel);
            row.appendChild(cell);
        });

        tableBody.appendChild(row);
    });

    updateSummary();
}

/* =========================================
   SUMMARY
========================================= */

function updateSummary() {
    $("total-staff").textContent = rosterData.length;

    const todayKey = localDateString(today);

    let todayDuty = 0;
    let weeklyOff = 0;
    let unassigned = 0;

    rosterData.forEach(staff => {
        const todayShift = staff.shifts[todayKey]?.shift || "";

        if (todayShift && todayShift !== "OFF") todayDuty++;
        if (todayShift === "OFF") weeklyOff++;

        Object.values(staff.shifts).forEach(item => {
            if (!item.shift) unassigned++;
        });
    });

    $("today-duty").textContent = todayDuty;
    $("weekly-off").textContent = weeklyOff;
    $("unassigned-duty").textContent = unassigned;
}

/* =========================================
   DATE LABEL
========================================= */

function updateDateLabel() {
    if (!visibleDates.length) return;

    const first = visibleDates[0];
    const last = visibleDates[visibleDates.length - 1];

    const options = {
        day: "numeric",
        month: "short",
        year: "numeric"
    };

    $("roster-date-label").textContent =
        `${first.toLocaleDateString("en-IN", options)} - ` +
        `${last.toLocaleDateString("en-IN", options)}`;

    $("roster-table-title").textContent =
        periodInput.value === "weekly"
            ? "Weekly Duty Roster"
            : "Monthly Duty Roster";
}

/* =========================================
   PRINT HEADING
========================================= */

function createPrintHeading() {
    const panel = document.querySelector(".roster-table-panel");
    if (!panel) return;

    let heading = $("print-roster-heading");

    if (!heading) {
        heading = document.createElement("div");
        heading.id = "print-roster-heading";
        heading.className = "print-roster-heading";
        panel.insertBefore(heading, panel.firstChild);
    }

    heading.innerHTML = "";

    const title = document.createElement("h1");
    title.textContent = "NurSync Hospital";

    const subtitle = document.createElement("h2");
    subtitle.textContent = "Nursing Department - Duty Roster";

    const details = document.createElement("p");

    const department = departments.find(
        d => d.id === departmentInput.value
    );

    const ward = wards.find(w => w.id === wardInput.value);

    details.textContent =
        `${$("roster-date-label").textContent} | ` +
        `${department?.name || "All Departments"} | ` +
        `${ward?.ward_name || "All Wards"}`;

    heading.append(title, subtitle, details);
}

/* =========================================
   RENDER
========================================= */

function renderStaffPersonalRoster() {
    if (profile?.role !== "staff_nurse") return;

    const todayKey = localDateString(today);
    const ownRecord = rosterRecords.find(record => record.duty_date === todayKey);
    const todayWard = wards.find(ward => ward.id === ownRecord?.ward_id) ||
        wards.find(ward => ward.id === staffList[0]?.ward_id);

    const todayStatus = $("staff-today-status");
    if (todayStatus) {
        todayStatus.textContent = ownRecord ? "Duty Assigned" : "No duty assigned";
        todayStatus.classList.toggle("is-assigned", Boolean(ownRecord));
        todayStatus.classList.toggle("is-no-duty", !ownRecord);
    }
    $("staff-today-shift").textContent = ownRecord
        ? getShiftLabel(ownRecord.shift_id)
        : "";
    $("staff-today-details").textContent = ownRecord
        ? `${todayWard?.ward_name || "Ward not specified"} · ${ownRecord.status || "Scheduled"}`
        : "";

    const upcoming = rosterRecords
        .filter(record => record.duty_date > todayKey)
        .sort((a, b) => a.duty_date.localeCompare(b.duty_date))
        .slice(0, 7);
    const history = rosterRecords
        .filter(record => record.duty_date < todayKey)
        .sort((a, b) => b.duty_date.localeCompare(a.duty_date))
        .slice(0, 7);

    const renderList = (containerId, records, emptyText) => {
        const container = $(containerId);
        if (!container) return;
        container.replaceChildren();

        if (!records.length) {
            const empty = document.createElement("p");
            empty.className = "staff-duty-empty";
            empty.textContent = emptyText;
            container.appendChild(empty);
            return;
        }

        records.forEach(record => {
            const item = document.createElement("article");
            item.className = "staff-duty-item";

            const date = document.createElement("strong");
            date.textContent = new Date(`${record.duty_date}T00:00:00`)
                .toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

            const detail = document.createElement("span");
            const ward = wards.find(entry => entry.id === record.ward_id) ||
                wards.find(entry => entry.id === staffList[0]?.ward_id);
            detail.textContent = `${getShiftLabel(record.shift_id)} · ${ward?.ward_name || "Ward not specified"} · ${record.status || "Scheduled"}`;

            item.append(date, detail);
            container.appendChild(item);
        });
    };

    renderList("staff-upcoming-duties", upcoming, "No upcoming duties assigned.");
    renderList("staff-duty-history", history, "No previous duty records found.");
}

function renderRoster() {
    if (!profile) return;

    createRosterData();
    renderStaffPersonalRoster();
    renderTableHeader();
    renderTableBody();
    updateDateLabel();
    createPrintHeading();
}

/* =========================================
   SAVE / DELETE SHIFT
========================================= */

async function saveShift(event) {
    const select = event.target;

    if (!select.classList.contains("shift-select")) return;
    if (!canEdit || loading) return;

    const staffIndex = Number(select.dataset.staffIndex);
    const date = select.dataset.date;
    const shiftName = select.value;

    const staff = rosterData[staffIndex];
    if (!staff) return;

    const assignment = staff.shifts[date];
    const previousShift = assignment.shift;

    try {
        select.disabled = true;

        if (!shiftName) {
            if (assignment.recordId) {
                await saveDutyRosterWorkflow({ supabase, profile, recordId: assignment.recordId, payload: null, wardIds: assignedWardIds });
            }
        } else {
            const selectedShift = shifts.find(s => s.shift_name === shiftName);
            if (!selectedShift) throw new Error("This shift is not configured in the database.");
            const payload = {
                hospital_id: profile.hospital_id,
                staff_id: staff.id,
                ward_id: assignment.wardId || (wardInput.value !== "all" ? wardInput.value : staff.ward_id || staff.assigned_ward_ids?.[0] || null),
                shift_id: selectedShift.id,
                duty_date: date,
                status: shiftName === "OFF" ? "weekly_off" : "scheduled"
            };
            assignment.recordId = await saveDutyRosterWorkflow({
                supabase, profile, recordId: assignment.recordId, payload, wardIds: assignedWardIds
            });
        }

        await loadRosterRecords();
        renderRoster();

        showMessage(
            `${staff.full_name}: ${shiftName || "Unassigned"} saved for ${date}.`
        );

    } catch (error) {
        console.error("Roster save failed:", error);

        showMessage(error.message, "error");

        await loadRosterRecords().catch(() => {});
        renderRoster();

    } finally {
        if (select.isConnected) {
            select.disabled = !canEdit;
        }
    }
}

/* =========================================
   GENERATE / PRINT
========================================= */

async function handleGenerate() {
    if (!profile) return;

    try {
        setLoading(true);

        visibleDates = getVisibleDates();

        if (profile.role === "ward_incharge") {
            assignedWardIds = await getAssignedWardIds({ supabase, profile });
            await Promise.all([loadWards(), loadShifts()]);
            await loadDepartments();
            await loadStaff();
            populateFilters();
        }

        await loadRosterRecords();
        if (profile.role === "ward_incharge") {
            attendanceRows = await getRosterAttendanceRows({
                supabase, profile, dateKey: localDateString(today)
            });
        }
        renderRoster();

        showMessage("Roster and today's attendance loaded from Supabase.");

    } catch (error) {
        console.error("Roster loading failed:", error);
        showMessage(error.message, "error");

    } finally {
        setLoading(false);
        renderRoster();
    }
}

function printRoster() {
    if (!rosterData.length) {
        showMessage("No roster available to print.", "error");
        return;
    }

    createPrintHeading();
    window.print();
}

/* =========================================
   EVENT LISTENERS
========================================= */

function setupPageEvents() {
    $("generate-roster-button")
        ?.addEventListener("click", handleGenerate);

    $("print-roster-button")
        ?.addEventListener("click", printRoster);

    $("download-pdf-button")
        ?.addEventListener("click", printRoster);

    tableBody.addEventListener("change", saveShift);

    periodInput.addEventListener("change", handleGenerate);
    monthInput.addEventListener("change", handleGenerate);

    departmentInput.addEventListener("change", renderRoster);
    wardInput.addEventListener("change", renderRoster);

    window.addEventListener("focus", () => {
        if (initialized && profile?.role === "ward_incharge" && !loading) {
            handleGenerate();
        }
    });
}

/* =========================================
   INITIALIZE
========================================= */

async function initialize() {
    if (
        !monthInput ||
        !periodInput ||
        !departmentInput ||
        !wardInput ||
        !tableHead ||
        !tableBody
    ) {
        console.error("Duty Roster: Required HTML elements are missing.");
        return;
    }

    // Remove the old frontend demo label.
    document.querySelector(".demo-badge")?.remove();

    setupAuthentication();
    setupPageEvents();

    try {
        setLoading(true);
        showMessage("Checking login and connecting to Supabase...", "info");

        monthInput.value =
            `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

        if (!(await checkAccess())) return;

        visibleDates = getVisibleDates();

        await Promise.all([
            loadShifts(),
            loadStaff(),
            ...(profile.role === "staff_nurse"
                ? []
                : [loadDepartments(), loadWards(), loadRosterRecords()])
        ]);

        if (profile.role === "ward_incharge") {
            const allowedDepartmentIds = new Set(wards.map(ward => ward.department_id).filter(Boolean));
            departments = departments.filter(department => allowedDepartmentIds.has(department.id));
            if (departmentInput) departmentInput.value = "all";
        }

        if (profile.role !== "staff_nurse") populateFilters();

        if (profile.role === "ward_incharge" && !assignedWardIds.length) {
            showMessage("No assigned Ward / Unit found. Ask the Nursing Superintendent to assign at least one Ward.", "info");
        }

        if (profile.role === "staff_nurse") {
            await loadRosterRecords();
        }
        if (profile.role === "ward_incharge") {
            attendanceRows = await getRosterAttendanceRows({
                supabase, profile, dateKey: localDateString(today)
            });
        }

        if (profile.role === "staff_nurse") {
            const wardIds = [...new Set([
                staffList[0]?.ward_id,
                ...rosterRecords.map(record => record.ward_id)
            ].filter(Boolean))];

            if (wardIds.length) {
                wards = await getStaffRosterWards({ supabase, profile, wardIds });
            }
        }

        renderRoster();

        initialized = true;

        if (profile.role === "ward_incharge" && !assignedWardIds.length) {
            showMessage(
                "No Ward / Unit has been assigned. Contact the Nursing Superintendent.",
                "info"
            );
        } else if (!canEdit) {
            showMessage(
                "Roster connected. Your account has view-only access.",
                "info"
            );
        } else {
            showMessage(
                "Duty Roster connected successfully.",
                "success"
            );
        }

    } catch (error) {
        console.error("Duty Roster initialization failed:", error);

        const authErrors = [
            "NO_ACTIVE_SESSION",
            "PROFILE_NOT_FOUND",
            "ACCOUNT_INACTIVE"
        ];

        if (authErrors.includes(error.message)) {
            redirectToLogin();
            return;
        }

        showMessage(
            error.message || "Unable to connect to Supabase.",
            "error"
        );

    } finally {
        setLoading(false);
    }
}

initialize();


