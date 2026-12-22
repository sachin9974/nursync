import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js?v=hybrid-menu-20261221-3";

const $ = id => document.getElementById(id);
const employeeIdForm = $("employee-id-form");
const createIdButton = $("create-employee-id-button");

const authorizedRoles = ["hr_manager", "hospital_admin"];
let currentProfile = null;

const value = id => $(id)?.value?.trim() || "";

function showMessage(message, type = "info") {
    const box = $("id-creation-message");
    if (!box) return;

    box.textContent = message;
    box.className = `staff-message ${type}`;
}

$("logout-button")?.addEventListener("click", async () => {
    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
        showMessage("Unable to sign out. Please try again.", "error");
    }
});

employeeIdForm?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentProfile || !authorizedRoles.includes(currentProfile.role)) {
        showMessage("Only HR Manager or Hospital Admin can create employee ID reservations.", "error");
        return;
    }

    const employeeId = value("temp-employee-id").toUpperCase();
    const email = value("staff-email").toLowerCase();
    const mobile = value("staff-mobile");

    if (!/^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$/.test(employeeId)) {
        showMessage("Invalid ID format. Example: TEMP-NUR-AMD-26-0001", "error");
        return;
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
        showMessage("Enter a valid 10-digit mobile number.", "error");
        return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showMessage("Enter a valid email address.", "error");
        return;
    }

    createIdButton.disabled = true;
    createIdButton.textContent = "Please Wait...";
    showMessage("Creating temporary Employee ID reservation...", "info");

    try {
        const { data, error } = await supabase.functions.invoke(
            "hr-reserve-employee-id",
            {
                body: {
                    temp_employee_id: employeeId,
                    email,
                    mobile_number: mobile
                }
            }
        );

        if (error) {
            let errorMessage = error.message || "Reservation failed.";

            try {
                if (error.context instanceof Response) {
                    const responseData = await error.context.json();
                    errorMessage = responseData.error || errorMessage;
                }
            } catch {
                // Keep the original function error.
            }

            throw new Error(errorMessage);
        }

        if (!data?.success) {
            throw new Error(data?.error || "Unable to reserve Employee ID.");
        }

        showMessage(
            `Success! Temporary Employee ID ${employeeId} has been reserved. Staff account and profile have not been created yet. Email invitation is not active yet.`,
            "success"
        );

        employeeIdForm.reset();
    } catch (error) {
        console.error("Employee ID reservation error:", error);
        showMessage(
            error.message || "Unable to reserve Employee ID. Please try again.",
            "error"
        );
    } finally {
        createIdButton.disabled = false;
        createIdButton.textContent = "Create Employee ID";
    }
});

async function initializeEmployeeIdPage() {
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

        if (!profile.hospital_id) {
            throw new Error("Hospital account is not configured.");
        }

        currentProfile = profile;

        setupStaffSidebar(profile);
        // The shared HR sidebar hides workspace panels by default.
        // This standalone page must keep its own ID creation panel visible.
        const idPanel = $("hr-id-creation");
        if (idPanel) idPanel.hidden = false;

        const adminName = $("admin-name");
        const adminRole = $("admin-role");

        if (adminName) adminName.textContent = profile.full_name || "Admin";
        if (adminRole) adminRole.textContent = profile.role.replaceAll("_", " ");

    } catch (error) {
        console.error("Employee ID page initialization error:", error);
        showMessage(
            error.message || "Unable to load Employee ID creation page.",
            "error"
        );
    }
}

initializeEmployeeIdPage();
