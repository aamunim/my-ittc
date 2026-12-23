"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { parseStudentForm, studentSaveError, type StudentErrors } from "@/lib/student-form";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type StudentFormState =
  | { errors?: StudentErrors; message?: string; values?: Record<string, string> }
  | undefined;

// What was typed, sent back so the form keeps it when saving fails (React resets forms after an
// action).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function typed(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

// A new student, and with them the fee plan chosen on the form: one of the course's plans, an
// own plan (made next, on its own page) or none for now.
export async function createStudent(_prev: StudentFormState, formData: FormData): Promise<StudentFormState> {
  await requireRole(CAN.editStudents);
  const parsed = parseStudentForm(formData, { upperCaseCode: true });
  const plan = String(formData.get("fee_plan") ?? "");
  const planErrors = plan && plan !== "own" && !UUID.test(plan) ? { fee_plan: say("The plan is not right.", "প্ল্যানটি ঠিক নেই।") } : null;
  if (planErrors && parsed.ok) return { errors: planErrors, values: typed(formData) };
  if (!parsed.ok) return { errors: { ...parsed.errors, ...planErrors }, values: typed(formData) };
  if (plan && !parsed.value.course_id) return { errors: { fee_plan: say("Choose the course before giving a plan.", "প্ল্যান দিতে আগে কোর্স বাছুন।") }, values: typed(formData) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("students").insert(parsed.value).select("id").single();
  if (error || !data) {
    const e = studentSaveError(error ?? {});
    return e.field
      ? { errors: { [e.field]: e.message }, values: typed(formData) }
      : { message: e.message, values: typed(formData) };
  }
  revalidatePath("/students");
  if (plan === "own") redirect(`/students/${data.id}/plan/own?new=1`);
  if (plan) {
    const { error: planError } = await supabase.rpc("assign_fee_plan", { p_student_id: data.id, p_fee_plan_id: plan });
    // The student is saved either way; without the plan, its page says so and offers it again.
    if (planError) redirect(`/students/${data.id}/plan?failed=1`);
    redirect(`/students/${data.id}?tab=installments&done=plan`);
  }
  redirect(`/students/${data.id}`);
}

export async function updateStudent(
  id: string,
  _prev: StudentFormState,
  formData: FormData,
): Promise<StudentFormState> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(id)) return { message: say("This student was not found.", "এই স্টুডেন্টকে পাওয়া যায়নি।") };
  const parsed = parseStudentForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, values: typed(formData) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("students").update(parsed.value).eq("id", id).select("id");
  if (error) {
    const e = studentSaveError(error);
    return e.field
      ? { errors: { [e.field]: e.message }, values: typed(formData) }
      : { message: e.message, values: typed(formData) };
  }
  if (!data || data.length === 0)
    return { message: say("The student was not found, or you are not allowed to change them.", "স্টুডেন্টটি পাওয়া যায়নি বা বদলানোর অনুমতি নেই।"), values: typed(formData) };
  revalidatePath("/students");
  revalidatePath(`/students/${id}`);
  redirect(`/students/${id}`);
}
