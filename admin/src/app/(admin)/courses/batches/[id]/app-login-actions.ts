"use server";

import type { Slip } from "@/components/password-slips";
import { makePassword } from "@/lib/app-login";
import { newRandom, setStudentPassword } from "@/lib/app-login-server";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// One call does at most this many (a few at a time), so the answer with the slips comes back
// well within the server's time limit; the page calls again for the rest.
const AT_ONCE = 20;
const SIDE_BY_SIDE = 5;

export type BatchPasswordsState = { slips?: Slip[]; failed?: number; message?: string } | undefined;

// Office passwords for these students of the batch: those who have none ("new"), or those who
// still have the office's and never made their own ("again", when slips were lost). The passwords
// come back once, for the slips; they are kept nowhere. Anyone whose sign-in has changed
// meanwhile is left alone.
export async function createBatchPasswords(batchId: string, ids: string[], mode: "new" | "again"): Promise<BatchPasswordsState> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(batchId)) return { message: say("The batch was not found.", "ব্যাচ পাওয়া যায়নি।") };
  const admin = createAdminClient();
  if (!admin) return { message: say("The server key (SUPABASE_SERVICE_ROLE_KEY) is not set, so passwords cannot be given.", "সার্ভারের key (SUPABASE_SERVICE_ROLE_KEY) বসানো নেই, তাই পাসওয়ার্ড দেওয়া যাচ্ছে না।") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_batch_app_logins", { p_batch_id: batchId });
  if (error) return { message: say("The list of students could not be read. Please try again.", "ছাত্রদের তালিকা পড়া যায়নি। আবার চেষ্টা করুন।") };
  const asked = new Set(Array.isArray(ids) ? ids.slice(0, AT_ONCE) : []);
  const now = (data ?? []).filter(
    (r) => asked.has(r.student_id) && (mode === "again" ? r.has_login && r.enabled && r.must_change : !r.has_login),
  );
  const slips: Slip[] = [];
  let failed = 0;
  for (let i = 0; i < now.length; i += SIDE_BY_SIDE) {
    await Promise.all(
      now.slice(i, i + SIDE_BY_SIDE).map(async (r) => {
        const password = makePassword(newRandom);
        const done = await setStudentPassword(supabase, admin, r.student_id, password, mode !== "again");
        if ("ok" in done) slips.push({ code: r.student_code, name: r.full_name, password });
        else if ("message" in done) failed++;
      }),
    );
  }
  return { slips, failed };
}
