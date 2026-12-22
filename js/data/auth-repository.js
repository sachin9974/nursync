/**
 * Supabase authentication persistence adapter.
 * Keep SDK calls in the data layer; callers receive normalized data/errors.
 */
import { supabase } from "../core/supabase.js";

export async function signUp(email, password, options = {}) {
  const { data, error } = await supabase.auth.signUp({ email, password, options });
  if (error) throw error;
  return data;
}

export async function signInWithPassword(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function readSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function readProfileByUserId(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, hospital_id, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}
