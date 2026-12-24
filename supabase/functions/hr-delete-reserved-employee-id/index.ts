import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const response = (data: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const clean = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("NURSYNC_PUBLISHABLE_KEY");
    const secretKey = Deno.env.get("NURSYNC_SECRET_KEY");
    if (!url || !publishableKey || !secretKey) {
      return response({ error: "Server configuration missing." }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentication required." }, 401);
    }

    const userClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = authHeader.slice(7).trim();
    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    const userId = claimsData?.claims?.sub;
    if (claimsError || typeof userId !== "string" || !userId) {
      return response({ error: "Your login session could not be verified. Please sign in again." }, 401);
    }

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: caller, error: callerError } = await admin
      .from("profiles")
      .select("id,hospital_id,role,is_active")
      .eq("id", userId)
      .maybeSingle();

    if (callerError || !caller || caller.is_active !== true) {
      return response({ error: "Active HR account required." }, 403);
    }
    if (!["hr_manager", "hospital_admin"].includes(caller.role)) {
      return response({ error: "Only HR Manager or Hospital Admin can delete reservations." }, 403);
    }
    if (!caller.hospital_id) return response({ error: "Hospital is not configured." }, 400);

    const body = await req.json().catch(() => ({}));
    const reservationId = clean(body.reservation_id);
    if (!reservationId) return response({ error: "Reservation ID is required." }, 400);

    const { data: reservation, error: reservationError } = await admin
      .from("staff_id_reservations")
      .select("id,status,linked_staff_id,temp_employee_id")
      .eq("id", reservationId)
      .eq("hospital_id", caller.hospital_id)
      .maybeSingle();

    if (reservationError || !reservation) {
      return response({ error: "Reservation not found for this hospital." }, 404);
    }
    if (reservation.linked_staff_id) {
      return response({ error: "This reservation is linked to a staff record and cannot be deleted." }, 409);
    }
    if (reservation.status !== "reserved") {
      return response({ error: "Only unlinked Reserved Employee ID entries can be deleted." }, 409);
    }

    const { data: deletedRows, error: deleteError } = await admin
      .from("staff_id_reservations")
      .delete()
      .eq("id", reservation.id)
      .eq("hospital_id", caller.hospital_id)
      .eq("status", "reserved")
      .is("linked_staff_id", null)
      .select("id");

    if (deleteError) {
      console.error("Delete reservation error:", deleteError);
      return response({ error: "Unable to delete this reservation." }, 500);
    }
    if (!deletedRows?.length) {
      return response({ error: "Reservation changed or was linked before deletion. Refresh and try again." }, 409);
    }

    return response({
      success: true,
      deleted: true,
      temp_employee_id: reservation.temp_employee_id,
      message: "Unlinked reservation deleted. No employee login account or nursing staff profile was changed.",
    });
  } catch (error) {
    console.error("HR delete reserved Employee ID error:", error);
    return response({ error: "Internal server error." }, 500);
  }
});
