
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Replace these placeholders with your own Supabase values.
const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL";
const SUPABASE_PUBLISHABLE_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";

if (
  SUPABASE_URL === "YOUR_SUPABASE_PROJECT_URL" ||
  SUPABASE_PUBLISHABLE_KEY === "YOUR_SUPABASE_PUBLISHABLE_KEY"
) {
  throw new Error("Configure Supabase URL and publishable key.");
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
