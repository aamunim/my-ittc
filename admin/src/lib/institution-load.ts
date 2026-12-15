import "server-only";
import { cache } from "react";
import { DEFAULT_INSTITUTION, type Institution, toInstitution } from "@/lib/institution";
import { createClient } from "@/lib/supabase/server";

// Once per request; works with or without a session (institution_profile is public).
export const getInstitution = cache(async (): Promise<Institution> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("institution_profile");
  if (error) return DEFAULT_INSTITUTION;
  return toInstitution(data);
});
