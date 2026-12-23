"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { parseDate } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type SetupState = { error?: string; ok?: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim().replace(/\s+/g, " ");

function saveError(error: { code?: string; message?: string }): string {
  if (error.code === "23505") return say("This name or code is already used.", "এই নামে বা কোডে আগে থেকেই আছে।");
  if (error.code === "42501") return say("You are not allowed to change this.", "এটা বদলানোর অনুমতি আপনার নেই।");
  if (error.message?.includes("default_campus")) return say("The first campus cannot be closed.", "প্রথম ক্যাম্পাসটি বন্ধ করা যায় না।");
  if (error.message?.includes("campus_closed")) return say("A closed campus cannot have courses.", "বন্ধ ক্যাম্পাসে কোর্স নেওয়া যায় না।");
  if (error.code === "23514") return say("Check the dates: the end cannot be before the start.", "তারিখগুলো দেখুন: শেষের তারিখ শুরুর আগে হতে পারে না।");
  return say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।");
}

function done(ok: string): SetupState {
  revalidatePath("/courses", "layout");
  return { ok };
}

export async function saveSession(_prev: SetupState, f: FormData): Promise<SetupState> {
  await requireRole(CAN.editCourses);
  const id = text(f, "id");
  const name = text(f, "name");
  const rawStart = text(f, "starts_on");
  const rawEnd = text(f, "ends_on");
  const startsOn = rawStart ? parseDate(rawStart) : null;
  const endsOn = rawEnd ? parseDate(rawEnd) : null;
  if (!name || name.length > 40) return { error: say("Write the session's name (within 40 characters), such as 2026-27.", "সেশনের নাম লিখুন (৪০ অক্ষরের মধ্যে), যেমন ২০২৬-২৭।") };
  if ((rawStart && !startsOn) || (rawEnd && !endsOn)) return { error: say("The date is not right.", "তারিখটা ঠিক নেই।") };
  if (startsOn && endsOn && endsOn < startsOn) return { error: say("The end cannot be before the start.", "শেষের তারিখ শুরুর আগে হতে পারে না।") };
  if (id && !UUID.test(id)) return { error: say("The session was not found.", "সেশনটি পাওয়া যায়নি।") };
  const row = { name, starts_on: startsOn, ends_on: endsOn, ...(f.get("is_current") === "on" ? { is_current: true } : id ? { is_current: false } : {}) };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("academic_sessions").update(row).eq("id", id) : await supabase.from("academic_sessions").insert(row);
  if (error) return { error: saveError(error) };
  return done(id ? say("The session has been updated.", "সেশন হালনাগাদ হয়েছে।") : say(`Session “${name}” added.`, `সেশন “${name}” যোগ হয়েছে।`));
}

export async function saveCourseInfo(_prev: SetupState, f: FormData): Promise<SetupState> {
  await requireRole(CAN.editCourses);
  const id = text(f, "id");
  const name = text(f, "name");
  const campusId = text(f, "campus_id");
  if (!UUID.test(id)) return { error: say("The course was not found.", "কোর্সটি পাওয়া যায়নি।") };
  if (!name || name.length > 120) return { error: say("Write the course name (within 120 characters).", "কোর্সের নাম লিখুন (১২০ অক্ষরের মধ্যে)।") };
  if (campusId && !UUID.test(campusId)) return { error: say("Choose a campus.", "ক্যাম্পাস বাছুন।") };
  const supabase = await createClient();
  const { error } = await supabase
    .from("courses")
    .update({ name, ...(campusId ? { campus_id: campusId } : {}) })
    .eq("id", id);
  if (error) return { error: saveError(error) };
  return done(say("The course has been updated.", "কোর্স হালনাগাদ হয়েছে।"));
}

export async function saveBatchInfo(_prev: SetupState, f: FormData): Promise<SetupState> {
  await requireRole(CAN.editCourses);
  const id = text(f, "id");
  const name = text(f, "name");
  const sessionId = text(f, "academic_session_id");
  if (!UUID.test(id)) return { error: say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।") };
  if (!name || name.length > 60) return { error: say("Write the batch name (within 60 characters).", "ব্যাচের নাম লিখুন (৬০ অক্ষরের মধ্যে)।") };
  if (sessionId && !UUID.test(sessionId)) return { error: say("Choose a session.", "সেশন বাছুন।") };
  const supabase = await createClient();
  const { error } = await supabase
    .from("batches")
    .update({ name, academic_session_id: sessionId || null })
    .eq("id", id);
  if (error) return { error: saveError(error) };
  return done(say("The batch has been updated.", "ব্যাচ হালনাগাদ হয়েছে।"));
}

export async function saveCampus(_prev: SetupState, f: FormData): Promise<SetupState> {
  await requireRole(CAN.manageSettings);
  const id = text(f, "id");
  const name = text(f, "name");
  const code = text(f, "code").toUpperCase();
  const address = text(f, "address");
  const phone = text(f, "phone");
  if (!name || name.length > 80) return { error: say("Write the campus name (within 80 characters).", "ক্যাম্পাসের নাম লিখুন (৮০ অক্ষরের মধ্যে)।") };
  if (address.length > 200) return { error: say("The address can be at most 200 characters.", "ঠিকানা ২০০ অক্ষরের বেশি নয়।") };
  if (phone.length > 40) return { error: say("The phone can be at most 40 characters.", "ফোন ৪০ অক্ষরের বেশি নয়।") };
  const supabase = await createClient();
  if (id) {
    if (!UUID.test(id)) return { error: say("The campus was not found.", "ক্যাম্পাসটি পাওয়া যায়নি।") };
    const { error } = await supabase
      .from("campuses")
      .update({ name, address: address || null, phone: phone || null, active: f.get("active") === "on" })
      .eq("id", id);
    if (error) return { error: saveError(error) };
    return done(say("The campus has been updated.", "ক্যাম্পাস হালনাগাদ হয়েছে।"));
  }
  if (!/^[A-Z0-9-]{1,16}$/.test(code)) return { error: say("Enter a code: capital English letters, digits or -, at most 16 (such as NORTH).", "কোড দিন: ইংরেজি বড় হাতের অক্ষর, সংখ্যা বা -, ১৬টির মধ্যে (যেমন NORTH)।") };
  const { error } = await supabase.from("campuses").insert({ code, name, address: address || null, phone: phone || null });
  if (error) return { error: saveError(error) };
  return done(say(`Campus “${name}” added.`, `ক্যাম্পাস “${name}” যোগ হয়েছে।`));
}
