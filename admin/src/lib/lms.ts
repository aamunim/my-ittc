import "server-only";
import { type LmsBatch, readLms } from "@/lib/exams";
import type { createClient } from "@/lib/supabase/server";

const WEBSITE = (process.env.WEBSITE_URL?.trim() || "https://ittc.edu.bd").replace(/\/+$/, "");

/**
 * A batch's subjects and class attendance from the LMS on the college website, asked with the
 * staff member's own sign-in (the website checks it with Supabase). null when the website does not
 * answer: the office then writes the subjects and decides by hand.
 */
export async function askLms(supabase: Awaited<ReturnType<typeof createClient>>, batchId: string, from: string | null): Promise<LmsBatch | null> {
  try {
    const [{ data: batch }, { data: auth }] = await Promise.all([supabase.from("batches").select("name, courses(name)").eq("id", batchId).maybeSingle(), supabase.auth.getSession()]);
    const token = auth.session?.access_token;
    if (!batch?.courses || !token) return null;
    const q = new URLSearchParams({ course: batch.courses.name, batch: batch.name, ...(from ? { from } : {}) });
    const res = await fetch(`${WEBSITE}/learn/panel/batch?${q}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return readLms(await res.json());
  } catch (e) {
    console.error("LMS:", e instanceof Error ? e.message : e);
    return null;
  }
}
