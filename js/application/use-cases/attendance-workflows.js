import { assertRolePolicy } from "../../core/authorization.js";
import { findLinkedStaff, listAttendanceStaff, listAttendanceRows, listPendingAttendanceReviews, submitAttendanceCheckIn, submitAttendanceCheckOut, reviewAttendanceRequest, uploadAttendancePhotoFile } from "../../data/attendance-repository.js?v=20261224-ward-incharge-attendance-1";
const MANAGER_ROLES = ["hospital_admin", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent"];
function requireHospitalProfile(p) {
 if (!p?.id || p.is_active !== true || !p.hospital_id) throw new Error("An active hospital-linked profile is required.");
}
export async function getLinkedAttendanceStaff({ supabase, profile }) {
 requireHospitalProfile(profile);
 assertRolePolicy("attendance.self.read", profile);
 return findLinkedStaff({ supabase, hospitalId: profile.hospital_id, userId: profile.id, role: profile.role });
}
export async function getAttendanceStaffDirectory({ supabase, profile }) {
 requireHospitalProfile(profile);
 assertRolePolicy("attendance.hospital.read", profile);
 return listAttendanceStaff({ supabase, hospitalId: profile.hospital_id });
}
export async function getAttendanceRows({ supabase, profile }) {
 requireHospitalProfile(profile);
 const hospitalViewer = ["hr_manager", ...MANAGER_ROLES].includes(profile.role);
 assertRolePolicy(hospitalViewer ? "attendance.hospital.read" : "attendance.self.read", profile);
 if (hospitalViewer) return listAttendanceRows({ supabase, hospitalId: profile.hospital_id });
 const linked = await findLinkedStaff({ supabase, hospitalId: profile.hospital_id, userId: profile.id, role: profile.role });
 if (!linked) return [];
 return listAttendanceRows({ supabase, hospitalId: profile.hospital_id, subjectId: linked.id, subjectType: linked.attendance_subject_type });
}
export async function getPendingAttendanceReviews({ supabase, profile }) {
 requireHospitalProfile(profile);
 if (!MANAGER_ROLES.includes(profile.role)) return [];
 return listPendingAttendanceReviews({ supabase, hospitalId: profile.hospital_id });
}
export async function checkInAttendance({ supabase, profile, payload }) {
 assertRolePolicy("attendance.check-in", profile);
 await submitAttendanceCheckIn({ supabase, payload });
}
export async function checkOutAttendance({ supabase, profile, payload }) {
 assertRolePolicy("attendance.check-in", profile);
 await submitAttendanceCheckOut({ supabase, payload });
}
export async function decideAttendanceReview({ supabase, profile, payload }) {
 assertRolePolicy("attendance.review", profile);
 await reviewAttendanceRequest({ supabase, payload });
}
export async function uploadStaffAttendancePhoto({ supabase, profile, staffId, file, filePath }) {
 assertRolePolicy("attendance.check-in", profile);
 if (!staffId || !file || typeof filePath !== "string") throw new Error("Staff ID and attendance evidence are required.");
 const parts = filePath.split("/");
 if (parts.length !== 3 || parts[0] !== profile.hospital_id || parts[1] !== staffId ||
  !/^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpg$/i.test(parts[2])) {
  throw new Error("Attendance photo path is outside the authenticated hospital and staff scope.");
 }
 if (file.type !== "image/jpeg" || !Number.isFinite(file.size) || file.size <= 0 || file.size > 5 * 1024 * 1024) {
  throw new Error("Attendance photo must be a JPEG image no larger than 5 MB.");
 }
 return uploadAttendancePhotoFile({ supabase, filePath, file });
}
