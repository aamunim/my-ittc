"use server";

import { revalidatePath } from "next/cache";
import { makePassword, typedPasswordProblem } from "@/lib/app-login";
import { newRandom, setStudentPassword } from "@/lib/app-login-server";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noKey = () => say("The server key (SUPABASE_SERVICE_ROLE_KEY) is not set, so passwords cannot be given.", "সার্ভারের key (SUPABASE_SERVICE_ROLE_KEY) বসানো নেই, তাই পাসওয়ার্ড দেওয়া যাচ্ছে না।");
const failed = () => say("That did not work. Please try again.", "করা যায়নি। আবার চেষ্টা করুন।");

// The new password comes back once, to show and print; it is kept nowhere.
export type AppPasswordState = { password?: string; message?: string } | undefined;

// A new office password for one student: made here, or typed by the staff member.
export async function setAppPassword(studentId: string, typed: string | null): Promise<AppPasswordState> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(studentId)) return { message: say("The student was not found.", "ছাত্রকে পাওয়া যায়নি।") };
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  const supabase = await createClient();
  let password = makePassword(newRandom);
  if (typed !== null) {
    const { data: s } = await supabase.from("students").select("student_code").eq("id", studentId).maybeSingle();
    if (!s) return { message: say("The student was not found.", "ছাত্রকে পাওয়া যায়নি।") };
    const problem = typedPasswordProblem(typed, s.student_code);
    if (problem) return { message: problem };
    password = typed;
  }
  const done = await setStudentPassword(supabase, admin, studentId, password);
  if (!("ok" in done)) return { message: "message" in done ? done.message : say("That did not work. Please try again.", "করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath(`/students/${studentId}`);
  return { password };
}

export async function setAppLoginEnabled(studentId: string, enabled: boolean): Promise<{ message?: string }> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(studentId)) return { message: failed() };
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_app_login_enable", { p_student_id: studentId, p_enabled: enabled });
  if (error) return { message: failed() };
  revalidatePath(`/students/${studentId}`);
  return {};
}

export async function unlockAppLogin(studentId: string): Promise<{ message?: string }> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(studentId)) return { message: failed() };
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_app_login_unlock", { p_student_id: studentId });
  if (error) return { message: failed() };
  revalidatePath(`/students/${studentId}`);
  return {};
}
