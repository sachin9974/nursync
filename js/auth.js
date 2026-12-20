
import { supabase } from "./supabase.js";

// Allowed NurSync roles
const ALLOWED_ROLES = [
  "super_admin",
  "hospital_admin",
  "hr_manager",
  "nursing_superintendent",
  "deputy_superintendent",
  "nursing_supervisor",
  "ward_incharge",
  "staff_nurse",
  "quality_manager"
];

// LOGIN
export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if (error) throw error;

  return data;
}

// LOGOUT
export async function logout() {
  const { error } = await supabase.auth.signOut();

  if (error) throw error;
}

// GET CURRENT SESSION
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  return data.session;
}

// GET AND VALIDATE USER PROFILE
export async function getProfile(sessionOverride) {
  const session = sessionOverride === undefined
    ? await getSession()
    : sessionOverride;

  if (!session) {
    throw new Error("NO_ACTIVE_SESSION");
  }

  const userId = session.user?.id;

  if (!userId) {
    throw new Error("INVALID_AUTH_SESSION");
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, hospital_id, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error("Profile fetch failed:", error);
    throw error;
  }

  if (!data) {
    throw new Error("PROFILE_NOT_FOUND");
  }

  // Profile must match authenticated user
  if (data.id !== userId) {
    throw new Error("PROFILE_USER_MISMATCH");
  }

  // Account must be active
  if (data.is_active !== true) {
    throw new Error("ACCOUNT_INACTIVE");
  }

  // Role must be recognized
  if (!ALLOWED_ROLES.includes(data.role)) {
    throw new Error("INVALID_USER_ROLE");
  }

  // Every hospital-level account must belong to a hospital
  // Super Admin is platform-level and may have null hospital_id
  if (
    data.role !== "super_admin" &&
    !data.hospital_id
  ) {
    throw new Error("HOSPITAL_NOT_ASSIGNED");
  }

  return data;
}
