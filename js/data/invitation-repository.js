/**
 * Invitation acceptance persistence adapter.
 */
import { supabase } from "../core/supabase.js";
import { invokeEdgeFunction } from "./edge-function-repository.js";

export async function acceptInvitation(token) {
  return invokeEdgeFunction({
    supabase,
    functionName: "accept-user-invitation",
    body: { token }
  });
}
