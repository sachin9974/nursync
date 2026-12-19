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
        .eq("hospital_id", actor.hospital_id)
        .order("created_at", { ascending: false });
      if (listError) return reply({ error: "Could not load Hospital Admin accounts" }, 500);
      return reply({ success: true, accounts: accounts || [] });
    }

    if (action === "create" || action === "replace") {
      const fullName = String(body.full_name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.temporary_password || "");

      if (fullName.length < 2 || fullName.length > 120) {
        return reply({ error: "Enter a valid Admin name" }, 400);
      }
      if (!validEmail(email)) return reply({ error: "Enter a valid email address" }, 400);
      if (password.length < 10 || password.length > 128) {
        return reply({ error: "Temporary password must be 10–128 characters" }, 400);
      }

      const { data: hospital, error: hospitalError } = await adminClient
        .from("hospitals")
        .select("id, hospital_name")
        .eq("id", actor.hospital_id)
        .maybeSingle();

      if (hospitalError || !hospital) {
        return reply({ error: "Could not identify the Super Admin's assigned hospital" }, 404);
      }

      const { data: activeAdmins, error: adminLookupError } = await adminClient
        .from("profiles")
        .select("id, full_name, email")
        .eq("role", "hospital_admin")
        .eq("hospital_id", hospital.id)
        .eq("is_active", true);

      if (adminLookupError) return reply({ error: "Could not check the current Hospital Admin" }, 500);

      if (action === "create" && (activeAdmins || []).length > 0) {
        return reply({ error: "An active Hospital Admin already exists. Use replace to change the Admin." }, 409);
      }
      if (action === "replace") {
        if (!targetUserId || (activeAdmins || []).length !== 1 || activeAdmins[0].id !== targetUserId) {
          return reply({ error: "The selected current Hospital Admin is not the single active Admin for this hospital" }, 409);
        }
      }
      if (action === "create" && (activeAdmins || []).length !== 0) {
        return reply({ error: "Hospital Admin already exists" }, 409);
      }

      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (createError || !created.user) {
        return reply({ error: createError?.message || "Could not create the Auth account" }, 400);
      }

      const newUserId = created.user.id;
      const { error: profileInsertError } = await adminClient.from("profiles").insert({
        id: newUserId,
        hospital_id: hospital.id,
        full_name: fullName,
        email,
        role: "hospital_admin",
        is_active: true,
      });

      if (profileInsertError) {
        await adminClient.auth.admin.deleteUser(newUserId);
        return reply({ error: "Auth account was rolled back because the profile could not be created" }, 500);
      }

      if (action === "replace") {
        const { error: deactivateError } = await adminClient
          .from("profiles")
          .update({ is_active: false })
          .eq("id", targetUserId)
          .eq("role", "hospital_admin")
          .eq("hospital_id", actor.hospital_id)
          .eq("is_active", true);

        if (deactivateError) {
          await adminClient.from("profiles").delete().eq("id", newUserId);
          await adminClient.auth.admin.deleteUser(newUserId);
          return reply({ error: "New account rolled back because the old Admin could not be deactivated" }, 500);
        }

        const { error: banError } = await adminClient.auth.admin.updateUserById(
          targetUserId,
          { ban_duration: "876000h" },
        );
        if (banError) {
          await adminClient.from("profiles").update({ is_active: true }).eq("id", targetUserId)
          .eq("hospital_id", actor.hospital_id);
          await adminClient.from("profiles").delete().eq("id", newUserId);
          await adminClient.auth.admin.deleteUser(newUserId);
          return reply({ error: "Replacement rolled back because the old account session block could not be applied" }, 500);
        }
      }

      return reply({
        success: true,
        action,
        user_id: newUserId,
        full_name: fullName,
        email,
        role: "hospital_admin",
        hospital_name: hospital.hospital_name,
        email_invitation_sent: false,
        message: action === "replace"
          ? "New Hospital Admin created and previous Admin deactivated."
          : "Hospital Admin account created successfully.",
      });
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

        const { error: profileUpdateError } = await adminClient
          .from("profiles")
          .update({ email })
          .eq("id", targetUserId)
          .eq("hospital_id", actor.hospital_id);
        if (profileUpdateError) {
          if (target.email) {
            await adminClient.auth.admin.updateUserById(targetUserId, {
              email: target.email,
              email_confirm: true,
            });
          }
          return reply({ error: "Email update failed in profile; Auth email rollback was attempted" }, 500);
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

      const { error: deactivateError } = await adminClient
        .from("profiles")
        .update({ is_active: false })
        .eq("id", targetUserId)
        .eq("role", "hospital_admin")
        .eq("hospital_id", actor.hospital_id);
      if (deactivateError) return reply({ error: "Could not deactivate Hospital Admin profile" }, 500);

      const { error: banError } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { ban_duration: "876000h" },
      );
      if (banError) {
        await adminClient.from("profiles").update({ is_active: true }).eq("id", targetUserId)
          .eq("hospital_id", actor.hospital_id);
        return reply({ error: "Deactivation rolled back because account blocking failed" }, 500);
      }
      return reply({ success: true, action, user_id: targetUserId, message: "Hospital Admin deactivated." });
    }

    return reply({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("Super Admin Hospital Admin management error:", error);
    return reply({ error: "Request could not be processed" }, 500);
  }
});