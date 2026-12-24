import "server-only";
import { type OnlineParams, onlineSearchFilter } from "@/lib/online-payments";
import { studentSearchFilter } from "@/lib/search";
import type { createClient } from "@/lib/supabase/server";

export const ONLINE_SELECT = "*, students(student_code, full_name), receipts(receipt_no, cancelled_at)";

/** The search box as a filter; "none" when it can match nothing. */
export async function onlineSearch(supabase: Awaited<ReturnType<typeof createClient>>, p: OnlineParams): Promise<string | null | "none"> {
  const filter = studentSearchFilter(p.q);
  if (!p.q) return null;
  let ids: string[] = [];
  if (filter) {
    const { data, error } = await supabase.from("students").select("id").or(filter).limit(200);
    if (error) throw new Error(error.message);
    ids = (data ?? []).map((s) => s.id);
  }
  return onlineSearchFilter(p.q, ids) ?? "none";
}
