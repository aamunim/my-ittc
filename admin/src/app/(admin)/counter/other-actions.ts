"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Database, Json } from "@/lib/database.types";
import { requireRole } from "@/lib/auth";
import { feeActionError, isReferenceUsed } from "@/lib/fee-errors";
import { METHOD_NAMES } from "@/lib/labels";
import { parseAmount, toAsciiDigits } from "@/lib/money";
import { readLines } from "@/lib/other-pay";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Method = Database["public"]["Enums"]["payment_method"];

export type OtherState =
  | {
      errors?: Record<string, string>;
      message?: string;
      values?: Record<string, string>;
      /** Who already has the mobile number of a new former student. */
      known?: { id: string; name: string; code: string; former: boolean }[];
    }
  | undefined;

function read(formData: FormData) {
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return { values, get: (k: string) => (values[k] ?? "").trim() };
}

function readMethod(get: (k: string) => string, errors: Record<string, string>) {
  const method = get("method") as Method;
  if (!Object.hasOwn(METHOD_NAMES, method) || method === "online") errors.method = say("Choose a method.", "মাধ্যম বাছুন।");
  const reference = get("reference").slice(0, 80);
  if (method !== "cash" && method !== "other" && !reference && !errors.method)
    errors.reference = say("Enter the bKash or bank transaction number (TrxID).", "বিকাশ/ব্যাংকের লেনদেন নম্বর (TrxID) লিখুন।");
  return { method, reference };
}

const again = () => say("Open the page again and retry.", "পাতাটি আবার খুলে চেষ্টা করুন।");

function toReceipt(data: unknown, get: (k: string) => string): string | null {
  const id = (data as { receipt_id?: string } | null)?.receipt_id;
  return id ? `/receipts/${id}?new=1${get("auto_next") === "1" ? "&next=1" : ""}` : null;
}

// Money for services; with approval_id, the approved lower amounts.
export async function takeServices(studentId: string, _prev: OtherState, formData: FormData): Promise<OtherState> {
  await requireRole(CAN.takePayment);
  const { values, get } = read(formData);
  const requestId = get("request_id");
  const approvalId = get("approval_id");
  if (!UUID.test(studentId) || !UUID.test(requestId) || (approvalId && !UUID.test(approvalId))) return { message: again(), values };
  const ask = get("do") === "ask";
  const errors: Record<string, string> = {};
  const lines = readLines(values);
  if (!approvalId && !lines) errors.items = say("Enter each amount (digits only, up to two decimals).", "প্রতিটি টাকার ঘর ঠিকমতো লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  else if (!approvalId && lines!.length === 0) errors.items = say("Choose at least one service.", "অন্তত একটি সেবা বাছুন।");
  const { method, reference } = ask ? { method: "cash" as Method, reference: "" } : readMethod(get, errors);
  const note = get("note").slice(0, 300);
  if (ask && !note) errors.note = say("Write why the price should be lower.", "দাম কেন কম হবে, লিখুন।");
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  if (ask) {
    const { error } = await supabase.rpc("request_service_price", {
      p_student_id: studentId,
      p_items: lines as unknown as Json,
      p_reason: note,
      p_client_request_id: requestId,
    });
    if (error) return { message: feeActionError(error), values };
    revalidatePath("/", "layout");
    redirect(`/counter?id=${studentId}&for=service&done=asked`);
  }
  const { data, error } = await supabase.rpc("take_service_payment", {
    p_student_id: studentId,
    p_items: (approvalId ? [] : lines) as unknown as Json,
    p_method: method,
    p_reference: reference || undefined,
    p_note: note || undefined,
    p_approval_id: approvalId || undefined,
    p_client_request_id: requestId,
  });
  if (error) {
    if (isReferenceUsed(error)) return { errors: { reference: feeActionError(error) }, values };
    if (error.message === "reason_required") return { errors: { note: say("Write why the price is lower.", "দাম কেন কম, লিখুন।") }, values };
    return { message: feeActionError(error), values };
  }
  const href = toReceipt(data, get);
  if (!href) return { message: again(), values };
  revalidatePath("/", "layout");
  redirect(href);
}

// Money towards what a former student owed from before.
export async function takeOldDue(studentId: string, _prev: OtherState, formData: FormData): Promise<OtherState> {
  await requireRole(CAN.takePayment);
  const { values, get } = read(formData);
  const requestId = get("request_id");
  if (!UUID.test(studentId) || !UUID.test(requestId)) return { message: again(), values };
  const errors: Record<string, string> = {};
  const amount = parseAmount(get("amount"));
  if (amount === null) errors.amount = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  const { method, reference } = readMethod(get, errors);
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("take_old_due", {
    p_student_id: studentId,
    p_amount: amount!,
    p_method: method,
    p_reference: reference || undefined,
    p_note: get("note").slice(0, 300) || undefined,
    p_client_request_id: requestId,
  });
  if (error) {
    if (error.message === "amount_exceeds_due") return { errors: { amount: feeActionError(error) }, values };
    if (isReferenceUsed(error)) return { errors: { reference: feeActionError(error) }, values };
    return { message: feeActionError(error), values };
  }
  const href = toReceipt(data, get);
  if (!href) return { message: again(), values };
  revalidatePath("/", "layout");
  redirect(href);
}

const formerFields = (get: (k: string) => string) => ({
  p_name: get("name"),
  p_phone: toAsciiDigits(get("phone")),
  p_roll: get("roll") || undefined,
  p_course: get("course") || undefined,
  p_session: get("session") || undefined,
  p_another: get("another") === "on",
});

async function formerError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  error: { message: string; code?: string; details?: string },
  { values, get }: ReturnType<typeof read>,
  self?: string,
): Promise<OtherState> {
  if (error.message === "phone_known") {
    const phone = toAsciiDigits(get("phone")).replace(/\D/g, "").slice(-11);
    const { data: known } = await supabase
      .from("students")
      .select("id, full_name, student_code, former")
      .eq("phone", phone)
      .or("status.neq.archived,former.is.true")
      .limit(5);
    return {
      errors: { phone: feeActionError(error) },
      values,
      known: (known ?? []).filter((k) => k.id !== self).map((k) => ({ id: k.id, name: k.full_name, code: k.student_code, former: k.former })),
    };
  }
  const field = error.message === "invalid_phone" ? "phone" : error.message === "name_required" ? "name" : null;
  return field ? { errors: { [field]: feeActionError(error) }, values } : { message: feeActionError(error), values };
}

// Somebody who left before MY ITTC.
export async function saveFormer(_prev: OtherState, formData: FormData): Promise<OtherState> {
  await requireRole(CAN.takePayment);
  const form = read(formData);
  const requestId = form.get("request_id");
  if (!UUID.test(requestId)) return { message: again(), values: form.values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_former_student", { ...formerFields(form.get), p_client_request_id: requestId });
  if (error) return formerError(supabase, error, form);
  revalidatePath("/", "layout");
  redirect(`/counter?id=${data}&done=former`);
}

// A wrong name or number of a former student.
export async function correctFormer(studentId: string, _prev: OtherState, formData: FormData): Promise<OtherState> {
  await requireRole(CAN.editStudents);
  const form = read(formData);
  if (!UUID.test(studentId)) return { message: again(), values: form.values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("correct_former_student", { p_student_id: studentId, ...formerFields(form.get) });
  if (error) return formerError(supabase, error, form, studentId);
  revalidatePath("/", "layout");
  redirect(`/counter?id=${studentId}&done=corrected`);
}

// What a former student still owed, and where that was read.
export async function saveOldDue(studentId: string, _prev: OtherState, formData: FormData): Promise<OtherState> {
  await requireRole(CAN.takePayment);
  const { values, get } = read(formData);
  if (!UUID.test(studentId)) return { message: again(), values };
  const total = parseAmount(get("total"));
  const errors: Record<string, string> = {};
  if (total === null) errors.total = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  if (!get("source")) errors.source = say("Write the register's page or the old receipt's number.", "রেজিস্টারের পাতা বা পুরোনো রসিদ নম্বর লিখুন।");
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_former_due", { p_student_id: studentId, p_total: total!, p_source: get("source") });
  if (error) return error.message === "below_paid" ? { errors: { total: feeActionError(error) }, values } : { message: feeActionError(error), values };
  revalidatePath("/", "layout");
  redirect(`/counter?id=${studentId}&done=due`);
}

// Dues written for the wrong person go away again, while nothing has been paid of them.
export async function removeOldDue(studentId: string): Promise<OtherState> {
  await requireRole(CAN.approve);
  if (!UUID.test(studentId)) return { message: again() };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_former_due", { p_student_id: studentId, p_total: 0, p_source: "" });
  if (error) return { message: feeActionError(error) };
  revalidatePath("/", "layout");
  redirect(`/counter?id=${studentId}&done=removed`);
}
