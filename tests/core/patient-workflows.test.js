import test from "node:test";
import assert from "node:assert/strict";
import { getPatientDirectory, getAdmissionWorkspace, registerPatient, admitPatient, deletePatientRecord } from "../../js/application/use-cases/patient-workflows.js";

const profile = (role = "staff_nurse") => ({ id: "u1", role, is_active: true, hospital_id: "h1" });

function assignedPatientsClient() {
  const calls = [];
  const rows = {
    nursing_staff: [{ id: "staff-1", employment_status: "active" }],
    nursing_patient_assignments: [{ admission_id: "adm-1", ward_id: "ward-1", assigned_at: "2026-12-23" }],
    admissions: [{
      id: "adm-1",
      ward_id: "ward-1",
      patient: { id: "patient-1", patient_number: "P-1", full_name: "Assigned Patient", date_of_birth: "2000-01-01", gender: "Female" }
    }],
    wards: [{ id: "ward-1", ward_name: "Ward 1" }]
  };
  const supabase = {
    from(table) {
      const query = {
        table,
        filters: [],
        select() { return this; },
        eq(key, value) { this.filters.push([key, value]); return this; },
        limit() { return this; },
        order() { return this; },
        in(key, value) { this.filters.push([key, value]); return this; },
        is(key, value) { this.filters.push([key, value]); return this; },
        then(resolve, reject) {
          calls.push({ table, filters: this.filters });
          return Promise.resolve({ data: rows[table] || [], error: null }).then(resolve, reject);
        }
      };
      return query;
    }
  };
  return { supabase, calls };
}

test("Super Admin is denied patient directory and admission workspace", async () => {
  let calls = 0;
  const supabase = { from() { calls++; } };
  await assert.rejects(getPatientDirectory({ supabase, profile: profile("super_admin") }));
  await assert.rejects(getAdmissionWorkspace({ supabase, profile: profile("super_admin") }));
  assert.equal(calls, 0);
});

test("Staff Nurse patient directory returns only their active assigned patients", async () => {
  const { supabase, calls } = assignedPatientsClient();
  const patients = await getPatientDirectory({ supabase, profile: profile() });
  assert.deepEqual(patients.map(patient => patient.id), ["patient-1"]);
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === "hospital_id" && value === "h1")));
  assert.equal(calls.some(call => call.table === "patients"), false);
  assert.ok(calls.some(call => call.table === "nursing_patient_assignments"));
});

test("Staff Nurse cannot register or admit patients", async () => {
  let called = false;
  const supabase = { from() { called = true; } };
  await assert.rejects(registerPatient({ supabase, profile: profile(), payload: { hospital_id: "h1" } }));
  await assert.rejects(admitPatient({ supabase, profile: profile(), payload: { hospital_id: "h1" } }));
  assert.equal(called, false);
});

test("Nursing Superintendent cannot register or admit patients", async () => {
  let called = false;
  const supabase = { from() { called = true; } };
  await assert.rejects(registerPatient({ supabase, profile: profile("nursing_superintendent"), payload: { hospital_id: "h1" } }));
  await assert.rejects(admitPatient({ supabase, profile: profile("nursing_superintendent"), payload: { hospital_id: "h1" } }));
  await assert.rejects(getAdmissionWorkspace({ supabase, profile: profile("nursing_superintendent") }));
  assert.equal(called, false);
});

test("patient writes reject cross-hospital payloads", async () => {
  let calls = 0;
  const supabase = { from() { calls++; } };
  await assert.rejects(registerPatient({ supabase, profile: profile("hospital_admin"), payload: { hospital_id: "h2" } }), /scope mismatch/);
  assert.equal(calls, 0);
});

test("Ward Incharge patient directory is limited to active admissions in assigned wards", async () => {
  const calls = [];
  const rows = {
    nursing_incharge_ward_assignments: [{ ward_id: "ward-1", ward: { id: "ward-1", ward_name: "Assigned Ward", is_active: true } }],
    admissions: [
      { id: "adm-1", ward_id: "ward-1", patient: { id: "patient-1", patient_number: "P-1", full_name: "Assigned Ward Patient" } }
    ],
    nursing_staff: [],
    nursing_staff_ward_assignments: [],
    nursing_patient_assignments: []
  };
  const supabase = {
    from(table) {
      const query = { table, filters: [],
        select() { return this; }, eq(key,value) { this.filters.push([key,value]); return this; },
        in(key,value) { this.filters.push([key,value]); return this; }, is(key,value) { this.filters.push([key,value]); return this; },
        lte(key,value) { this.filters.push([key,value]); return this; }, or(value) { this.filters.push(["or",value]); return this; },
        order() { return this; }, limit() { return this; },
        then(resolve,reject) { calls.push({table,filters:this.filters}); return Promise.resolve({data:rows[table]||[],error:null}).then(resolve,reject); }
      };
      return query;
    }
  };
  const patients = await getPatientDirectory({ supabase, profile: profile("ward_incharge") });
  assert.deepEqual(patients.map(patient => patient.id), ["patient-1"]);
  assert.equal(calls.some(call => call.table === "patients"), false);
  const admissionQuery = calls.find(call => call.table === "admissions");
  assert.ok(admissionQuery.filters.some(([key,value]) => key === "hospital_id" && value === "h1"));
  assert.ok(admissionQuery.filters.some(([key,value]) => key === "ward_id" && value?.includes("ward-1")));
});


test("only Hospital Admin can preview and purge the current hospital patient data", async () => {
  const calls = [];
  const supabase = { rpc(name,args) {
    calls.push({name,args});
    if (name === "nms_delete_all_patient_data" && args.p_hospital_name !== "Test Hospital") {
      return Promise.resolve({data:null,error:new Error("Hospital name or deletion confirmation phrase did not match.")});
    }
    return Promise.resolve({data:name==="nms_preview_patient_data_purge"
      ? {hospital_id:"h1",hospital_name:"Test Hospital",patient_count:3,admission_count:2}
      : {hospital_id:"h1",completed:true,patient_count:3,admission_count:2},error:null});
  } };
  const preview = await (await import("../../js/application/use-cases/patient-workflows.js")).getPatientPurgePreview({supabase,profile:profile("hospital_admin")});
  assert.equal(preview.hospital_name,"Test Hospital");
  const result = await (await import("../../js/application/use-cases/patient-workflows.js")).purgeHospitalPatientData({
    supabase,profile:profile("hospital_admin"),hospitalName:"Test Hospital",confirmationPhrase:"DELETE ALL PATIENT DATA"
  });
  assert.equal(result.completed,true);
  assert.deepEqual(calls.map(x=>x.name),["nms_preview_patient_data_purge","nms_delete_all_patient_data"]);
  await assert.rejects((await import("../../js/application/use-cases/patient-workflows.js")).getPatientPurgePreview({supabase,profile:profile("nursing_superintendent")}));
  await assert.rejects((await import("../../js/application/use-cases/patient-workflows.js")).purgeHospitalPatientData({
    supabase,profile:profile("hospital_admin"),hospitalName:"Other Hospital",confirmationPhrase:"DELETE ALL PATIENT DATA"
  }),/Hospital name/);
});


test("Hospital Admin can register and admit patients", async () => {
  const writes = [];
  const supabase = { from(table) {
    return { insert(payload) { writes.push({ table, payload }); return Promise.resolve({ error: null }); } };
  } };
  const admin = profile("hospital_admin");
  await registerPatient({ supabase, profile: admin, payload: { hospital_id: "h1", full_name: "Test Patient" } });
  await admitPatient({ supabase, profile: admin, payload: { hospital_id: "h1", patient_id: "p1", ward_id: "w1" } });
  assert.deepEqual(writes.map(write => write.table), ["patients", "admissions"]);
});


test("only Hospital Admin can delete a patient and deletion is hospital-scoped", async () => {
  const calls = [];
  const supabase = { rpc(name, args) {
    calls.push({ name, args });
    return Promise.resolve({ data: {
      completed: true, hospital_id: "h1", patient_id: args.p_patient_id,
      patient_count: 1, admission_count: 1
    }, error: null });
  } };
  const result = await deletePatientRecord({
    supabase, profile: profile("hospital_admin"),
    patientId: "patient-1", confirmationPatientNumber: "NS-20261224-ABC123"
  });
  assert.equal(result.completed, true);
  assert.deepEqual(calls, [{
    name: "nms_delete_single_patient",
    args: { p_patient_id: "patient-1", p_confirmation_patient_number: "NS-20261224-ABC123" }
  }]);
  await assert.rejects(deletePatientRecord({
    supabase, profile: profile("nursing_superintendent"),
    patientId: "patient-1", confirmationPatientNumber: "NS-20261224-ABC123"
  }));
  assert.equal(calls.length, 1);
});
