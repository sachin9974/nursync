import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY")!;
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY")!;
    if (!url || !publishableKey || !secretKey) return response({ error: "Server configuration missing." }, 500);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return response({ error: "Authentication required." }, 401);

    const userClient = createClient(url, publishableKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "Invalid session." }, 401);

    const adminClient = createClient(url, secretKey);
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id,hospital_id,role,is_active")
      .eq("id", authData.user.id)
      .single();

    if (profileError || !profile || profile.is_active !== true) return response({ error: "Active profile not found." }, 403);
    if (!["super_admin", "hospital_admin", "hr_manager"].includes(profile.role)) return response({ error: "Access denied." }, 403);

    const body = await req.json().catch(() => ({}));
    const hospitalId = profile.role === "super_admin" ? body.hospital_id : profile.hospital_id;
    if (!hospitalId) return response({ error: "Hospital ID is required." }, 400);

    const { data: reservations, error } = await adminClient
      .from("staff_id_reservations")
      .select("id,temp_employee_id,email,mobile_number,status,created_at,invited_at,activated_at,expires_at,linked_staff_id")
      .eq("hospital_id", hospitalId)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("Reservation list error:", error);
      return response({ error: "Unable to load reservations." }, 500);
    }

    return response({ success: true, reservations: reservations || [] });
  } catch (error) {
    console.error("Unexpected error:", error);
    return response({ error: "Internal server error." }, 500);
  }
});