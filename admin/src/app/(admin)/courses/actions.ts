"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

// `value` is the name as typed, given back after an error so the form can keep it.
export type CourseState = { error?: string; ok?: string; value?: string } | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function name(formData: FormData, key = "name"): string {
  return String(formData.get(key) ?? "").trim().replace(/\s+/g, " ");
}

function saveError(error: { code?: string }): string {
  if (error.code === "23505") return say("This name is already used.", "এই নামে আগে থেকেই আছে।");
  if (error.code === "42501") return say("You are not allowed to change this.", "এটা বদলানোর অনুমতি আপনার নেই।");
  if (error.code === "P0001") return say("A course cannot be added to a closed campus.", "বন্ধ ক্যাম্পাসে কোর্স যোগ করা যায় না।");
  return say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।");
}

export async function addCourse(_prev: CourseState, formData: FormData): Promise<CourseState> {
  await requireRole(CAN.editCourses);
  const n = name(formData);
  if (!n || n.length > 120) return { error: say("Write the course name (within 120 characters).", "কোর্সের নাম লিখুন (১২০ অক্ষরের মধ্যে)।"), value: n };
  const campusId = String(formData.get("campus_id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.from("courses").insert({ name: n, ...(UUID.test(campusId) ? { campus_id: campusId } : {}) });
  if (error) return { error: saveError(error), value: n };
  revalidatePath("/courses");
  return { ok: say(`“${n}” added.`, `“${n}” যোগ হয়েছে।`) };
}

export async function addBatch(_prev: CourseState, formData: FormData): Promise<CourseState> {
  await requireRole(CAN.editCourses);
  const courseId = String(formData.get("course_id") ?? "");
  const n = name(formData);
  if (!UUID.test(courseId)) return { error: say("Choose a course.", "কোর্স বাছুন।"), value: n };
  if (!n || n.length > 60) return { error: say("Write the batch name (within 60 characters).", "ব্যাচের নাম লিখুন (৬০ অক্ষরের মধ্যে)।"), value: n };
  const supabase = await createClient();
  const { error } = await supabase.from("batches").insert({ course_id: courseId, name: n });
  if (error) return { error: saveError(error), value: n };
  revalidatePath("/courses");
  return { ok: say(`Batch “${n}” added.`, `ব্যাচ “${n}” যোগ হয়েছে।`) };
}

// Courses and batches are never deleted (students and plans point at them); they are switched off.
export async function setActive(formData: FormData): Promise<void> {
  await requireRole(CAN.editCourses);
  const table = formData.get("table") === "batches" ? "batches" : "courses";
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.from(table).update({ active }).eq("id", id);
  if (error) throw new Error(saveError(error));
  revalidatePath("/courses");
}
