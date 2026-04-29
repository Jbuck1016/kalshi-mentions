// Supabase admin client. Uses service role key — bypasses RLS.
// In an Edge Function environment, SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are auto-injected.
// In a local CLI script (scripts/sync.ts), they come from .env.local.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

let cached: SupabaseClient | null = null;

export function getAdminClient(): SupabaseClient {
  if (cached) return cached;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("getAdminClient: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  }
  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    db:   { schema: "public" },
  });
  return cached;
}
