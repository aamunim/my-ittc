import "server-only";
import { cache } from "react";
import { type DayTotal, toDays } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";

const PAGE = 1000; // the most rows the database gives at once

/** Every late fee added on a day, however many: a whole batch can be late on the same night. */
export async function loadLateFees(day: string) {
  const supabase = await createClient();
  const read = (from: number) =>
    supabase
      .from("late_fee_charges")
      .select("installment_id, tier, amount, students(id, full_name, student_code)")
      .eq("charged_on", day)
      .order("installment_id")
      .order("tier")
      .range(from, from + PAGE - 1);
  const rows: NonNullable<Awaited<ReturnType<typeof read>>["data"]> = [];
  for (;;) {
    const { data, error } = await read(rows.length);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// The last 30 days' collections, once per request (the sidebar and the dashboard both use it).
// Null when it cannot be read.
export const loadDailyCollections = cache(async (): Promise<DayTotal[] | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_daily_collections", { p_days: 30 });
  return error ? null : toDays(data);
});
