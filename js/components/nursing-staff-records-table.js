// Shared nursing staff records table renderer.
import { getStaffDepartmentName, getStaffWardName } from "../data/nursing-staff-data.js?v=20261220-staff-perf-1";
const createElement = (tag, className = "", text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
};

const photoObservers = [];

const addCell = (row, text) => {
    const cell = createElement("td", "", text || "—");
    row.appendChild(cell);
    return cell;
};

const normalizeStatus = status => {
    const aliases = { "on leave": "on_leave", "left hospital": "left" };
    const normalized = (status || "active").toLowerCase().trim();
    return aliases[normalized] || normalized;
};

const formatStatus = status => ({
    active: "Active",
    inactive: "Inactive",
    on_leave: "On Leave",
    left: "Left Hospital",
    retired: "Retired"
})[status] || status || "Active";

const formatDate = date => {
    if (!date) return "—";
    return new Date(date).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
};

export async function renderNursingStaffRecordsTable({
    tbody, staff, departments, wards, wardAssignments,
    role, search = "", filter = "", photoUrl, metrics = {}
}) {
    if (!tbody) return;
    photoObservers.forEach(observer => observer.disconnect());
    photoObservers.length = 0;
    tbody.replaceChildren();

    const normalizedSearch = search.toLowerCase();
    const filtered = staff.filter(item => {
        const searchable = [
            item.full_name, item.employee_id, item.temp_employee_id,
            item.permanent_employee_id, item.registration_number
        ];
        const matchesSearch = searchable.some(value =>
            (value || "").toLowerCase().includes(normalizedSearch)
        );
        const matchesStatus = !filter || normalizeStatus(item.employment_status) === filter;
        return matchesSearch && matchesStatus;
    });

    if (metrics.total) metrics.total.textContent = staff.length;
    if (metrics.active) {
        metrics.active.textContent = staff.filter(
            item => normalizeStatus(item.employment_status) === "active"
        ).length;
    }
    if (metrics.inactive) {
        metrics.inactive.textContent = staff.filter(
            item => normalizeStatus(item.employment_status) === "inactive"
        ).length;
    }

    if (!filtered.length) {
        const row = document.createElement("tr");
        addCell(row, "No nursing staff records found.").colSpan = 9;
        tbody.appendChild(row);
        return;
    }

    for (const item of filtered) {
        const row = document.createElement("tr");
        const photoCell = document.createElement("td");
        const photo = document.createElement("img");
        photo.alt = item.full_name || "Staff photo";
        photo.width = 36;
        photo.height = 36;
        photo.loading = "lazy";
        if (item.profile_photo_url) {
            const loadPhoto = () => {
                Promise.resolve(photoUrl(item.profile_photo_url))
                    .then(url => {
                        if (url) photo.src = url;
                        else photo.alt = "No photo";
                    })
                    .catch(() => {
                        photo.alt = "No photo";
                    });
            };

            if ("IntersectionObserver" in window) {
                const observer = new IntersectionObserver(entries => {
                    if (entries.some(entry => entry.isIntersecting)) {
                        observer.disconnect();
                        loadPhoto();
                    }
                }, { rootMargin: "160px" });
                photoObservers.push(observer);
                observer.observe(photo);
            } else {
                loadPhoto();
            }
        } else {
            photo.alt = "No photo";
        }
        photoCell.appendChild(photo);
        row.appendChild(photoCell);

        addCell(row, item.permanent_employee_id || item.employee_id || item.temp_employee_id);
        addCell(row, item.full_name);
        addCell(row, item.qualification);
        addCell(row, item.registration_number);
        addCell(row, getStaffDepartmentName(item, departments));
        addCell(row, getStaffWardName(item, wards, wardAssignments));

        const status = addCell(row, formatStatus(normalizeStatus(item.employment_status)));
        status.classList.add(`status-${normalizeStatus(item.employment_status)}`);

        const actionCell = document.createElement("td");
        let detailRow = null;
        if (role === "hr_manager") {
            const viewButton = createElement("button", "record-view-button", "View");
            viewButton.type = "button";
            viewButton.setAttribute("aria-expanded", "false");
            actionCell.appendChild(viewButton);

            const profileButton = createElement("button", "record-view-button", "Full Profile");
            profileButton.type = "button";
            profileButton.addEventListener("click", () => {
                window.location.href = "hr-staff-profile.html?staff_id=" + encodeURIComponent(item.id);
            });
            actionCell.appendChild(profileButton);

            detailRow = document.createElement("tr");
            detailRow.className = "inline-view-row";
            detailRow.hidden = true;
            const detailCell = document.createElement("td");
            detailCell.colSpan = 9;
            const detailGrid = createElement("div", "inline-view-grid");
            [
                ["Full Name", item.full_name],
                ["Employee ID", item.permanent_employee_id || item.employee_id || item.temp_employee_id],
                ["Qualification", item.qualification],
                ["Registration Number", item.registration_number],
                ["Department", getStaffDepartmentName(item, departments)],
                ["Ward", getStaffWardName(item, wards, wardAssignments)],
                ["Employment Status", formatStatus(normalizeStatus(item.employment_status))],
                ["Registered On", formatDate(item.created_at)]
            ].forEach(([label, value]) => {
                const detail = createElement("div", "inline-view-item");
                detail.append(createElement("span", "", label), createElement("strong", "", value || "—"));
                detailGrid.appendChild(detail);
            });
            detailCell.appendChild(detailGrid);
            detailRow.appendChild(detailCell);

            viewButton.addEventListener("click", () => {
                const opening = detailRow.hidden;
                detailRow.hidden = !opening;
                viewButton.textContent = opening ? "Hide" : "View";
                viewButton.setAttribute("aria-expanded", String(opening));
            });
        } else {
            actionCell.textContent = "—";
        }

        row.appendChild(actionCell);
        tbody.appendChild(row);
        if (detailRow) tbody.appendChild(detailRow);
    }
}
