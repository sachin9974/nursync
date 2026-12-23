import { authorizeUser } from "../_shared/authorize-user.ts";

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  try {
    const { profile, adminClient } = await authorizeUser(
      req,
      ["nursing_superintendent"],
    );

    const body = await req.json();

    const fullName = String(body.full_name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const mobile = String(body.mobile ?? "").trim();
    const departmentId = String(body.department_id ?? "").trim();
    const requestReason = String(body.request_reason ?? "").trim();

    if (
      !fullName ||
      !email ||
      !mobile ||
      !departmentId ||
      !requestReason
    ) {
      return response({ error: "All fields are required" }, 400);
    }

    if (fullName.length < 2 || fullName.length > 120) {
      return response({ error: "Invalid full name" }, 400);
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return response({ error: "Invalid email" }, 400);
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
      return response({ error: "Invalid mobile number" }, 400);
    }

    if (requestReason.length < 5 || requestReason.length > 1000) {
      return response({ error: "Invalid request reason" }, 400);
    }

    const { data: requestId, error } = await adminClient.rpc(
      "nms_create_assistant nursing superintendent_request",
      {
        p_actor_id: profile.id,
        p_hospital_id: profile.hospital_id,
        p_full_name: fullName,
        p_email: email,
        p_mobile: mobile,
        p_department_id: departmentId,
        p_request_reason: requestReason,
      },
    );

    if (error) {
      console.error("Assistant Nursing Superintendent request RPC failed:", error);

      if (error.code === "23505") {
        return response(
          { error: "A pending request already exists for this email" },
          409,
        );
      }

      return response(
        { error: "Unable to submit assistant nursing superintendent request" },
        400,
      );
    }

    return response({
      success: true,
      message: "Supervisor account request submitted successfully",
      request_id: requestId,
      status: "pending",
    });
  } catch (error) {
    console.error("Assistant Nursing Superintendent request error:", error);

    const message = error instanceof Error
      ? error.message
      : "Internal server error";

    const status =
      message === "Authentication required" ||
      message === "Invalid authentication"
        ? 401
        : message === "Permission denied" ||
            message === "Account is inactive"
          ? 403
          : 400;

    return response({ error: message }, status);
  }
});
