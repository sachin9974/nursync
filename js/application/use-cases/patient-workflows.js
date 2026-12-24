import { assertRolePolicy } from "../../core/authorization.js?v=20261223-ward-patient-read-1";
import { fetchPatientDirectory, fetchAdmissionWorkspace, insertPatient, insertAdmission } from "../../data/patient-repository.js";
import { findOwnStaffId, fetchMyAssignedPatients } from "../../data/my-assigned-patients-repository.js?v=20261223-staff-patient-scope-2";
import { getPatientAssignmentWorkspace } from "./patient-assignment-workflows.js";

function requireHospital(profile, policyId) {
  assertRolePolicy(policyId, profile);
}

export async function getPatientDirectory({ supabase, profile }) {
  const isStaffNurse = profile?.role === "staff_nurse";
  requireHospital(profile, isStaffNurse ? "patients.assigned.read" : "patients.read");

  // Staff Nurses must never receive the full hospital patient directory.
  // Their read-only Patients page is restricted to active, non-discharged
  // admissions explicitly assigned to their own linked nursing_staff record.
  if (profile?.role === "ward_incharge") {
    const workspace = await getPatientAssignmentWorkspace({ supabase, profile });
    const patients = new Map();
    for (const admission of workspace.admissions || []) {
      const patient = Array.isArray(admission.patient) ? admission.patient[0] : admission.patient;
      if (patient?.id) patients.set(patient.id, patient);
    }
    return [...patients.values()];
  }

  if (isStaffNurse) {
    const staffId = await findOwnStaffId({
      supabase,
      hospitalId: profile.hospital_id,
      userId: profile.id
    });
    if (!staffId) return [];
    const workspace = await fetchMyAssignedPatients({
      supabase,
      hospitalId: profile.hospital_id,
      staffId
    });
    const patients = new Map();
    for (const admission of workspace.admissions || []) {
      const patient = Array.isArray(admission.patient) ? admission.patient[0] : admission.patient;
      if (patient?.id) patients.set(patient.id, patient);
    }
    return [...patients.values()];
  }

  return fetchPatientDirectory({ supabase, hospitalId: profile.hospital_id });
}

export async function getAdmissionWorkspace({ supabase, profile }) {
  requireHospital(profile, "patients.write");
  return fetchAdmissionWorkspace({ supabase, hospitalId: profile.hospital_id });
}

export async function registerPatient({ supabase, profile, payload }) {
  requireHospital(profile, "patients.write");
  if (payload.hospital_id !== profile.hospital_id) throw new Error("Patient hospital scope mismatch.");
  await insertPatient({ supabase, payload });
}

export async function admitPatient({ supabase, profile, payload }) {
  requireHospital(profile, "patients.write");
  if (payload.hospital_id !== profile.hospital_id) throw new Error("Admission hospital scope mismatch.");
  await insertAdmission({ supabase, payload });
}
