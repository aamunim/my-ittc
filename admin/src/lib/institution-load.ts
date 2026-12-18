import "server-only";
import { createClient as createAnonClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import type { Database } from "@/lib/database.types";
import { supabaseEnv } from "@/lib/env";
import { DEFAULT_INSTITUTION, type Institution, toInstitution } from "@/lib/institution";

// Saving the institution's details in the settings expires this tag (see settings/actions.ts).
export const INSTITUTION_TAG = "institution";

// The name, address and logo change rarely and are the same for everyone (institution_profile is
// public), so they are kept between requests instead of being read on every page. The read uses
// no cookies: nobody's session goes into the shared cache. A failed read is not kept.
const readProfile = unstable_cache(
  async (): Promise<unknown> => {
    const { url, anonKey } = supabaseEnv();
    const supabase = createAnonClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.rpc("institution_profile");
    if (error) throw new Error(`institution_profile: ${error.message}`);
    return data;
  },
  ["institution-profile"],
  { tags: [INSTITUTION_TAG], revalidate: 600 },
);

// Once per request.
export const getInstitution = cache(async (): Promise<Institution> => {
  try {
    return toInstitution(await readProfile());
  } catch {
    return DEFAULT_INSTITUTION;
  }
});
