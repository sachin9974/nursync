
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://vqjvgdexhoikocbpqxpq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kul7TykTWH0JtgYZx4WKuQ_A2mlbH-Z";

if (
  SUPABASE_URL.startsWith("YOUR_") ||
  SUPABASE_PUBLISHABLE_KEY.startsWith("YOUR_")
) {
  throw new Error("Supabase configuration is missing.");
}

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);
