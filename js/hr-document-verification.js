import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js";
import { fetchNursingStaffRecords } from "./data/nursing-staff-data.js";

const $ = id => document.getElementById(id);
const allowedRoles = ["hospital_admin", "hr_manager"];

function createElement(tag, className = "", text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function showError(message) {
    const list = $("pending-documents-list");
    if (!list) return;
    list.replaceChildren(createElement("div", "document-empty-state", message));
    const count = $("pending-document-count");
    if (count) count.textContent = "Unable to load";
}

function renderDocumentStaffRow(staff, documents) {
    const card = createElement("article", "document-card document-staff-row");
    const info = createElement("div", "document-staff-info");
    const name = createElement("h3", "", staff.full_name || "Unnamed Staff");
    const employeeId = staff.permanent_employee_id ||
        staff.employee_id ||
        staff.temp_employee_id ||
        "Employee ID not assigned";
    const summary = createElement("p", "", `Employee ID: ${employeeId}`);
    const pending = documents.filter(doc => doc.verification_status === "pending").length;
    const count = createElement(
        "p",
        "document-staff-count",
        `${documents.length} document(s) • ${pending} pending verification`
    );
    info.append(name, summary, count);

    const open = createElement("button", "record-view-button document-staff-open", "View Documents");
    open.type = "button";
    open.addEventListener("click", () => {
        const url = new URL("hr-staff-documents.html", window.location.href);
        url.searchParams.set("staff_id", staff.id);
        window.location.href = url.toString();
    });

    card.append(info, open);
    return card;
}

async function loadDocuments(hospitalId, staffRecords) {
    const list = $("pending-documents-list");
    if (!list) return;
    list.replaceChildren(createElement("p", "", "Loading staff documents..."));

    const { data, error } = await supabase
        .from("staff_documents")
        .select("id,staff_id,document_type,file_name,file_path,verification_status,uploaded_at,reviewed_by,reviewed_at,review_remarks")
        .eq("hospital_id", hospitalId)
        .order("uploaded_at", { ascending: false })
        .limit(500);

    if (error) throw error;
    const documents = data || [];
    const pending = documents.filter(doc => doc.verification_status === "pending").length;
    $("pending-document-count").textContent = `${pending} Pending`;
    list.replaceChildren();

    if (!documents.length) {
        list.appendChild(createElement("div", "document-empty-state", "No documents submitted yet."));
        return;
    }

    const staffById = new Map(staffRecords.map(staff => [staff.id, staff]));
    const grouped = new Map();
    documents.forEach(document => {
        if (!grouped.has(document.staff_id)) grouped.set(document.staff_id, []);
        grouped.get(document.staff_id).push(document);
    });

    const staffRows = [...grouped.entries()]
        .map(([staffId, docs]) => ({ staff: staffById.get(staffId), docs }))
        .filter(item => item.staff);

    staffRows.forEach(({ staff, docs }) => {
        list.appendChild(renderDocumentStaffRow(staff, docs));
    });

    if (!staffRows.length) {
        list.appendChild(createElement(
            "div",
            "document-empty-state",
            "No matching staff records found for uploaded documents."
        ));
    }
}

async function initialize() {
    try {
        const session = await getSession();
        if (!session) {
            window.location.replace("login.html");
            return;
        }

        const profile = await getProfile();
        if (!profile || profile.is_active === false) {
            await logout();
            window.location.replace("login.html");
            return;
        }

        if (!allowedRoles.includes(profile.role)) {
            window.location.replace("dashboard.html");
            return;
        }

        if (!profile.hospital_id) {
            throw new Error("Hospital account is not configured.");
        }

        setupStaffSidebar(profile);
        const panel = $("document-verification");
        if (panel) {
            panel.hidden = false;
            panel.style.display = "";
        }

        $("admin-name").textContent = profile.full_name || "Admin";
        $("admin-role").textContent = profile.role.replaceAll("_", " ");

        const records = await fetchNursingStaffRecords(supabase, profile.hospital_id);
        await loadDocuments(profile.hospital_id, records.staff);
    } catch (error) {
        console.error("Document verification initialization error:", error);
        showError(error.message || "Unable to load document verification.");
    }
}

$("logout-button")?.addEventListener("click", async () => {
    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
    }
});

initialize();
