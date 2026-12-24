import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js?v=20261224-menu-stability-2";
import {
    getEmployeeIdReservations,
    linkEmployeeIdReservation,
    deleteEmployeeIdReservation
} from "./application/use-cases/employee-reservation-workflows.js";

const $ = id => document.getElementById(id);
const authorizedRoles = ["hr_manager", "hospital_admin"];

let currentProfile = null;
let allReservations = [];

function showMessage(message, type = "info") {
    const box = $("reservation-message");
    if (!box) return;
    box.textContent = message;
    box.className = `staff-message ${type}`;
}

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function addCell(row, text) {
    const cell = createElement("td", "", text || "—");
    row.appendChild(cell);
    return cell;
}

function formatDate(date) {
    if (!date) return "—";
    return new Date(date).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function formatReservationStatus(status) {
    return ({
        reserved: "Reserved",
        invited: "Invited",
        activated: "Activated",
        cancelled: "Cancelled",
        expired: "Expired"
    })[status] || status || "Unknown";
}

async function loadReservations() {
    const panel = $("reserved-employee-ids-panel");
    const tbody = $("reservations-table-body");
    if (!panel || !tbody) return;

    if (!authorizedRoles.includes(currentProfile?.role)) {
        panel.hidden = true;
        return;
    }

    panel.hidden = false;
    tbody.replaceChildren();

    const loadingRow = document.createElement("tr");
    const loadingCell = addCell(loadingRow, "Loading reservations...");
    loadingCell.colSpan = 6;
    tbody.appendChild(loadingRow);
    showMessage("Loading reserved Employee IDs...", "info");

    try {
        const data = await getEmployeeIdReservations({ supabase, profile: currentProfile });
        allReservations = data.reservations || [];
        renderReservations();
        showMessage(`${allReservations.length} reservation(s) found.`, "success");
    } catch (error) {
        console.error("Reservation loading error:", error);
        tbody.replaceChildren();
        const row = document.createElement("tr");
        const cell = addCell(row, "Unable to load reservations. Please refresh and try again.");
        cell.colSpan = 6;
        tbody.appendChild(row);
        showMessage(error.message || "Unable to load reservations.", "error");
    }
}

function renderReservations() {
    const tbody = $("reservations-table-body");
    if (!tbody) return;
    tbody.replaceChildren();

    if (!allReservations.length) {
        const row = document.createElement("tr");
        const cell = addCell(row, "No Employee ID reservations found.");
        cell.colSpan = 6;
        tbody.appendChild(row);
        return;
    }

    allReservations.forEach(reservation => {
        const row = document.createElement("tr");
        addCell(row, reservation.temp_employee_id);
        addCell(row, reservation.email);
        addCell(row, reservation.mobile_number);
        const statusCell = addCell(row, formatReservationStatus(reservation.status));
        statusCell.classList.add(`reservation-status-${reservation.status}`);
        addCell(row, formatDate(reservation.created_at));

        const actionCell = document.createElement("td");
        const viewButton = createElement("button", "record-view-button", "View");
        viewButton.type = "button";
        viewButton.setAttribute("aria-expanded", "false");
        actionCell.appendChild(viewButton);

        if (!reservation.linked_staff_id && reservation.status === "reserved") {
            const linkButton = createElement("button", "link-reserved-id-button", "Link to Existing Staff");
            linkButton.type = "button";
            linkButton.addEventListener("click", () => linkReservedEmployeeId(reservation, linkButton));
            actionCell.appendChild(linkButton);

            const deleteButton = createElement("button", "delete-reserved-id-button", "Delete");
            deleteButton.type = "button";
            deleteButton.setAttribute("aria-label", `Delete reservation ${reservation.temp_employee_id}`);
            deleteButton.addEventListener("click", () => deleteReservation(reservation, deleteButton));
            actionCell.appendChild(deleteButton);
        } else if (reservation.linked_staff_id) {
            actionCell.appendChild(createElement("span", "reservation-linked", "Linked"));
        }

        row.appendChild(actionCell);
        tbody.appendChild(row);

        const detailRow = document.createElement("tr");
        detailRow.className = "inline-view-row";
        detailRow.hidden = true;
        const detailCell = document.createElement("td");
        detailCell.colSpan = 6;
        const detailGrid = createElement("div", "inline-view-grid");
        [
            ["Temporary Employee ID", reservation.temp_employee_id],
            ["Email Address", reservation.email],
            ["Mobile Number", reservation.mobile_number],
            ["Status", formatReservationStatus(reservation.status)],
            ["Reserved On", formatDate(reservation.created_at)],
            ["Linked Staff Record", reservation.linked_staff_id ? "Yes" : "No"]
        ].forEach(([label, detail]) => {
            const item = createElement("div", "inline-view-item");
            item.append(
                createElement("span", "", label),
                createElement("strong", "", detail || "—")
            );
            detailGrid.appendChild(item);
        });
        detailCell.appendChild(detailGrid);
        detailRow.appendChild(detailCell);
        tbody.appendChild(detailRow);

        viewButton.addEventListener("click", () => {
            const opening = detailRow.hidden;
            detailRow.hidden = !opening;
            viewButton.textContent = opening ? "Hide" : "View";
            viewButton.setAttribute("aria-expanded", String(opening));
        });
    });
}

async function deleteReservation(reservation, button) {
    if (!authorizedRoles.includes(currentProfile?.role)) {
        showMessage("Only HR Manager or Hospital Admin can delete reservations.", "error");
        return;
    }
    if (reservation.linked_staff_id || reservation.status !== "reserved") {
        showMessage("Only unlinked Reserved Employee IDs can be deleted.", "error");
        return;
    }

    const confirmed = window.confirm(
        `Delete the unlinked reservation ${reservation.temp_employee_id}? This removes only the reservation entry. No employee login account or nursing staff profile will be deleted.`
    );
    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Deleting...";
    showMessage("Deleting the unlinked Employee ID reservation...", "info");

    try {
        await deleteEmployeeIdReservation({
            supabase,
            profile: currentProfile,
            reservationId: reservation.id
        });
        showMessage(`Reservation ${reservation.temp_employee_id} deleted. No employee account or staff profile was deleted.`, "success");
        await loadReservations();
    } catch (error) {
        console.error("Delete reserved Employee ID error:", error);
        showMessage(error.message || "Unable to delete this reservation.", "error");
        button.disabled = false;
        button.textContent = "Delete";
    }
}

async function linkReservedEmployeeId(reservation, button) {
    if (!authorizedRoles.includes(currentProfile?.role)) {
        showMessage("Only HR Manager or Hospital Admin can link reserved IDs.", "error");
        return;
    }
    const confirmed = window.confirm(
        `Link ${reservation.temp_employee_id} to the existing active Staff Nurse record with email ${reservation.email}? No new account or staff record will be created.`
    );
    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Linking...";
    showMessage("Verifying the existing Staff Nurse account and linking the reserved ID...", "info");
    try {
        const data = await linkEmployeeIdReservation({ supabase, profile: currentProfile, reservationId: reservation.id });
        showMessage(
            `${data.temp_employee_id} successfully linked to ${data.staff_name}. Existing Staff Nurse account retained; no duplicate created.`,
            "success"
        );
        await loadReservations();
    } catch (error) {
        console.error("Link reserved ID error:", error);
        showMessage(error.message || "Unable to link reserved ID.", "error");
        button.disabled = false;
        button.textContent = "Link to Existing Staff";
    }
}

$("refresh-reservations-button")?.addEventListener("click", async () => {
    const button = $("refresh-reservations-button");
    button.disabled = true;
    button.textContent = "Refreshing...";
    try {
        await loadReservations();
    } finally {
        button.disabled = false;
        button.textContent = "Refresh";
    }
});

$("logout-button")?.addEventListener("click", async () => {
    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
        showMessage("Unable to sign out. Please try again.", "error");
    }
});

async function initializeReservationsPage() {
    try {
        const session = await getSession();
        if (!session) {
            window.location.replace("login.html");
            return;
        }
        const profile = await getProfile(session);
        if (!profile || profile.is_active !== true) {
            await logout();
            window.location.replace("login.html");
            return;
        }
        if (!authorizedRoles.includes(profile.role)) {
            window.location.replace("dashboard.html");
            return;
        }
        if (!profile.hospital_id) throw new Error("Hospital account is not configured.");

        currentProfile = profile;
        setupStaffSidebar(profile);
        const reservationsPanel = $("reserved-employee-ids-panel");
        if (reservationsPanel) reservationsPanel.hidden = false;

        const adminName = $("admin-name");
        const adminRole = $("admin-role");
        if (adminName) adminName.textContent = profile.full_name || "Admin";
        if (adminRole) adminRole.textContent = profile.role.replaceAll("_", " ");
        await loadReservations();
    } catch (error) {
        console.error("Reserved Employee IDs initialization error:", error);
        showMessage(error.message || "Unable to load reserved Employee IDs.", "error");
    }
}

initializeReservationsPage();
