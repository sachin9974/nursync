
import { supabase } from "./supabase.js";
import { getProfile, logout } from "./auth.js";

const $ = (id) => document.getElementById(id);

const monthInput = $("roster-month");
const periodInput = $("roster-period");
const departmentInput = $("roster-department");
const wardInput = $("roster-ward");
const tableHead = $("roster-table-head");
const tableBody = $("roster-table-body");
const messageBox = $("roster-message");

const SHIFT_INFO = {
    M: { name: "Morning", className: "morning" },
    E: { name: "Evening", className: "evening" },
    N: { name: "Night", className: "night" },
    G: { name: "General", className: "general" },
    OFF: { name: "Weekly Off", className: "off" },
    "": { name: "Unassigned", className: "unassigned" }
};

const EDIT_ROLES = [
    "nursing_supervisor",
    "deputy_superintendent",
    "nursing_superintendent",
    "hospital_admin"
];

let profile = null;
let staffList = [];
let departments = [];
let wards = [];
let shifts = [];
let rosterRecords = [];
let rosterData = [];
let visibleDates = [];
let canEdit = false;
let loading = false;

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

async function checkAccess() {
    profile = await getProfile();

    if (!profile.hospital_id) {
        throw new Error("Your account has no hospital assigned.");
    }

    canEdit = EDIT_ROLES.includes(profile.role);

    if (profile.role === "super_admin") {
        canEdit = false;
    }

    $("admin-name") && (
        $("admin-name").textContent = profile.full_name || "User"
    );

    $("admin-role") && (
        $("admin-role").textContent =
            profile.role.replaceAll("_", " ")
    );

    if (!canEdit) {
        showMessage(
            "View-only access: your role cannot modify the duty roster.",
            "info"
        );
    }

    const logoutButton = $("logout-button");

    logoutButton?.addEventListener("click", async () => {
        try {
            await logout();
            window.location.href = "index.html";
        } catch (error) {
            showMessage(error.message, "error");
        }
    });
}

/* =========================================
   LOAD DATABASE DATA
========================================= */

async function loadDepartments() {
    const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("hospital_id", profile.hospital_id)
        .eq("is_active", true)
        .order("name");

    if (error) throw error;

    departments = data || [];
}

async function loadWards() {
    const { data, error } = await supabase
        .from("wards")
        .select("id, ward_name, department_id")
        .eq("hospital_id", profile.hospital_id)
        .eq("is_active", true)
        .order("ward_name");

    if (error) throw error;

    wards = data || [];
}

async function loadShifts() {
    const { data, error } = await supabase
        .from("shifts")
        .select("id, shift_name, start_time, end_time")
        .eq("hospital_id", profile.hospital_id)
        .order("start_time");

    if (error) throw error;

    shifts = data || [];
}

async function loadStaff() {
    const { data, error } = await supabase
        .from("nursing_staff")
        .select(`
            id,
            employee_id,
            full_name,
            department_id,
            ward_id,
            employment_status
        `)
        .eq("hospital_id", profile.hospital_id)
        .order("full_name");

    if (error) throw error;

    staffList = (data || []).filter(staff =>
        !staff.employment_status ||
        staff.employment_status === "active"
    );
}

async function loadRosterRecords() {
    const firstDate = localDateString(visibleDates[0]);
    const lastDate = localDateString(
        visibleDates[visibleDates.length - 1]
    );

    const { data, error } = await supabase
        .from("duty_rosters")
        .select(`
            id,
            staff_id,
            ward_id,
            shift_id,
            duty_date,
            status
        `)
        .eq("hospital_id", profile.hospital_id)
        .gte("duty_date", firstDate)
        .lte("duty_date", lastDate);

    if (error) throw error;

    rosterRecords = data || [];
}

/* =========================================
   DROPDOWNS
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
    const departmentId = departmentInput.value;
    const wardId = wardInput.value;

    return staffList.filter(staff => {
        const departmentMatch =
            departmentId === "all" ||
            staff.department_id === departmentId;

        const wardMatch =
            wardId === "all" ||
            staff.ward_id === wardId;

        return departmentMatch && wardMatch;
    });
}

/* =========================================
   ROSTER DATA
========================================= */

function getShiftName(shiftId) {
    const shift = shifts.find(item => item.id === shiftId);
    return shift ? shift.shift_name : "";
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

            staffRoster[dateKey] = {
                shift: record ? getShiftName(record.shift_id) : "",
                recordId: record?.id || null,
                wardId: record?.ward_id || staff.ward_id || null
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

    ["Employee Name", "Employee ID", "Ward"].forEach(label => {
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
        })),
        { value: "OFF", label: "OFF (Setup pending)", disabled: true }
    ];

    return options.map(item => {
        const option = document.createElement("option");

        option.value = item.value;
        option.textContent = item.label;
        option.selected = item.value === selectedShift;
        option.disabled = Boolean(item.disabled);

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

        cell.colSpan = visibleDates.length + 3;
        cell.textContent = "No nursing staff found for this selection.";

        row.appendChild(cell);
        tableBody.appendChild(row);

        updateSummary();
        return;
    }

    rosterData.forEach((staff, staffIndex) => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = staff.full_name;

        const idCell = document.createElement("td");
        idCell.textContent = staff.employee_id;

        const wardCell = document.createElement("td");
        const ward = wards.find(w => w.id === staff.ward_id);
        wardCell.textContent = ward?.ward_name || "Not Assigned";

        row.append(nameCell, idCell, wardCell);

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

function renderRoster() {
    createRosterData();
    renderTableHeader();
    renderTableBody();
    updateDateLabel();
    createPrintHeading();
}

/* =========================================
   SAVE / DELETE ROSTER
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
                const { error } = await supabase
                    .from("duty_rosters")
                    .delete()
                    .eq("id", assignment.recordId)
                    .eq("hospital_id", profile.hospital_id);

                if (error) throw error;
            }
        } else {
            const selectedShift = shifts.find(
                s => s.shift_name === shiftName
            );

            if (!selectedShift) {
                throw new Error(
                    "This shift is not configured in the database."
                );
            }

            const payload = {
                hospital_id: profile.hospital_id,
                staff_id: staff.id,
                ward_id: staff.ward_id || null,
                shift_id: selectedShift.id,
                duty_date: date,
                status: "scheduled"
            };

            if (assignment.recordId) {
                const { error } = await supabase
                    .from("duty_rosters")
                    .update(payload)
                    .eq("id", assignment.recordId)
                    .eq("hospital_id", profile.hospital_id);

                if (error) throw error;
            } else {
                const { data, error } = await supabase
                    .from("duty_rosters")
                    .insert(payload)
                    .select("id")
                    .single();

                if (error) throw error;

                assignment.recordId = data.id;
            }
        }

        assignment.shift = shiftName;

        await loadRosterRecords();
        renderRoster();

        showMessage(
            `${staff.full_name}: ${shiftName || "Unassigned"} saved for ${date}.`
        );

    } catch (error) {
        console.error("Roster save failed:", error);

        select.value = previousShift;
        showMessage(error.message, "error");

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
    try {
        setLoading(true);
        visibleDates = getVisibleDates();

        await loadRosterRecords();
        renderRoster();

        showMessage("Roster loaded from Supabase.");
    } catch (error) {
        console.error(error);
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

    try {
        setLoading(true);
        showMessage("Connecting to Supabase...", "info");

        monthInput.value =
            `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

        await checkAccess();

        await Promise.all([
            loadDepartments(),
            loadWards(),
            loadShifts(),
            loadStaff()
        ]);

        populateFilters();

        const demoBadge = document.querySelector(".demo-badge");
        if (demoBadge) demoBadge.style.display = "none";

        visibleDates = getVisibleDates();

        await loadRosterRecords();

        renderRoster();

        if (!shifts.some(s => s.shift_name === "OFF")) {
            showMessage(
                "Connected. M/E/N/G shifts are ready. OFF setup is pending.",
                "info"
            );
        } else {
            showMessage("Duty Roster connected successfully.", "success");
        }

    } catch (error) {
        console.error("Duty Roster initialization failed:", error);

        showMessage(
            error.message || "Unable to connect to Supabase.",
            "error"
        );
    } finally {
        setLoading(false);
        renderRoster();
    }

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
}

initialize();
