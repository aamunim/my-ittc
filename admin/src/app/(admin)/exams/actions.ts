"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { type LmsBatch, readExamForm } from "@/lib/exams";
import { feeActionError } from "@/lib/fee-errors";
import { bnNumber } from "@/lib/format";
import { askLms } from "@/lib/lms";
import { parseDate } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type ExamFormState =
  | { errors?: Record<string, string>; message?: string; saved?: string; values?: Record<string, string>; subjects?: string[] }
  | undefined;
export type Answer = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DB_ERRORS: Record<string, string> = {
  get exam_not_found() {
    return say("The exam was not found.", "পরীক্ষাটি পাওয়া যায়নি।");
  },
  get exam_closed() {
    return say("This exam is over. Open it again to change it.", "এই পরীক্ষা শেষ। বদলাতে হলে আবার চালু করুন।");
  },
  get exam_already_open() {
    return say("The list is finished: the batch and the fee can no longer change, and the exam cannot be deleted.", "তালিকা শেষ করা হয়েছে: ব্যাচ ও ফি আর বদলানো যায় না, পরীক্ষাও মোছা যায় না।");
  },
  get exam_not_open() {
    return say("Finish the list first.", "আগে তালিকা শেষ করুন।");
  },
  get exam_nobody() {
    return say("Nobody may sit yet. Say yes to at least one student.", "এখনো কেউ বসতে পারবে না। অন্তত একজনকে হ্যাঁ বলুন।");
  },
  get exam_day_past() {
    return say("The first day of the exam has passed. Change it in Settings.", "পরীক্ষা শুরুর দিন পার হয়ে গেছে। সেটিং থেকে বদলান।");
  },
  get exam_reason_required() {
    return say("Class attendance is too low. Write why this student may sit.", "ক্লাসে হাজিরা কম। কেন বসতে পারবে, কারণ লিখুন।");
  },
  get exam_fee_paid() {
    return say("This student has already paid the exam fee. Refund it or cancel the receipt first.", "এই স্টুডেন্ট পরীক্ষার ফি দিয়ে ফেলেছে। আগে টাকা ফেরত দিন বা রসিদ বাতিল করুন।");
  },
  get exam_fee_needs_approval() {
    return say("The exam fee could not be taken back at once. Cancel it on the student's page with an approval.", "পরীক্ষার ফি সরাসরি তুলে নেওয়া যায়নি। স্টুডেন্টের পাতা থেকে অনুমোদন নিয়ে বাতিল করুন।");
  },
  get exam_fee_head_off() {
    return say("The fee head “Exam fee” is off. Turn it on in Fee setup.", "“পরীক্ষার ফি” খাতটি বন্ধ। ফি সেটআপ থেকে চালু করুন।");
  },
  get exam_student_not_found() {
    return say("This student may not sit in this exam.", "এই স্টুডেন্ট এই পরীক্ষায় বসতে পারবে না।");
  },
  get reason_too_long() {
    return say("The reason is too long.", "কারণটা বেশি লম্বা।");
  },
  get batch_not_found() {
    return say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।");
  },
};
const dbMessage = (e: { code?: string; message: string; details?: string }) => DB_ERRORS[e.message] ?? feeActionError(e);

const notFound = (): Answer => ({ ok: false, message: DB_ERRORS.exam_not_found });

function refresh(id: string) {
  revalidatePath("/exams");
  revalidatePath(`/exams/${id}`, "layout");
}

/** What the LMS knows of a batch, for the form's subjects. */
export async function lmsOfBatch(batchId: string): Promise<LmsBatch | null> {
  await requireRole(CAN.manageExams);
  if (typeof batchId !== "string" || !UUID.test(batchId)) return null;
  return askLms(await createClient(), batchId, null);
}

/** Class attendance from the LMS onto the exam's list, with students who joined. */
async function bringAttendance(supabase: Awaited<ReturnType<typeof createClient>>, id: string, batchId: string, from: string | null) {
  const lms = await askLms(supabase, batchId, from);
  const { data, error } = await supabase.rpc("refresh_exam_list", { p_exam_id: id, p_attendance: lms?.attendance ?? {} });
  return { lms, error, seen: (data as { attendance?: number } | null)?.attendance ?? 0 };
}

export async function saveExam(_prev: ExamFormState, formData: FormData): Promise<ExamFormState> {
  await requireRole(CAN.manageExams);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$") && k !== "subject") values[k] = v;
  const subjects = formData.getAll("subject").filter((s): s is string => typeof s === "string");
  const id = UUID.test(values.id ?? "") ? values.id : null;
  const read = readExamForm(values, subjects);
  if (!read.ok) return { errors: read.errors, values, subjects };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_exam", { p_id: id, p_exam: read.exam });
  if (error) return { message: dbMessage(error), values, subjects };
  await bringAttendance(supabase, data, read.exam.batch_id, read.exam.classes_from);
  refresh(data);
  if (!id) redirect(`/exams/${data}?tab=sit`);
  return { saved: say("Saved.", "সেভ হয়েছে।"), values, subjects: read.exam.subjects };
}

/** Attendance and new students again, on the list. */
export async function refreshList(id: string): Promise<Answer> {
  await requireRole(CAN.manageExams);
  if (!UUID.test(id)) return notFound();
  const supabase = await createClient();
  const { data: exam } = await supabase.from("exams").select("batch_id, classes_from").eq("id", id).maybeSingle();
  if (!exam) return notFound();
  const { lms, error, seen } = await bringAttendance(supabase, id, exam.batch_id, exam.classes_from && parseDate(exam.classes_from));
  if (error) return { ok: false, message: dbMessage(error) };
  refresh(id);
  if (!lms) return { ok: false, message: say("The college website did not answer, so class attendance was not brought. New students of the batch are on the list.", "কলেজের ওয়েবসাইট সাড়া দেয়নি, তাই ক্লাসের হাজিরা আসেনি। ব্যাচের নতুন স্টুডেন্ট তালিকায় এসেছে।") };
  return { ok: true, message: say(`Class attendance of ${bnNumber(seen)} brought from the LMS.`, `LMS থেকে ${bnNumber(seen)} জনের হাজিরা এসেছে।`) };
}

export async function decide(id: string, studentId: string, maySit: boolean, reason: string): Promise<Answer> {
  await requireRole(CAN.manageExams);
  if (!UUID.test(id) || !UUID.test(studentId) || typeof maySit !== "boolean" || typeof reason !== "string") return notFound();
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_exam_students", { p_exam_id: id, p_student_ids: [studentId], p_may_sit: maySit, p_reason: reason.trim() || undefined });
  if (error) return { ok: false, message: dbMessage(error) };
  refresh(id);
  return { ok: true, message: say("Saved.", "সেভ হয়েছে।") };
}

export async function acceptSuggested(id: string): Promise<Answer> {
  await requireRole(CAN.manageExams);
  if (!UUID.test(id)) return notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_exam_suggestions", { p_exam_id: id });
  if (error) return { ok: false, message: dbMessage(error) };
  refresh(id);
  return { ok: true, message: say(`${bnNumber(data)} more may sit.`, `আরও ${bnNumber(data)} জন বসতে পারবে।`) };
}

/** Finish the list: the fee is charged to all who may sit. */
export async function openExam(id: string): Promise<Answer> {
  await requireRole(CAN.manageExams);
  if (!UUID.test(id)) return notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_exam", { p_exam_id: id });
  if (error) return { ok: false, message: dbMessage(error) };
  refresh(id);
  const n = (data as { may_sit: number }).may_sit;
  return { ok: true, message: say(`The list is finished: ${bnNumber(n)} may sit.`, `তালিকা শেষ: ${bnNumber(n)} জন বসতে পারবে।`) };
}

export async function closeExam(id: string, closed: boolean): Promise<Answer> {
  await requireRole(CAN.manageExams);
  if (!UUID.test(id)) return notFound();
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_exam", { p_exam_id: id, p_closed: closed === true });
  if (error) return { ok: false, message: dbMessage(error) };
  refresh(id);
  return { ok: true, message: closed ? say("The exam is over; its cards are shut.", "পরীক্ষা শেষ; এর কার্ড বন্ধ হয়েছে।") : say("The exam is running again.", "পরীক্ষা আবার চালু।") };
}

export async function deleteExam(id: string): Promise<Answer> {
  await requireRole(CAN.manageExams);
  if (!UUID.test(id)) return notFound();
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_exam", { p_exam_id: id });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidatePath("/exams");
  redirect("/exams");
}

/** Special permission for one card; an empty reason takes it back. */
export async function allowCard(id: string, studentId: string, reason: string): Promise<Answer> {
  await requireRole(CAN.allowExamCard);
  if (!UUID.test(id) || !UUID.test(studentId) || typeof reason !== "string") return notFound();
  const supabase = await createClient();
  const { error } = await supabase.rpc("allow_exam_card", { p_exam_id: id, p_student_id: studentId, p_reason: reason.trim() || null });
  if (error) return { ok: false, message: dbMessage(error) };
  refresh(id);
  return { ok: true, message: reason.trim() ? say("Permission given.", "অনুমতি দেওয়া হয়েছে।") : say("Permission taken back.", "অনুমতি তুলে নেওয়া হয়েছে।") };
}
