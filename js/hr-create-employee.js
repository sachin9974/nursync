import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js?v=20261224-menu-stability-2";
import { createStaffAccountForHr } from "./application/use-cases/employee-reservation-workflows.js";

const $ = id => document.getElementById(id);
const employeeIdForm = $("employee-id-form");
const createButton = $("create-employee-id-button");
const credentialsPanel = $("created-employee-credentials");
const authorizedRoles = ["hr_manager", "hospital_admin"];
let currentProfile = null;
let lastCreatedCredentials = null;

const value = id => $(id)?.value?.trim() || "";

function showMessage(message, type = "info") {
    const box = $("id-creation-message");
    if (!box) return;
    box.textContent = message;
    box.className = `staff-message ${type}`;
    box.hidden = false;
}

function hideCredentials() {
    if (credentialsPanel) credentialsPanel.hidden = true;
    lastCreatedCredentials = null;
}

function showCredentials(data, mobile) {
    lastCreatedCredentials = {
        fullName: data.full_name,
        employeeId: data.temp_employee_id,
        email: data.email,
        password: data.temporary_password,
        mobile
    };
    $("credential-name").textContent = data.full_name;
    $("credential-id").textContent = data.temp_employee_id;
    $("credential-email").textContent = data.email;
    $("credential-password").textContent = data.temporary_password;
    credentialsPanel.hidden = false;
    credentialsPanel.scrollIntoView({ behavior: "smooth", block: "center" });
}

function buildWhatsAppUrl(credentials) {
    const phone = `91${credentials.mobile}`;
    const message = [
        `Hello ${credentials.fullName},`,
        "",
        "Your NurSync Staff Nurse login account has been created.",
        `Employee ID: ${credentials.employeeId}`,
        `Login Email: ${credentials.email}`,
        `Temporary Password: ${credentials.password}`,
        "Login: https://sachin9974.github.io/nursync/login.html",
        "",
        "Please keep these login details private and change your password after your first login."
    ].join("\n");
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

$("send-whatsapp-button")?.addEventListener("click", () => {
    if (!lastCreatedCredentials) {
        showMessage("Create the employee account first.", "error");
        return;
    }
    window.open(buildWhatsAppUrl(lastCreatedCredentials), "_blank", "noopener,noreferrer");
});

$("copy-credentials-button")?.addEventListener("click", async () => {
    if (!lastCreatedCredentials) return;
    const c = lastCreatedCredentials;
    const text = [
        `Employee Name: ${c.fullName}`,
        `Employee ID: ${c.employeeId}`,
        `Login Email: ${c.email}`,
        `Temporary Password: ${c.password}`,
        "Login: https://sachin9974.github.io/nursync/login.html"
    ].join("\n");
    try {
        await navigator.clipboard.writeText(text);
        showMessage("Login details copied. Share them securely with the employee.", "success");
    } catch (error) {
        console.error("Copy credentials failed:", error);
        showMessage("Copy is unavailable in this browser. You can select the credentials above and copy them manually.", "error");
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

employeeIdForm?.addEventListener("submit", async event => {
    event.preventDefault();
    hideCredentials();

    if (!currentProfile || !authorizedRoles.includes(currentProfile.role)) {
        showMessage("Only HR Manager or Hospital Admin can create employee accounts.", "error");
        return;
    }

    const fullName = value("staff-full-name");
    const employeeId = value("temp-employee-id").toUpperCase();
    const email = value("staff-email").toLowerCase();
    const mobile = value("staff-mobile");

    if (fullName.length < 2 || fullName.length > 120) {
        showMessage("Enter a valid employee full name.", "error");
        return;
    }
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

    createButton.disabled = true;
    createButton.textContent = "Creating Account...";
    showMessage("Creating employee login, temporary password and Employee ID...", "info");

    try {
        const data = await createStaffAccountForHr({
            supabase,
            profile: currentProfile,
            payload: {
                full_name: fullName,
                temp_employee_id: employeeId,
                email,
                mobile_number: mobile
            }
        });

        if (!data?.success || !data?.temporary_password) {
            throw new Error(data?.error || "The employee account was not fully created.");
        }

        showMessage(
            `Success! Login account and temporary Employee ID ${employeeId} have been created. Send the credentials to the employee using WhatsApp below.`,
            "success"
        );
        showCredentials(data, mobile);
        employeeIdForm.reset();
    } catch (error) {
        console.error("Employee account creation error:", error);
        showMessage(error.message || "Unable to create employee account. Please try again.", "error");
    } finally {
        createButton.disabled = false;
        createButton.textContent = "Create Employee & Generate Login";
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
        if (!profile.hospital_id) throw new Error("Hospital account is not configured.");

        currentProfile = profile;
        setupStaffSidebar(profile);
        const panel = $("hr-id-creation");
        if (panel) panel.hidden = false;

        const adminName = $("admin-name");
        const adminRole = $("admin-role");
        if (adminName) adminName.textContent = profile.full_name || "Admin";
        if (adminRole) adminRole.textContent = profile.role.replaceAll("_", " ");
    } catch (error) {
        console.error("Create Employee page initialization error:", error);
        showMessage(error.message || "Unable to load Create Employee page.", "error");
    }
}

initializeEmployeeIdPage();
