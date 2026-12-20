
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

const $ = (id) => document.getElementById(id);

let currentSession = null;
let currentProfile = null;
let currentStaff = null;
let cameraStream = null;
let capturedPhoto = null;
let currentLocation = null;
let openAttendance = null;
let attendanceRows = [];
let isManager = false;
let isSuperAdminViewer = false;
let isHRViewer = false;
let canViewHospitalAttendance = false;
let staffDirectory = [];
let attendanceStaffMap = new Map();

const managerRoles = [
    "hospital_admin",
    "nursing_superintendent",
    "deputy_superintendent",
    "nursing_supervisor"
];

function setupAttendanceSidebar(profile) {
    const sidebar = document.querySelector(".sidebar");
    const toggle = document.querySelector(".sidebar-toggle");
    const nav = sidebar?.querySelector(".sidebar-nav");
    if (!sidebar || !toggle || !nav) return;

    if (String(profile?.role || "").trim().toLowerCase() === "nursing_superintendent") {
        const menuItems = [
            ["Dashboard", "dashboard.html"],
            ["Nursing Staff", "nursing_staff.html"],
            ["Patients", "patients.html"],
            ["Departments & Wards", "nursing-department.html"],
            ["Attendance", "attendance.html"],
            ["Duty Roster", "duty_roster.html"],
            ["Leave & Other Work", "dashboard.html#leave-other-work"],
            ["Nursing Handover", "nursing-handover.html"],
            ["User Account Management", "dashboard.html#account-management"],
            ["Reports", "dashboard.html#reports"],
            ["Profile / Settings", "dashboard.html#settings"]
        ];
        nav.replaceChildren();
        menuItems.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.textContent = label;
            link.href = href;
            if (href === "attendance.html") {
                link.classList.add("active");
                link.setAttribute("aria-current", "page");
            }
            nav.appendChild(link);
        });
    }

    if (String(profile?.role || "").trim().toLowerCase() === "super_admin") {
        const menuItems = [
            ["Dashboard", "dashboard.html"],
            ["Hospitals", "dashboard.html#hospitals"],
            ["Hospital Overview", "dashboard.html#hospital-overview"],
            ["Reports", "dashboard.html#reports"],
            ["Settings", "dashboard.html#settings"],
            ["User Account Management", "dashboard.html#account-management"],
            ["Patients", "patients.html"],
            ["Nursing Staff", "nursing_staff.html"],
            ["Attendance", "attendance.html"]
        ];
        nav.replaceChildren();
        menuItems.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.textContent = label;
            link.href = href;
            if (label === "Attendance") link.classList.add("active");
            nav.appendChild(link);
        });
        const subtitle = document.querySelector(".page-header p");
        if (subtitle) subtitle.textContent = "View-only attendance records for your assigned hospital";
    }

    if (String(profile?.role || "").trim().toLowerCase() === "hr_manager") {
        const menuItems = [
            ["Dashboard", "dashboard.html"],
            ["Staff Profile Verification", "dashboard.html#staff-profile-review"],
            ["Nursing Staff", "nursing_staff.html"],
            ["Attendance", "attendance.html"]
        ];
        nav.replaceChildren();
        menuItems.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.textContent = label;
            link.href = href;
            if (label === "Attendance") link.classList.add("active");
            nav.appendChild(link);
        });
    }

    toggle.addEventListener("click", () => {
        const open = sidebar.classList.toggle("mobile-open");
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? "✕ Close Menu" : "☰ Menu";
    });

    nav.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", () => {
            if (window.matchMedia("(max-width: 650px)").matches) {
                sidebar.classList.remove("mobile-open");
                toggle.setAttribute("aria-expanded", "false");
                toggle.textContent = "☰ Menu";
            }
        });
    });
}

function showMessage(message, type = "info") {
    const box = $("attendance-message");
    if (!box) return;

    box.textContent = message;
    box.className = `attendance-message ${type}`;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatDate(value) {
    if (!value) return "--";

    return new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatTime(value) {
    if (!value) return "--";

    return new Date(value).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });
}

function getTodayRange() {
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    return {
        start: start.toISOString(),
        end: end.toISOString()
    };
}

function getDutyLabel(type) {
    const labels = {
        hospital: "Hospital Duty",
        patient_care: "Patient Care",
        field: "Field Duty",
        other_outside: "Other Outside Duty"
    };

    return labels[type] || type || "--";
}

function getApprovalLabel(status) {
    const labels = {
        not_required: "Not Required",
        pending: "Pending",
        approved: "Approved",
        rejected: "Rejected"
    };

    return labels[status] || status || "--";
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    const video = $("camera-video");
    if (video) {
        video.srcObject = null;
        video.hidden = true;
    }
}

async function initializePage() {
    try {
        currentSession = await getSession();

        if (!currentSession) {
            window.location.href = "login.html";
            return;
        }

        currentProfile = await getProfile(currentSession);

        if (!currentProfile || !currentProfile.hospital_id) {
            showMessage("Your account is not linked to a hospital.", "error");
            return;
        }

        isManager = managerRoles.includes(currentProfile.role);
        isSuperAdminViewer = currentProfile.role === "super_admin";
        isHRViewer = currentProfile.role === "hr_manager";
        canViewHospitalAttendance = isManager || isSuperAdminViewer || isHRViewer;
        setupAttendanceSidebar(currentProfile);

        if (canViewHospitalAttendance) {
            document.querySelector(".attendance-form")?.closest(".attendance-card")?.setAttribute("hidden", "");
        }

        if (isHRViewer) {
            $("hr-on-leave-section").hidden = false;
            const historySection = $("attendance-history-body")?.closest(".attendance-card");
            const historyTitle = historySection?.querySelector(".section-heading h2");
            const historyDescription = historySection?.querySelector(".section-heading p");
            if (historyTitle) historyTitle.textContent = "Hospital Attendance History";
            if (historyDescription) historyDescription.textContent = "Hospital-wide attendance records. Read-only access.";
            const summaryLabel = $("pending-count")?.closest(".summary-card")?.querySelector("span");
            if (summaryLabel) summaryLabel.textContent = "Staff On Leave";
        }

        $("current-date").textContent = new Date().toLocaleDateString(
            "en-IN",
            {
                weekday: "long",
                day: "2-digit",
                month: "long",
                year: "numeric"
            }
        );

        if (isManager || isSuperAdminViewer) {
            $("manager-approval-section").hidden = false;
            if (isSuperAdminViewer) {
                const heading = $("manager-approval-section").querySelector(".section-heading h2");
                const description = $("manager-approval-section").querySelector(".section-heading p");
                if (heading) heading.textContent = "Attendance Approval Requests";
                if (description) description.textContent = "Pending requests for your assigned hospital. View-only access; no approval or rejection actions are available."; 
            }
        }

        if (!isHRViewer) await loadLinkedStaff();
        await loadAttendance();

        if (!currentStaff && !canViewHospitalAttendance) {
            showMessage(
                "Your login is not linked to an active Nursing Staff record. Please contact your hospital administrator.",
                "error"
            );
        }

    } catch (error) {
        console.error("Attendance initialization error:", error);
        showMessage(error.message || "Unable to load attendance page.", "error");
    }
}

async function loadLinkedStaff() {
    const { data, error } = await supabase
        .from("nursing_staff")
        .select("id, hospital_id, employee_id, full_name, employment_status")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("user_id", currentSession.user.id)
        .limit(2);

    if (error) throw error;

    const activeStaff = (data || []).filter(
        staff => (staff.employment_status || "active") === "active"
    );

    currentStaff = activeStaff.length === 1 ? activeStaff[0] : null;
}

async function loadAttendanceStaffDirectory() {
    const { data, error } = await supabase
        .from("nursing_staff")
        .select("id, full_name, employee_id, employment_status")
        .eq("hospital_id", currentProfile.hospital_id)
        .order("full_name");

    if (error) throw error;

    staffDirectory = data || [];
    attendanceStaffMap = new Map(
        staffDirectory.map(staff => [staff.id, staff])
    );
}

async function loadAttendance() {
    let query = supabase
        .from("staff_attendance")
        .select("*")
        .eq("hospital_id", currentProfile.hospital_id)
        .order("check_in_at", { ascending: false })
        .limit(500);

    if (!canViewHospitalAttendance) {
        if (!currentStaff) {
            attendanceRows = [];
            renderAttendance();
            return;
        }

        query = query.eq("nursing_staff_id", currentStaff.id);
    }

    const { data, error } = await query;

    if (error) throw error;

    attendanceRows = data || [];

    if (canViewHospitalAttendance) {
        await loadAttendanceStaffDirectory();
    } else if (currentStaff) {
        staffDirectory = [currentStaff];
        attendanceStaffMap = new Map([[currentStaff.id, currentStaff]]);
    }

    openAttendance = currentStaff
        ? attendanceRows.find(row =>
            row.nursing_staff_id === currentStaff.id &&
            !row.check_out_at
        ) || null
        : null;

    renderAttendance();

    if (isManager || isSuperAdminViewer) {
        await loadApprovalRequests();
    }
}

function renderAttendance() {
    const { start, end } = getTodayRange();

    const todayRows = attendanceRows.filter(row =>
        row.check_in_at >= start && row.check_in_at < end
    );

    const presentStaff = new Set(
        todayRows.map(row => row.nursing_staff_id)
    );

    const working = todayRows.filter(row => !row.check_out_at);
    const completed = todayRows.filter(row => row.check_out_at);
    const pending = todayRows.filter(row => row.approval_status === "pending");

    $("present-count").textContent = presentStaff.size;
    $("working-count").textContent = working.length;
    $("pending-count").textContent = isHRViewer
        ? staffDirectory.filter(staff => staff.employment_status === "on_leave").length
        : pending.length;
    $("completed-count").textContent = completed.length;

    const historyBody = $("attendance-history-body");

    if (!attendanceRows.length) {
        historyBody.innerHTML =
            '<tr><td colspan="6">No attendance records found.</td></tr>';
    } else {
        historyBody.innerHTML = attendanceRows.map(row => {
            const staff = attendanceStaffMap.get(row.nursing_staff_id) || currentStaff;
            return `
            <tr>
                <td>${escapeHTML(staff?.full_name || "Unknown Staff")}<br><small>${escapeHTML(staff?.employee_id || "")}</small></td>
                <td>${formatDate(row.check_in_at)}</td>
                <td>${escapeHTML(getDutyLabel(row.duty_type))}</td>
                <td>${formatTime(row.check_in_at)}</td>
                <td>${formatTime(row.check_out_at)}</td>
                <td>
                    <span class="status-badge ${escapeHTML(row.approval_status)}">
                        ${escapeHTML(getApprovalLabel(row.approval_status))}
                    </span>
                </td>
            </tr>
        `;
        }).join("");
    }

    renderOnLeaveStaff();
    updateAttendanceButtons();
}

function renderOnLeaveStaff() {
    if (!isHRViewer) return;

    const body = $("hr-on-leave-body");
    if (!body) return;

    const onLeave = staffDirectory.filter(
        staff => staff.employment_status === "on_leave"
    );

    if (!onLeave.length) {
        body.innerHTML = '<tr><td colspan="3">No staff are currently marked on leave.</td></tr>';
        return;
    }

    body.innerHTML = onLeave.map(staff => `
        <tr>
            <td>${escapeHTML(staff.full_name || "Unknown Staff")}</td>
            <td>${escapeHTML(staff.employee_id || "--")}</td>
            <td><span class="status-badge">On Leave</span></td>
        </tr>
    `).join("");
}

function updateAttendanceButtons() {
    const hasStaff = Boolean(currentStaff);
    const hasPhoto = Boolean(capturedPhoto);
    const hasLocation = Boolean(currentLocation);

    $("check-in-button").disabled =
        !hasStaff || Boolean(openAttendance) || !hasPhoto || !hasLocation;

    $("check-out-button").disabled =
        !hasStaff || !openAttendance || !hasPhoto || !hasLocation;
}

async function startCamera() {
    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
                "Camera access is unavailable. Open this page using HTTPS in a supported browser."
            );
        }

        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                facingMode: "user",
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        });

        const video = $("camera-video");
        video.srcObject = cameraStream;
        video.hidden = false;

        $("photo-preview").hidden = true;
        $("camera-placeholder").hidden = true;

        await video.play();

        $("capture-photo-button").disabled = false;
        $("retake-photo-button").disabled = true;

        showMessage("Camera started. Capture your live attendance photo.", "success");

    } catch (error) {
        console.error("Camera error:", error);
        showMessage(error.message || "Unable to start camera.", "error");
    }
}

function capturePhoto() {
    const video = $("camera-video");
    const canvas = $("camera-canvas");

    if (!cameraStream || !video.videoWidth || !video.videoHeight) {
        showMessage("Please start the camera first.", "error");
        return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(blob => {
        if (!blob) {
            showMessage("Unable to capture photo. Please try again.", "error");
            return;
        }

        capturedPhoto = blob;

        const preview = $("photo-preview");
        preview.src = URL.createObjectURL(blob);
        preview.hidden = false;

        video.hidden = true;
        $("camera-placeholder").hidden = true;

        $("capture-photo-button").disabled = true;
        $("retake-photo-button").disabled = false;

        updateAttendanceButtons();
        showMessage("Live photo captured successfully.", "success");

        stopCamera();
    }, "image/jpeg", 0.85);
}

function retakePhoto() {
    capturedPhoto = null;

    $("photo-preview").hidden = true;
    $("photo-preview").removeAttribute("src");
    $("retake-photo-button").disabled = true;

    updateAttendanceButtons();
    startCamera();
}

function getCurrentLocation() {
    if (!navigator.geolocation) {
        showMessage("GPS location is not supported by this browser.", "error");
        return;
    }

    $("location-status").textContent = "Getting current location...";

    navigator.geolocation.getCurrentPosition(
        position => {
            currentLocation = {
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy
            };

            $("latitude-value").textContent =
                currentLocation.latitude.toFixed(6);

            $("longitude-value").textContent =
                currentLocation.longitude.toFixed(6);

            $("accuracy-value").textContent =
                `${Math.round(currentLocation.accuracy)} metres`;

            $("location-status").textContent = "Location captured successfully";

            updateAttendanceButtons();

            showMessage("GPS location captured. Check the accuracy before submitting.", "success");
        },
        error => {
            currentLocation = null;
            updateAttendanceButtons();

            const messages = {
                1: "Location permission denied. Please allow location access.",
                2: "Your current location could not be determined.",
                3: "Location request timed out. Please try again."
            };

            $("location-status").textContent = "Location not captured";
            showMessage(messages[error.code] || "Unable to get GPS location.", "error");
        },
        {
            enableHighAccuracy: true,
            timeout: 20000,
            maximumAge: 0
        }
    );
}

async function uploadAttendancePhoto() {
    if (!capturedPhoto || !currentStaff) {
        throw new Error("Capture a live photo before submitting attendance.");
    }

    const hospitalId = currentProfile.hospital_id;
    const staffId = currentStaff.id;
    const fileName = `${Date.now()}-${crypto.randomUUID()}.jpg`;

    const filePath = `${hospitalId}/${staffId}/${fileName}`;

    const { error } = await supabase.storage
        .from("attendance-photos")
        .upload(filePath, capturedPhoto, {
            contentType: "image/jpeg",
            cacheControl: "3600",
            upsert: false
        });

    if (error) throw error;

    return filePath;
}

function resetCapture() {
    capturedPhoto = null;
    currentLocation = null;

    $("photo-preview").hidden = true;
    $("photo-preview").removeAttribute("src");

    $("latitude-value").textContent = "--";
    $("longitude-value").textContent = "--";
    $("accuracy-value").textContent = "--";
    $("location-status").textContent = "Location not captured";

    $("capture-photo-button").disabled = true;
    $("retake-photo-button").disabled = true;

    $("camera-placeholder").hidden = false;

    updateAttendanceButtons();
}

function validateAttendanceCapture() {
    if (!currentStaff) {
        throw new Error("Your account is not linked to an active staff record.");
    }

    if (!capturedPhoto) {
        throw new Error("Please capture your live photo.");
    }

    if (!currentLocation) {
        throw new Error("Please capture your current GPS location.");
    }

    if (
        !Number.isFinite(currentLocation.accuracy) ||
        currentLocation.accuracy <= 0 ||
        currentLocation.accuracy > 10000
    ) {
        throw new Error("GPS accuracy is not acceptable. Please try again.");
    }
}

async function checkIn() {
    try {
        validateAttendanceCapture();

        const dutyType = $("duty-type").value;
        const dutyReason = $("duty-reason").value.trim();
        const destination = $("destination").value.trim();
        const description = $("duty-description").value.trim();

        if (dutyType === "other_outside" && (!dutyReason || !destination)) {
            throw new Error("Duty reason and destination are required for Other Outside Duty.");
        }

        $("check-in-button").disabled = true;
        showMessage("Uploading photo and recording check-in...", "info");

        const photoPath = await uploadAttendancePhoto();

        const { error } = await supabase.rpc("nms_attendance_check_in", {
            p_duty_type: dutyType,
            p_latitude: currentLocation.latitude,
            p_longitude: currentLocation.longitude,
            p_accuracy_meters: currentLocation.accuracy,
            p_photo_path: photoPath,
            p_duty_reason: dutyReason || null,
            p_destination: destination || null,
            p_duty_description: description || null
        });

        if (error) throw error;

        resetCapture();

        showMessage(
            dutyType === "other_outside"
                ? "Check-in recorded. This outside-duty entry requires manager approval."
                : "Check-in recorded successfully.",
            "success"
        );

        await loadAttendance();

    } catch (error) {
        console.error("Check-in error:", error);
        showMessage(error.message || "Unable to record check-in.", "error");
        updateAttendanceButtons();
    }
}

async function checkOut() {
    try {
        validateAttendanceCapture();

        if (!openAttendance) {
            throw new Error("No open attendance record was found.");
        }

        $("check-out-button").disabled = true;
        showMessage("Uploading photo and recording check-out...", "info");

        const photoPath = await uploadAttendancePhoto();

        const { error } = await supabase.rpc("nms_attendance_check_out", {
            p_latitude: currentLocation.latitude,
            p_longitude: currentLocation.longitude,
            p_accuracy_meters: currentLocation.accuracy,
            p_photo_path: photoPath
        });

        if (error) throw error;

        resetCapture();

        showMessage("Check-out recorded successfully.", "success");

        await loadAttendance();

    } catch (error) {
        console.error("Check-out error:", error);
        showMessage(error.message || "Unable to record check-out.", "error");
        updateAttendanceButtons();
    }
}

async function loadApprovalRequests() {
    const body = $("approval-table-body");

    if (!isManager && !isSuperAdminViewer) return;

    const { data, error } = await supabase
        .from("staff_attendance")
        .select("*")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("approval_status", "pending")
        .not("check_out_at", "is", null)
        .order("check_in_at", { ascending: false });

    if (error) {
        console.error("Approval requests error:", error);
        body.innerHTML =
            '<tr><td colspan="6">Unable to load approval requests.</td></tr>';
        return;
    }

    const requests = data || [];

    if (!requests.length) {
        body.innerHTML =
            '<tr><td colspan="6">No completed attendance requests pending approval.</td></tr>';
        return;
    }

    const staffIds = [...new Set(requests.map(row => row.nursing_staff_id))];

    const { data: staffData, error: staffError } = await supabase
        .from("nursing_staff")
        .select("id, full_name, employee_id")
        .eq("hospital_id", currentProfile.hospital_id)
        .in("id", staffIds);

    if (staffError) throw staffError;

    const staffMap = new Map(
        (staffData || []).map(staff => [staff.id, staff])
    );

    body.innerHTML = requests.map(row => {
        const staff = staffMap.get(row.nursing_staff_id);

        return `
            <tr>
                <td>
                    ${escapeHTML(staff?.full_name || "Unknown Staff")}
                    <br>
                    <small>${escapeHTML(staff?.employee_id || "")}</small>
                </td>
                <td>${escapeHTML(getDutyLabel(row.duty_type))}</td>
                <td>${escapeHTML(row.destination || "--")}</td>
                <td>${formatTime(row.check_in_at)}</td>
                <td>${formatTime(row.check_out_at)}</td>
                <td>
                    ${isManager ? `
                    <button type="button"
                        class="approval-button approve-button"
                        data-id="${escapeHTML(row.id)}"
                        data-decision="approved">
                        Approve
                    </button>
                    <button type="button"
                        class="approval-button reject-button"
                        data-id="${escapeHTML(row.id)}"
                        data-decision="rejected">
                        Reject
                    </button>` : "View only"}
                </td>
            </tr>
        `;
    }).join("");
}

async function reviewAttendance(attendanceId, decision) {
    try {
        let remarks = "";

        if (decision === "rejected") {
            remarks = window.prompt("Enter reason for rejection:");

            if (remarks === null) return;

            remarks = remarks.trim();

            if (!remarks) {
                showMessage("Please enter a rejection reason.", "error");
                return;
            }
        } else {
            remarks = window.prompt("Optional approval remarks:") || "";
        }

        const { error } = await supabase.rpc("nms_attendance_review", {
            p_attendance_id: attendanceId,
            p_decision: decision,
            p_remarks: remarks.trim() || null
        });

        if (error) throw error;

        showMessage(
            decision === "approved"
                ? "Attendance request approved."
                : "Attendance request rejected.",
            "success"
        );

        await loadAttendance();

    } catch (error) {
        console.error("Attendance review error:", error);
        showMessage(error.message || "Unable to review attendance.", "error");
    }
}

function setupEvents() {
    $("start-camera-button").addEventListener("click", startCamera);
    $("capture-photo-button").addEventListener("click", capturePhoto);
    $("retake-photo-button").addEventListener("click", retakePhoto);
    $("get-location-button").addEventListener("click", getCurrentLocation);

    $("check-in-button").addEventListener("click", checkIn);
    $("check-out-button").addEventListener("click", checkOut);

    $("duty-type").addEventListener("change", event => {
        $("outside-duty-fields").hidden =
            event.target.value !== "other_outside";
    });

    $("approval-table-body").addEventListener("click", event => {
        const button = event.target.closest("button[data-id]");

        if (!button) return;

        reviewAttendance(
            button.dataset.id,
            button.dataset.decision
        );
    });

    $("logout-button").addEventListener("click", async () => {
        stopCamera();
        await logout();
        window.location.href = "login.html";
    });

    window.addEventListener("beforeunload", stopCamera);
}

setupEvents();
initializePage();
