import { assertRolePolicy } from "../../core/authorization.js";
import { reserveEmployeeId, listEmployeeReservations, linkReservedEmployeeId, createStaffAccount, deleteReservedEmployeeId } from "../../data/employee-reservation-repository.js";

function requireHr(profile) {
    assertRolePolicy("employee-reservations.manage", profile);
}

export async function createEmployeeIdReservation({ supabase, profile, payload }) {
    requireHr(profile);
    return reserveEmployeeId({
        supabase,
        payload: { ...payload, hospital_id: profile.hospital_id }
    });
}

export async function createStaffAccountForHr({ supabase, profile, payload }) {
    requireHr(profile);
    if (!payload || typeof payload !== "object") {
        throw new Error("Employee details are required.");
    }
    const fullName = String(payload.full_name || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const tempEmployeeId = String(payload.temp_employee_id || "").trim().toUpperCase();
    const mobile = String(payload.mobile_number || "").trim();

    if (fullName.length < 2 || fullName.length > 120) throw new Error("Enter a valid employee full name.");
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new Error("Enter a valid login email address.");
    if (!/^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$/.test(tempEmployeeId)) throw new Error("Invalid Temporary Employee ID format.");
    if (!/^[0-9]{10}$/.test(mobile)) throw new Error("Enter a valid 10-digit mobile number.");

    return createStaffAccount({
        supabase,
        payload: {
            full_name: fullName,
            email,
            temp_employee_id: tempEmployeeId,
            mobile_number: mobile
        }
    });
}

export async function getEmployeeIdReservations({ supabase, profile }) {
    requireHr(profile);
    return listEmployeeReservations({ supabase, hospitalId: profile.hospital_id });
}

export async function linkEmployeeIdReservation({ supabase, profile, reservationId }) {
    requireHr(profile);
    if (!reservationId) throw new Error("Reservation ID is required.");
    return linkReservedEmployeeId({ supabase, reservationId });
}

export async function deleteEmployeeIdReservation({ supabase, profile, reservationId }) {
    requireHr(profile);
    if (!reservationId) throw new Error("Reservation ID is required.");
    return deleteReservedEmployeeId({ supabase, reservationId });
}
