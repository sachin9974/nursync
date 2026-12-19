
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

async function sha256(value: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");

    if (!supabaseUrl || !publishableKey || !secretKey) {
      return response({ error: "Server configuration error" }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentication required" }, 401);
    }

    const token = authHeader.slice(7).trim();

    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return response({ error: "Invalid authentication" }, 401);
    }

    const body = await req.json();
    const invitationToken = String(body.token ?? "").trim();

    if (
      invitationToken.length < 20 ||
      invitationToken.length > 200
    ) {
      return response({ error: "Invalid invitation token" }, 400);
    }

    const tokenHash = await sha256(invitationToken);

    const { data: invitation, error: invitationError } =
      await adminClient
        .from("user_invitations")
        .select("id")
        .eq("token_hash", tokenHash)
        .eq("status", "invited")
        .maybeSingle();

    if (invitationError) {
      throw new Error("Unable to verify invitation");
    }

    if (!invitation) {
      return response({
        error: "Invitation is invalid, expired, or already used",
      }, 400);
    }

    const { data: result, error: acceptanceError } =
      await adminClient.rpc(
        "nms_complete_invitation_acceptance",
        {
          p_invitation_id: invitation.id,
          p_auth_user_id: authData.user.id,
          p_token_hash: tokenHash,
        },
      );

    if (acceptanceError) {
      console.error("Acceptance RPC failed:", acceptanceError.message);

      return response({
        error: "Invitation acceptance failed. Please verify your account and invitation.",
      }, 400);
    }

    return response({
      success: true,
      message: "Invitation accepted. Your authorized nursing administration account has been activated.",
      user_id: result,
    });
  } catch (error) {
    console.error("Invitation acceptance error:", error);

    return response({
      error: "Server configuration or processing error",
    }, 500);
  }
});
