
/* =========================================
   NURSYNC - DUTY ROSTER
   Frontend Demo - No Supabase Connection
========================================= */

const $ = (id) => document.getElementById(id);

const monthInput = $("roster-month");
const periodInput = $("roster-period");
const departmentInput = $("roster-department");
const wardInput = $("roster-ward");

const tableHead = $("roster-table-head");
const tableBody = $("roster-table-body");

const messageBox = $("roster-message");

const SHIFT_INFO = {
    M: {
        name: "Morning",
        time: "07:00 AM - 01:00 PM",
        short: "07 AM-01 PM",
        className: "morning"
    },
    E: {
        name: "Evening",
        time: "01:00 PM - 07:00 PM",
        short: "01 PM-07 PM",
        className: "evening"
    },
    N: {
        name: "Night",
        time: "07:00 PM - 07:00 AM",
        short: "07 PM-07 AM",
        className: "night"
    },
    G: {
        name: "General",
        time: "09:00 AM - 05:00 PM",
        short: "09 AM-05 PM",
        className: "general"
    },
    OFF: {
        name: "Weekly Off",
        time: "No Duty",
        short: "OFF",
        className: "off"
    },
    "": {
        name: "Unassigned",
        time: "Not Assigned",
        short: "—",
        className: "unassigned"
    }
};

// DEMO STAFF
// Later this list will come from Supabase.

const demoStaff = [
    {
        id: "NUR-AMD-26-0001",
        name: "Nurse A",
        department: "General Nursing",
        ward: "General Ward"
    },
    {
        id: "NUR-AMD-26-0002",
        name: "Nurse B",
        department: "Critical Care",
        ward: "ICU"
    },
    {
        id: "NUR-AMD-26-0003",
        name: "Nurse C",
        department: "Emergency",
        ward: "Emergency Ward"
    },
    {
        id: "NUR-AMD-26-0004",
        name: "Nurse D",
        department: "Operation Theatre",
        ward: "OT"
    },
    {
        id: "NUR-AMD-26-0005",
        name: "Nurse E",
        department: "Pediatrics",
        ward: "Pediatric Ward"
    },
    {
        id: "NUR-AMD-26-0006",
        name: "Nurse F",
        department: "General Nursing",
        ward: "General Ward"
    }
];

let rosterData = [];
let visibleDates = [];
let filteredStaff = [];

const today = new Date();

function localDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function showMessage(message, type = "success") {
    messageBox.textContent = message;
    messageBox.className = `roster-message ${type}`;

    window.clearTimeout(showMessage.timer);

    showMessage.timer = window.setTimeout(() => {
        messageBox.className = "roster-message";
        messageBox.textContent = "";
    }, 4500);
}

function getSelectedMonth() {
    if (!monthInput.value) {
        return new Date(today.getFullYear(), today.getMonth(), 1);
    }

    const [year, month] = monthInput.value.split("-").map(Number);

    return new Date(year, month - 1, 1);
}

function getVisibleDates() {
    const monthDate = getSelectedMonth();
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    if (periodInput.value === "monthly") {
        return Array.from({ length: daysInMonth }, (_, index) => {
            return new Date(year, month, index + 1);
        });
    }

    // Weekly view: week containing today if the
    // selected month is current; otherwise first week.

    let referenceDate;

    if (
        year === today.getFullYear() &&
        month === today.getMonth()
    ) {
        referenceDate = new Date(today);
    } else {
        referenceDate = new Date(year, month, 1);
    }

    const mondayOffset = (referenceDate.getDay() + 6) % 7;

    const monday = new Date(referenceDate);
    monday.setDate(referenceDate.getDate() - mondayOffset);

    return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(monday);
        date.setDate(monday.getDate() + index);
        return date;
    });
}

function getShiftForStaff(staffIndex, date) {
    const day = date.getDate();

    // Demo rotation only.
    // Actual roster assignments will be stored later.

    const patterns = [
        ["M", "M", "E", "E", "N", "N", "OFF"],
        ["E", "E", "N", "N", "OFF", "M", "M"],
        ["N", "N", "OFF", "M", "M", "E", "E"],
        ["G", "G", "M", "M", "OFF", "E", "E"],
        ["M", "E", "N", "OFF", "G", "M", "E"],
        ["E", "OFF", "G", "M", "N", "E", "M"]
    ];

    const pattern = patterns[staffIndex % patterns.length];

    return pattern[(day - 1) % pattern.length];
}

function getFilteredStaff() {
    const department = departmentInput.value;
    const ward = wardInput.value;

    return demoStaff.filter((staff) => {
        const departmentMatch =
            department === "all" ||
            staff.department === department;

        const wardMatch =
            ward === "all" ||
            staff.ward === ward;

        return departmentMatch && wardMatch;
    });
}

function createRosterData() {
    visibleDates = getVisibleDates();
    filteredStaff = getFilteredStaff();

    rosterData = filteredStaff.map((staff) => {
        const shifts = {};

        visibleDates.forEach((date, index) => {
            shifts[localDateString(date)] =
                getShiftForStaff(demoStaff.indexOf(staff), date);
        });

        return {
            ...staff,
            shifts
        };
    });
}

function renderTableHeader() {
    tableHead.innerHTML = `
        <th>Employee Name</th>
        <th>Employee ID</th>
    `;

    visibleDates.forEach((date) => {
        const th = document.createElement("th");

        th.innerHTML = `
            ${date.getDate()}
            <br>
            <small>${date.toLocaleDateString("en-IN", {
                weekday: "short"
            })}</small>
        `;

        tableHead.appendChild(th);
    });
}

function getShiftOptions(selectedShift) {
    const shifts = ["M", "E", "N", "G", "OFF", ""];

    return shifts.map((shift) => {
        const selected = shift === selectedShift ? "selected" : "";

        const label = shift || "Unassigned";

        return `
            <option value="${shift}" ${selected}>
                ${label}
            </option>
        `;
    }).join("");
}

function renderTableBody() {
    tableBody.innerHTML = "";

    if (filteredStaff.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = visibleDates.length + 2;
        cell.textContent = "No staff found for this selection.";

        row.appendChild(cell);
        tableBody.appendChild(row);

        return;
    }

    rosterData.forEach((staff, staffIndex) => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = staff.name;

        const idCell = document.createElement("td");
        idCell.textContent = staff.id;

        row.appendChild(nameCell);
        row.appendChild(idCell);

        visibleDates.forEach((date) => {
            const dateKey = localDateString(date);
            const shift = staff.shifts[dateKey] || "";
            const info = SHIFT_INFO[shift];

            const cell = document.createElement("td");
            cell.className = `shift-cell ${info.className}`;

            const select = document.createElement("select");

            select.className = "shift-select";
            select.dataset.staffIndex = staffIndex;
            select.dataset.date = dateKey;
            select.setAttribute(
                "aria-label",
                `${staff.name}, ${dateKey} shift`
            );

            select.innerHTML = getShiftOptions(shift);

            const printLabel = document.createElement("span");
            printLabel.className = "print-shift";
            printLabel.innerHTML = `
                ${info.short}
                <small>${info.time}</small>
            `;

            cell.appendChild(select);
            cell.appendChild(printLabel);

            row.appendChild(cell);
        });

        tableBody.appendChild(row);
    });

    updateSummary();
}

function updateSummary() {
    $("total-staff").textContent = filteredStaff.length;

    const todayKey = localDateString(today);

    const todayIsVisible = visibleDates.some(
        (date) => localDateString(date) === todayKey
    );

    let todayDuty = 0;
    let weeklyOff = 0;
    let unassigned = 0;

    rosterData.forEach((staff) => {
        if (todayIsVisible) {
            const shift = staff.shifts[todayKey];

            if (shift && shift !== "OFF") {
                todayDuty++;
            }

            if (shift === "OFF") {
                weeklyOff++;
            }
        }

        Object.values(staff.shifts).forEach((shift) => {
            if (!shift) {
                unassigned++;
            }
        });
    });

    $("today-duty").textContent = todayDuty;
    $("weekly-off").textContent = weeklyOff;
    $("unassigned-duty").textContent = unassigned;
}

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

    const department =
        departmentInput.value === "all"
            ? "All Departments"
            : departmentInput.value;

    const ward =
        wardInput.value === "all"
            ? "All Wards"
            : wardInput.value;

    heading.innerHTML = `
        <h1>NurSync Hospital</h1>
        <h2>Nursing Department - Duty Roster</h2>
        <p>
            ${$("roster-date-label").textContent}
            | ${department}
            | ${ward}
        </p>
        <p>Prepared for official nursing duty scheduling</p>
    `;
}

function renderRoster() {
    createRosterData();
    renderTableHeader();
    renderTableBody();
    updateDateLabel();
    createPrintHeading();
}

function handleShiftChange(event) {
    const select = event.target;

    if (!select.classList.contains("shift-select")) return;

    const staffIndex = Number(select.dataset.staffIndex);
    const date = select.dataset.date;
    const shift = select.value;

    const staff = rosterData[staffIndex];

    if (!staff) return;

    staff.shifts[date] = shift;

    const info = SHIFT_INFO[shift];

    const cell = select.closest("td");

    cell.className = `shift-cell ${info.className}`;

    const printLabel = cell.querySelector(".print-shift");

    printLabel.innerHTML = `
        ${info.short}
        <small>${info.time}</small>
    `;

    updateSummary();
    showMessage(`${staff.name}'s duty updated for ${date}.`);
}

function handleGenerate() {
    renderRoster();
    showMessage("Roster generated successfully.");
}

function printRoster() {
    if (!rosterData.length) {
        showMessage("Please generate a roster first.", "error");
        return;
    }

    createPrintHeading();

    window.print();
}

function initialize() {
    monthInput.value =
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

    $("generate-roster-button").addEventListener(
        "click",
        handleGenerate
    );

    $("print-roster-button").addEventListener(
        "click",
        printRoster
    );

    $("download-pdf-button").addEventListener(
        "click",
        () => {
            showMessage(
                "In the print window, choose Save as PDF to download your roster."
            );

            printRoster();
        }
    );

    tableBody.addEventListener("change", handleShiftChange);

    periodInput.addEventListener("change", renderRoster);
    monthInput.addEventListener("change", renderRoster);
    departmentInput.addEventListener("change", renderRoster);
    wardInput.addEventListener("change", renderRoster);

    renderRoster();
}

initialize();
