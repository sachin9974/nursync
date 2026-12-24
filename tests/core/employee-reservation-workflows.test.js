import test from "node:test";
import assert from "node:assert/strict";
import {
    createEmployeeIdReservation,
    createStaffAccountForHr,
    deleteEmployeeIdReservation,
    getEmployeeIdReservations,
    linkEmployeeIdReservation
} from "../../js/application/use-cases/employee-reservation-workflows.js";

const profile = (role = "hr_manager") => ({ id: "u1", role, is_active: true, hospital_id: "h1" });

test("Super Admin cannot create, list, link, delete reservations or create staff accounts", async () => {
    let calls = 0;
    const supabase = { functions: { invoke() { calls++; } } };
    await assert.rejects(createEmployeeIdReservation({ supabase, profile: profile("super_admin"), payload: {} }));
    await assert.rejects(createStaffAccountForHr({ supabase, profile: profile("super_admin"), payload: {} }));
    await assert.rejects(getEmployeeIdReservations({ supabase, profile: profile("super_admin") }));
    await assert.rejects(linkEmployeeIdReservation({ supabase, profile: profile("super_admin"), reservationId: "r1" }));
    await assert.rejects(deleteEmployeeIdReservation({ supabase, profile: profile("super_admin"), reservationId: "r1" }));
    assert.equal(calls, 0);
});

test("reservation creation binds the authenticated hospital", async () => {
    let body;
    const supabase = { functions: { async invoke(name, args) { body = args.body; return { data: { success: true }, error: null }; } } };
    await createEmployeeIdReservation({ supabase, profile: profile(), payload: { temp_employee_id: "TEMP-NUR-AMD-26-0001" } });
    assert.equal(body.hospital_id, "h1");
});

test("staff account creation validates input and delegates to the trusted Edge Function", async () => {
    let invocation;
    const supabase = { functions: { async invoke(name, args) {
        invocation = { name, body: args.body };
        return { data: { success: true, temporary_password: "generated-on-server" }, error: null };
    } } };
    const result = await createStaffAccountForHr({
        supabase, profile: profile(),
        payload: { full_name: "Test Nurse", email: "nurse@example.com", temp_employee_id: "TEMP-NUR-AMD-26-0001", mobile_number: "9876543210" }
    });
    assert.equal(invocation.name, "hr-create-staff");
    assert.deepEqual(invocation.body, {
        full_name: "Test Nurse", email: "nurse@example.com",
        temp_employee_id: "TEMP-NUR-AMD-26-0001", mobile_number: "9876543210"
    });
    assert.equal(result.temporary_password, "generated-on-server");
});

test("staff account creation rejects invalid details before calling the backend", async () => {
    let calls = 0;
    const supabase = { functions: { invoke() { calls++; } } };
    await assert.rejects(createStaffAccountForHr({
        supabase, profile: profile(),
        payload: { full_name: "N", email: "bad", temp_employee_id: "bad", mobile_number: "123" }
    }));
    assert.equal(calls, 0);
});

test("linking an existing staff record delegates to the trusted atomic Edge Function", async () => {
    let invocation;
    const supabase = { functions: { async invoke(name, args) {
        invocation = { name, body: args.body };
        return { data: { success: true, temp_employee_id: "TEMP-NUR-AMD-26-0001" }, error: null };
    } } };
    const result = await linkEmployeeIdReservation({ supabase, profile: profile(), reservationId: "reservation-1" });
    assert.deepEqual(invocation, { name: "hr-link-reserved-employee-id", body: { reservation_id: "reservation-1" } });
    assert.equal(result.temp_employee_id, "TEMP-NUR-AMD-26-0001");
});

test("deleting a reservation delegates only its reservation ID to the protected Edge Function", async () => {
    let invocation;
    const supabase = { functions: { async invoke(name, args) {
        invocation = { name, body: args.body };
        return { data: { success: true, deleted: true }, error: null };
    } } };
    const result = await deleteEmployeeIdReservation({ supabase, profile: profile(), reservationId: "reservation-2" });
    assert.deepEqual(invocation, { name: "hr-delete-reserved-employee-id", body: { reservation_id: "reservation-2" } });
    assert.equal(result.deleted, true);
});

test("delete reservation rejects missing IDs before calling the backend", async () => {
    let calls = 0;
    const supabase = { functions: { invoke() { calls++; } } };
    await assert.rejects(deleteEmployeeIdReservation({ supabase, profile: profile(), reservationId: "" }));
    assert.equal(calls, 0);
});
