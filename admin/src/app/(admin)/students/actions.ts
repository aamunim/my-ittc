"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { parseStudentForm, studentSaveError, type StudentErrors } from "@/lib/student-form";
import { createClient } from "@/lib/supabase/server";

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

export async function createStudent(_prev: StudentFormState, formData: FormData): Promise<StudentFormState> {
  await requireRole(CAN.editStudents);
  const parsed = parseStudentForm(formData, { upperCaseCode: true });
  if (!parsed.ok) return { errors: parsed.errors, values: typed(formData) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("students").insert(parsed.value).select("id").single();
  if (error || !data) {
    const e = studentSaveError(error ?? {});
    return e.field
      ? { errors: { [e.field]: e.message }, values: typed(formData) }
      : { message: e.message, values: typed(formData) };
  }
  revalidatePath("/students");
  redirect(`/students/${data.id}`);
}

export async function updateStudent(
  id: string,
  _prev: StudentFormState,
  formData: FormData,
): Promise<StudentFormState> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(id)) return { message: "এই স্টুডেন্টকে পাওয়া যায়নি।" };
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
    return { message: "স্টুডেন্টটি পাওয়া যায়নি বা বদলানোর অনুমতি নেই।", values: typed(formData) };
  revalidatePath("/students");
  revalidatePath(`/students/${id}`);
  redirect(`/students/${id}`);
}
