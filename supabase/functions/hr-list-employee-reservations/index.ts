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

    const userClient = createClient(url, publishableKey);
    const token = authHeader.slice(7);

    // The Edge gateway has already validated the bearer JWT (verify_jwt=true).
    // Verify its signed claims here and use the subject to load the active profile.
    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    const userId = claimsData?.claims?.sub;

    if (claimsError || typeof userId !== "string" || !userId) {
      console.error("Reservation list token verification failed:", claimsError?.message || "Missing subject claim");
      return response({ error: "Your login session could not be verified. Please sign in again." }, 401);
    }

    const adminClient = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id,hospital_id,role,is_active")
      .eq("id", userId)
      .maybeSingle();

    if (profileError || !profile || profile.is_active !== true) return response({ error: "Active profile not found." }, 403);
    if (!["hospital_admin", "hr_manager"].includes(profile.role)) return response({ error: "Access denied." }, 403);

    const body = await req.json().catch(() => ({}));
    const hospitalId = profile.hospital_id;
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