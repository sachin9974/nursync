
import { supabase } from "./supabase.js";

// Login
export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;
  return data;
}

// Logout
export async function logout() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// Get current session
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;
  return data.session;
}

// Get logged-in user's profile
export async function getProfile() {
  const session = await getSession();

  if (!session) {
    throw new Error("NO_ACTIVE_SESSION");
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, hospital_id, is_active")
    .eq("id", session.user.id)
    .maybeSingle();

  if (error) {
    console.error("Profile fetch failed:", error);
    throw error;
  }

  if (!data) {
    throw new Error("PROFILE_NOT_FOUND");
  }

  if (data.is_active !== true) {
    throw new Error("ACCOUNT_INACTIVE");
  }

  return data;
}
