async function invoke(supabase, name, body) {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error) {
        let message = error.message || "Employee reservation operation failed.";
        try {
            if (error.context instanceof Response) {
                const result = await error.context.json();
                message = result.error || message;
            }
        } catch {}
        throw new Error(message);
    }
    if (!data?.success) throw new Error(data?.error || "Employee reservation operation failed.");
    return data;
}

export async function reserveEmployeeId({ supabase, payload }) {
    return invoke(supabase, "hr-reserve-employee-id", payload);
}

export async function createStaffAccount({ supabase, payload }) {
    return invoke(supabase, "hr-create-staff", payload);
}

export async function listEmployeeReservations({ supabase, hospitalId }) {
    return invoke(supabase, "hr-list-employee-reservations", { hospital_id: hospitalId });
}

export async function linkReservedEmployeeId({ supabase, reservationId }) {
    return invoke(supabase, "hr-link-reserved-employee-id", { reservation_id: reservationId });
}

export async function deleteReservedEmployeeId({ supabase, reservationId }) {
    return invoke(supabase, "hr-delete-reserved-employee-id", { reservation_id: reservationId });
}
