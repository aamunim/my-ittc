import "server-only";
import { cache } from "react";
import { type DayTotal, toDays } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";

// The last 30 days' collections, once per request (the sidebar and the dashboard both use it).
// Null when it cannot be read.
export const loadDailyCollections = cache(async (): Promise<DayTotal[] | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_daily_collections", { p_days: 30 });
  return error ? null : toDays(data);
});
