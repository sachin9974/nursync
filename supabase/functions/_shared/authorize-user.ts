
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export type AllowedRole =
  | "super_admin"
  | "hospital_admin"
  | "nursing_superintendent"
  | "deputy_superintendent"
  | "assistant_nursing_superintendent"
  | "ward_incharge"
  | "hr_manager"
  | "staff_nurse";
export async function authorizeUser(
  req: Request,
  allowedRoles: AllowedRole[],
) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");

  if (!supabaseUrl || !publishableKey || !secretKey) {
    throw new Error("Server configuration error");
  }

  const authHeader = req.headers.get("Authorization");

  if (!authHeader?.startsWith("Bearer ")) {
    throw new Error("Authentication required");
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    throw new Error("Authentication required");
  }

  const userClient = createClient(
    supabaseUrl,
    publishableKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );

  const adminClient = createClient(
    supabaseUrl,
    secretKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );

  const { data: authData, error: authError } =
    await userClient.auth.getUser(token);

  if (authError || !authData.user) {
    throw new Error("Invalid authentication");
  }

  const { data: profile, error: profileError } =
    await adminClient
      .from("profiles")
      .select("id, hospital_id, role, is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

  if (profileError || !profile) {
    throw new Error("User profile not found");
  }

  if (!profile.is_active) {
    throw new Error("Account is inactive");
  }

  // Hospital ID is mandatory for hospital-level roles.
  // Platform Super Admin may operate without a hospital assignment.
  if (
    profile.role !== "super_admin" &&
    !profile.hospital_id
  ) {
    throw new Error("Hospital not assigned");
  }

  if (!allowedRoles.includes(profile.role as AllowedRole)) {
    throw new Error("Permission denied");
  }

  return {
    user: authData.user,
    profile,
    adminClient,
  };
}
