import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { supabaseEnv } from "@/lib/env";

// A Supabase client with the service_role key, for the few things only Auth's admin API can do:
// inviting staff, reading their sign-in and 2FA state, and removing a lost 2FA factor. The key
// lives only in the server's environment (SUPABASE_SERVICE_ROLE_KEY, never NEXT_PUBLIC_) and
// this module cannot be imported by client code. Returns null when the key is not set.
// Table writes still go through the signed-in user's client, so row level security and the
// audit log apply as usual.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) return null;
  const { url } = supabaseEnv();
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
