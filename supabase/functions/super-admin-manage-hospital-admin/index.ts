import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
    if (!supabaseUrl || !publishableKey || !secretKey) {
      return reply({ error: "Server configuration is missing" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return reply({ error: "Authentication required" }, 401);
    }
    const token = authHeader.slice(7).trim();
    if (!token) return reply({ error: "Authentication required" }, 401);

    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Invalid authentication" }, 401);

    const { data: actor, error: actorError } = await adminClient
      .from("profiles")
      .select("id, role, is_active, hospital_id")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (actorError || !actor || actor.is_active !== true || actor.role !== "super_admin") {
      return reply({ error: "Only an active Super Admin can manage Hospital Admin accounts" }, 403);
    }
    if (!actor.hospital_id) {
      return reply({ error: "Super Admin is not assigned to a hospital" }, 403);
    }

    const body = await req.json();
    const action = String(body.action || "").trim();
    const targetUserId = String(body.target_user_id || "").trim();

    if (action === "list") {
      const { data: accounts, error: listError } = await adminClient
        .from("profiles")
        .select("id, full_name, email, is_active")
        .eq("role", "hospital_admin")
        .eq("hospital_id", actor.hospital_id);
      if (listError) return reply({ error: "Could not load Hospital Admin accounts" }, 500);
      return reply({ success: true, accounts: accounts || [] });
    }

    // Hospital Admin creation must use the invitation workflow so the account
    // is activated only after the invitee accepts the verified invitation.
    // This endpoint remains limited to existing-account management.
    if (action === "create" || action === "replace") {
      return reply({
        error: "Direct account creation is disabled. Use the Hospital Admin invitation workflow.",
        code: "INVITATION_REQUIRED",
      }, 410);
    }

    if (action === "set_email" || action === "reset_password" || action === "deactivate") {
      if (!targetUserId) return reply({ error: "target_user_id is required" }, 400);

      const { data: target, error: targetError } = await adminClient
        .from("profiles")
        .select("id, role, email, is_active, hospital_id")
        .eq("id", targetUserId)
        .eq("hospital_id", actor.hospital_id)
        .maybeSingle();

      if (targetError || !target || target.role !== "hospital_admin") {
        return reply({ error: "Hospital Admin account not found in your assigned hospital" }, 404);
      }

      if (action !== "deactivate" && target.is_active !== true) {
        return reply({ error: "Inactive Admin account cannot be edited" }, 409);
      }

      if (action === "set_email") {
        const email = String(body.email || "").trim().toLowerCase();
        if (!validEmail(email)) return reply({ error: "Enter a valid email address" }, 400);

        const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(
          targetUserId,
          { email, email_confirm: true },
        );
        if (authUpdateError) return reply({ error: authUpdateError.message }, 400);

        const { data: updatedProfile, error: profileUpdateError } = await adminClient
          .from("profiles")
          .update({ email })
          .eq("id", targetUserId)
          .eq("role", "hospital_admin")
          .eq("hospital_id", actor.hospital_id)
          .eq("is_active", true)
          .select("id")
          .maybeSingle();
        if (profileUpdateError || !updatedProfile) {
          let rollbackError = null;
          if (target.email) {
            const rollback = await adminClient.auth.admin.updateUserById(targetUserId, {
              email: target.email,
              email_confirm: true,
            });
            rollbackError = rollback.error;
          }
          return reply({
            error: rollbackError
              ? "Profile email update failed and Auth email rollback also failed; manual reconciliation is required"
              : "Profile email update failed; Auth email rollback was attempted",
          }, 500);
        }
        return reply({ success: true, action, user_id: targetUserId, email });
      }

      if (action === "reset_password") {
        const password = String(body.new_password || "");
        if (password.length < 10 || password.length > 128) {
          return reply({ error: "New password must be 10–128 characters" }, 400);
        }
        const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
          password,
        });
        if (error) return reply({ error: error.message }, 400);
        return reply({ success: true, action, user_id: targetUserId, message: "Password reset successfully." });
      }

      const { data: deactivatedProfile, error: deactivateError } = await adminClient
        .from("profiles")
        .update({ is_active: false })
        .eq("id", targetUserId)
        .eq("role", "hospital_admin")
        .eq("hospital_id", actor.hospital_id)
        .eq("is_active", true)
        .select("id")
        .maybeSingle();
      if (deactivateError) return reply({ error: "Could not deactivate Hospital Admin profile" }, 500);
      if (!deactivatedProfile) {
        return reply({ error: "Hospital Admin is already inactive or changed; refresh before retrying" }, 409);
      }

      const { error: banError } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { ban_duration: "876000h" },
      );
      if (banError) {
        // Fail closed: keep the profile inactive rather than risk reactivating an
        // account after a concurrent administrative change.
        console.error("Hospital Admin profile is inactive but Auth blocking failed", {
          target_user_id: targetUserId,
          error: banError.message,
        });
        return reply({
          error: "Profile deactivated, but Auth session blocking failed. Keep the account inactive and reconcile Auth access before any reactivation.",
          code: "DEACTIVATED_AUTH_BLOCK_FAILED",
        }, 500);
      }
      return reply({ success: true, action, user_id: targetUserId, message: "Hospital Admin deactivated." });
    }

    return reply({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("Super Admin Hospital Admin management error:", error);
    return reply({ error: "Request could not be processed" }, 500);
  }
});