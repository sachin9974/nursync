import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js?v=20261224-menu-stability-2";
import {
    fetchDepartments,
    fetchWards,
    fetchNursingStaffRecords,
    getStaffPhotoUrl,
    getStaffDepartmentName,
    getStaffWardName
} from "./data/nursing-staff-data.js?v=20261220-shared-3";

const $ = id => document.getElementById(id);

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];
let allWardAssignments = [];
const photoUrlCache = new Map();
const photoUrlPending = new Map();
let photoObserver = null;

async function getCachedStaffPhotoUrl(path) {
    if (!path) return null;
    const cached = photoUrlCache.get(path);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    if (cached) photoUrlCache.delete(path);
    if (photoUrlPending.has(path)) return photoUrlPending.get(path);

    const request = getStaffPhotoUrl(supabase, path)
        .then(url => {
            if (url) photoUrlCache.set(path, {
                url,
                expiresAt: Date.now() + 55 * 60 * 1000
            });
            return url;
        })
        .finally(() => photoUrlPending.delete(path));

    photoUrlPending.set(path, request);
    return request;
}

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function normalizeStatus(status) {
    const aliases = {
        "on leave": "on_leave",
        "left hospital": "left"
    };
    const normalized = (status || "active").toLowerCase().trim();
    return aliases[normalized] || normalized;
}

function formatStatus(status) {
    return ({
        active: "Active",
        inactive: "Inactive",
        on_leave: "On Leave",
        left: "Left Hospital",
        retired: "Retired"
    })[status] || status || "Active";
}

function getNursingDesignation(staff) {
    const gender = String(staff.gender || "").trim().toLowerCase();
    if (gender === "male") return "Staff Brother";
    if (gender === "female") return "Staff Sister";
    return staff.designation || "—";
}

function formatJoiningDate(date) {
    if (!date) return "—";
    const parsed = new Date(date + "T00:00:00");
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

async function openNursingStaffProfile(staff) {
    const modal = $("nursing-profile-modal");
    const content = $("nursing-profile-modal-content");
    if (!modal || !content) return;

    content.replaceChildren();
    const heading = createElement("h2", "nursing-profile-modal-title", staff.full_name || "Nursing Staff Profile");
    heading.id = "nursing-profile-modal-title";
    content.appendChild(heading);

    const photoUrl = await getCachedStaffPhotoUrl(staff.profile_photo_url);
    if (photoUrl) {
        const photo = createElement("img", "nursing-profile-modal-photo");
        photo.src = photoUrl;
        photo.alt = staff.full_name ? `${staff.full_name} profile photo` : "Staff profile photo";
        content.appendChild(photo);
    }

    const sections = [
        ["Professional Details", [
            ["Employee ID", staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id],
            ["Designation", getNursingDesignation(staff)],
            ["Department", getStaffDepartmentName(staff, allDepartments)],
            ["Ward", getStaffWardName(staff, allWards, allWardAssignments)],
            ["Qualification", staff.qualification],
            ["Registration Number", staff.registration_number],
            ["Registration Authority", staff.registration_authority],
            ["Registration Expiry Date", formatJoiningDate(staff.registration_expiry_date)],
            ["Joining Date", formatJoiningDate(staff.joining_date)],
            ["Employment Type", staff.employment_type],
            ["Employment Status", formatStatus(normalizeStatus(staff.employment_status))],
            ["Experience (Years)", staff.experience_years]
        ]],
        ["Personal Details", [
            ["Gender", staff.gender],
            ["Date of Birth", formatJoiningDate(staff.date_of_birth)],
            ["Mobile Number", staff.mobile_number],
            ["Email", staff.email],
            ["Address", staff.address],
            ["Blood Group", staff.blood_group],
            ["Previously Employed", staff.previously_employed === true ? "Yes" : staff.previously_employed === false ? "No" : "—"]
        ]],
        ["Emergency Contact", [
            ["Contact Name", staff.emergency_contact_name],
            ["Contact Number", staff.emergency_contact_number],
            ["Relationship", staff.emergency_contact_relationship]
        ]]
    ];

    sections.forEach(([sectionTitle, fields]) => {
        const section = createElement("section", "nursing-profile-detail-section");
        section.appendChild(createElement("h3", "", sectionTitle));
        const grid = createElement("div", "nursing-profile-detail-grid");
        fields.forEach(([label, raw]) => {
            const item = createElement("div", "nursing-profile-detail-item");
            item.append(
                createElement("span", "", label),
                createElement("strong", "", raw === null || raw === undefined || raw === "" ? "—" : String(raw))
            );
            grid.appendChild(item);
        });
        section.appendChild(grid);
        content.appendChild(section);
    });

    modal.hidden = false;
    document.body.classList.add("nursing-profile-modal-open");
}

function renderProfiles() {
    const directory = $("nursing-profile-directory");
    const tableWrapper = $("nursing-profile-table-wrapper");
    if (!directory) return;

    directory.hidden = false;
    if (tableWrapper) tableWrapper.hidden = true;
    if (photoObserver) photoObserver.disconnect();
    directory.replaceChildren();

    const search = $("staff-search")?.value?.trim().toLowerCase() || "";
    const filter = $("staff-filter")?.value || "";
    const filtered = allStaff.filter(staff => {
        const searchable = [
            staff.full_name,
            staff.employee_id,
            staff.temp_employee_id,
            staff.permanent_employee_id,
            staff.registration_number
        ];
        const matchesSearch = searchable.some(item => String(item || "").toLowerCase().includes(search));
        const matchesStatus = !filter || normalizeStatus(staff.employment_status) === filter;
        return matchesSearch && matchesStatus;
    });

    $("total-staff").textContent = allStaff.length;
    $("active-staff").textContent = allStaff.filter(
        staff => normalizeStatus(staff.employment_status) === "active"
    ).length;
    $("inactive-staff").textContent = allStaff.filter(
        staff => normalizeStatus(staff.employment_status) === "inactive"
    ).length;

    if (!filtered.length) {
        directory.appendChild(createElement("p", "nursing-profile-empty", "No nursing staff profiles found."));
        return;
    }

    filtered.forEach(staff => {
        const card = createElement("button", "nursing-id-card");
        card.type = "button";
        card.setAttribute("aria-label", `Open complete profile for ${staff.full_name || "nursing staff"}`);

        const photo = createElement("img", "nursing-id-card-photo");
        photo.alt = staff.full_name ? `${staff.full_name} profile photo` : "Staff profile photo";
        photo.loading = "lazy";
        photo.dataset.photoPath = staff.profile_photo_url || "";
        if (!staff.profile_photo_url) photo.classList.add("is-empty");

        const identity = createElement("div", "nursing-id-card-identity");
        identity.append(
            createElement("strong", "nursing-id-card-name", staff.full_name || "Name not available"),
            createElement("span", "nursing-id-card-designation", getNursingDesignation(staff)),
            createElement("span", "nursing-id-card-employee-id", staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id || "ID not assigned")
        );

        const details = createElement("div", "nursing-id-card-details");
        [
            ["Qualification", staff.qualification],
            ["Registration Number", staff.registration_number],
            ["Joining Date", formatJoiningDate(staff.joining_date)],
            ["Employment Status", formatStatus(normalizeStatus(staff.employment_status))]
        ].forEach(([label, detail]) => {
            const item = createElement("div", "nursing-id-card-field");
            item.append(
                createElement("span", "", label),
                createElement("strong", "", detail || "—")
            );
            details.appendChild(item);
        });

        card.append(photo, identity, details);
        card.addEventListener("click", () => openNursingStaffProfile(staff));
        directory.appendChild(card);

        if (staff.profile_photo_url) {
            const loadPhoto = () => {
                getCachedStaffPhotoUrl(staff.profile_photo_url).then(url => {
                    if (url && photo.isConnected) photo.src = url;
                    else if (!url && photo.isConnected) photo.classList.add("is-empty");
                }).catch(error => {
                    if (photo.isConnected) photo.classList.add("is-empty");
                    console.warn("Staff photo could not be loaded:", error);
                });
            };

            if ("IntersectionObserver" in window) {
                if (!photoObserver) {
                    photoObserver = new IntersectionObserver(entries => {
                        entries.forEach(entry => {
                            if (!entry.isIntersecting) return;
                            const image = entry.target;
                            photoObserver.unobserve(image);
                            const path = image.dataset.photoPath;
                            if (path) {
                                getCachedStaffPhotoUrl(path).then(url => {
                                    if (url && image.isConnected) image.src = url;
                                    else if (!url && image.isConnected) image.classList.add("is-empty");
                                }).catch(error => {
                                    if (image.isConnected) image.classList.add("is-empty");
                                    console.warn("Staff photo could not be loaded:", error);
                                });
                            }
                        });
                    }, { rootMargin: "160px" });
                }
                photoObserver.observe(photo);
            } else {
                loadPhoto();
            }
        }
    });
}

document.addEventListener("click", event => {
    if (!event.target.closest("[data-close-profile]")) return;
    const modal = $("nursing-profile-modal");
    if (modal) modal.hidden = true;
    document.body.classList.remove("nursing-profile-modal-open");
});

document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const modal = $("nursing-profile-modal");
    if (modal && !modal.hidden) {
        modal.hidden = true;
        document.body.classList.remove("nursing-profile-modal-open");
    }
});

$("staff-search")?.addEventListener("input", renderProfiles);
$("staff-filter")?.addEventListener("change", renderProfiles);


// SIGN OUT
$("logout-button")?.addEventListener("click", async () => {
    const button = $("logout-button");
    if (button) button.disabled = true;

    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error("Nursing Profile sign out error:", error);
        if (button) button.disabled = false;
        alert("Sign out failed. Please try again.");
    }
});

async function initializeNursingProfilePage() {
    try {
        const session = await getSession();
        if (!session) {
            window.location.replace("login.html");
            return;
        }

        const profile = await getProfile(session);
        if (!profile || profile.is_active === false) {
            window.location.replace("login.html");
            return;
        }

        if (profile.role !== "hr_manager") {
            window.location.replace("dashboard.html");
            return;
        }

        if (!profile.hospital_id) {
            throw new Error("Hospital account is not configured.");
        }

        currentProfile = profile;
        setupStaffSidebar(profile);

        $("admin-name").textContent = profile.full_name || "HR Manager";
        $("admin-role").textContent = profile.role.replaceAll("_", " ");

        // The shared sidebar hides this panel for the HR workspace page.
        // Nursing Profile is a dedicated page, so keep its records panel visible.
        const recordsPanel = $("nursing-staff-records-panel");
        if (recordsPanel) recordsPanel.hidden = false;

        const [departments, wards, records] = await Promise.all([
            fetchDepartments(supabase, currentProfile.hospital_id),
            fetchWards(supabase, currentProfile.hospital_id),
            fetchNursingStaffRecords(supabase, currentProfile.hospital_id)
        ]);
        allDepartments = departments;
        allWards = wards;
        allWardAssignments = records.wardAssignments;
        allStaff = records.staff;
        renderProfiles();
    } catch (error) {
        console.error("Nursing Profile initialization error:", error);
        const directory = $("nursing-profile-directory");
        if (directory) {
            directory.hidden = false;
            directory.replaceChildren(
                createElement("p", "nursing-profile-empty", error.message || "Unable to load nursing profiles.")
            );
        }
    }
}

initializeNursingProfilePage();
