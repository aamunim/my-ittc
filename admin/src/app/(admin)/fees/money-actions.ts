"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { isRefundMethod } from "@/lib/approvals";
import { feeActionError, isReferenceUsed } from "@/lib/fee-errors";
import { parseAmount, parseDate } from "@/lib/money";
import type { Database } from "@/lib/database.types";
import { METHOD_NAMES } from "@/lib/labels";
import { CAN } from "@/lib/roles";
import { exactLike } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

type Method = Database["public"]["Enums"]["payment_method"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MoneyFormState =
  | {
      errors?: Record<string, string>;
      message?: string;
      values?: Record<string, string>;
      done?: { assigned?: number; skipped?: number; charged?: number };
    }
  | undefined;

function typed(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

function field(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

// Charge fields shared by one student and a whole batch.
function readCharge(formData: FormData, errors: Record<string, string>, newLine: boolean) {
  const headId = field(formData, "fee_head_id");
  if (!UUID.test(headId)) errors.fee_head_id = say("Choose a fee head.", "ফি হেড বাছুন।");
  const amount = parseAmount(field(formData, "amount"));
  if (amount === null) errors.amount = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  const label = field(formData, "label").replace(/\s+/g, " ");
  const dueOn = parseDate(field(formData, "due_on"));
  if (newLine) {
    if (!label) errors.label = say("Write the instalment's name.", "কিস্তির নাম লিখুন।");
    else if (label.length > 80) errors.label = say("Keep it within 80 characters.", "৮০ অক্ষরের মধ্যে রাখুন।");
    if (!dueOn) errors.due_on = say("Enter the due date.", "শেষ তারিখ দিন।");
  }
  const note = field(formData, "note").slice(0, 300);
  const requestId = field(formData, "request_id");
  return { headId, amount: amount ?? 0, label, dueOn, note: note || undefined, requestId: UUID.test(requestId) ? requestId : undefined };
}

// ---------------------------------------------------------------------------
// One student
// ---------------------------------------------------------------------------

export async function assignPlanToStudent(studentId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.editFees);
  const values = typed(formData);
  if (!UUID.test(studentId)) return { message: say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।"), values };
  const planId = field(formData, "plan_id");
  const startRaw = field(formData, "start_on");
  const startOn = parseDate(startRaw);
  const errors: Record<string, string> = {};
  if (!UUID.test(planId)) errors.plan_id = say("Choose a plan.", "প্ল্যান বাছুন।");
  if (startRaw && !startOn) errors.start_on = say("Enter a correct date.", "সঠিক তারিখ দিন।");
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_fee_plan", {
    p_student_id: studentId,
    p_fee_plan_id: planId,
    ...(startOn ? { p_start_on: startOn } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  revalidatePath(`/students/${studentId}`);
  redirect(`/students/${studentId}?tab=installments&done=plan`);
}

export async function addStudentCharge(studentId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.editFees);
  const values = typed(formData);
  if (!UUID.test(studentId)) return { message: say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।"), values };
  const existing = field(formData, "where") === "existing";
  const errors: Record<string, string> = {};
  const c = readCharge(formData, errors, !existing);
  const installmentId = field(formData, "installment_id");
  if (existing && !UUID.test(installmentId)) errors.installment_id = say("Choose the instalment to add it to.", "কোন কিস্তির সাথে যোগ হবে বাছুন।");
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_charge", {
    p_student_id: studentId,
    p_fee_head_id: c.headId,
    p_amount: c.amount,
    ...(existing ? { p_installment_id: installmentId } : { p_label: c.label, p_due_on: c.dueOn ?? undefined }),
    ...(c.note ? { p_note: c.note } : {}),
    ...(c.requestId ? { p_client_request_id: c.requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  revalidatePath(`/students/${studentId}`);
  redirect(`/students/${studentId}?tab=installments&done=charge`);
}

// ---------------------------------------------------------------------------
// A whole batch. These answer with what happened instead of moving on, so the page can say
// how many students it reached. Sending the same form again (same request id) is answered
// with the first result and changes nothing.
// ---------------------------------------------------------------------------

export async function assignPlanToBatch(batchId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.editFees);
  const values = typed(formData);
  if (!UUID.test(batchId)) return { message: say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।"), values };
  const planId = field(formData, "plan_id");
  const oneDate = field(formData, "start_mode") === "one";
  const startOn = parseDate(field(formData, "start_on"));
  const requestId = field(formData, "request_id");
  const errors: Record<string, string> = {};
  if (!UUID.test(planId)) errors.plan_id = say("Choose a plan.", "প্ল্যান বাছুন।");
  if (oneDate && !startOn) errors.start_on = say("Enter the date.", "তারিখ দিন।");
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assign_fee_plan_batch", {
    p_batch_id: batchId,
    p_fee_plan_id: planId,
    ...(oneDate && startOn ? { p_start_on: startOn } : {}),
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  const result = (data ?? {}) as { assigned?: number; skipped?: unknown[] };
  revalidatePath("/students");
  revalidatePath("/");
  // A blank form with a fresh request id: the next send is a new action, not a repeat.
  return { values: { request_id: crypto.randomUUID() }, done: { assigned: result.assigned ?? 0, skipped: result.skipped?.length ?? 0 } };
}

export async function addBatchCharge(batchId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.editFees);
  const values = typed(formData);
  if (!UUID.test(batchId)) return { message: say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।"), values };
  const errors: Record<string, string> = {};
  const c = readCharge(formData, errors, true);
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_batch_charge", {
    p_batch_id: batchId,
    p_fee_head_id: c.headId,
    p_amount: c.amount,
    p_label: c.label,
    p_due_on: c.dueOn ?? "",
    ...(c.note ? { p_note: c.note } : {}),
    ...(c.requestId ? { p_client_request_id: c.requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  revalidatePath("/students");
  revalidatePath("/");
  return { values: { request_id: crypto.randomUUID() }, done: { charged: data ?? 0 } };
}

// ---------------------------------------------------------------------------
// A discount. Small ones apply at once; above the limit the database files a request that
// another person must approve, and the student page says so.
// ---------------------------------------------------------------------------

export async function giveStudentDiscount(studentId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.approve);
  const values = typed(formData);
  if (!UUID.test(studentId)) return { message: say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।"), values };
  const where = field(formData, "where");
  const installmentId = field(formData, "installment_id");
  const headId = field(formData, "fee_head_id");
  const amount = parseAmount(field(formData, "amount"));
  const reason = field(formData, "reason").replace(/\s+/g, " ").slice(0, 300);
  const requestId = field(formData, "request_id");
  const ruleId = field(formData, "rule_id");
  const errors: Record<string, string> = {};

  // Under a rule: the rule gives the head and the reason; what was typed is a note.
  if (UUID.test(ruleId)) {
    if (amount === null) return { errors: { amount: say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।") }, values };
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("give_rule_discount", {
      p_student_id: studentId,
      p_rule_id: ruleId,
      p_amount: amount,
      ...(reason ? { p_note: reason } : {}),
      ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
    });
    if (error) return { message: feeActionError(error, "discount"), values };
    const pending = (data as { status?: string } | null)?.status === "pending_approval";
    revalidatePath(`/students/${studentId}`);
    revalidatePath("/approvals");
    revalidatePath("/fees");
    redirect(`/students/${studentId}?done=${pending ? "discount_pending" : "discount"}`);
  }

  if (where === "installment" && !UUID.test(installmentId)) errors.installment_id = say("Choose an instalment.", "কোন কিস্তিতে বাছুন।");
  if (where === "head" && !UUID.test(headId)) errors.fee_head_id = say("Choose a fee head.", "কোন ফি হেডে বাছুন।");
  if (amount === null) errors.amount = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  if (!reason) errors.reason = say("Write the reason.", "কারণ লিখুন।");
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("give_discount", {
    p_student_id: studentId,
    p_amount: amount ?? 0,
    p_reason: reason,
    ...(where === "installment" ? { p_installment_id: installmentId } : {}),
    ...(where === "head" ? { p_fee_head_id: headId } : {}),
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error, "discount"), values };
  const pending = (data as { status?: string } | null)?.status === "pending_approval";
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/approvals");
  redirect(`/students/${studentId}?done=${pending ? "discount_pending" : "discount"}`);
}

// Take back one charge, late fee or discount: the ledger gets the opposite row. Taking back a
// charge above the discount limit waits for a second person.
export async function cancelLedgerEntry(studentId: string, entryId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.approve);
  const values = typed(formData);
  if (!UUID.test(studentId) || !UUID.test(entryId)) return { message: say("The ledger entry was not found.", "খাতার এন্ট্রিটি পাওয়া যায়নি।"), values };
  const reason = field(formData, "reason").replace(/\s+/g, " ").slice(0, 300);
  const requestId = field(formData, "request_id");
  if (!reason) return { errors: { reason: say("Write why it is cancelled.", "কেন বাতিল, লিখুন।") }, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reverse_entry", {
    p_entry_id: entryId,
    p_reason: reason,
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  const pending = (data as { status?: string } | null)?.status === "pending_approval";
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/approvals");
  revalidatePath("/fees");
  redirect(`/students/${studentId}?tab=ledger&done=${pending ? "cancel_pending" : "cancelled"}`);
}

// ---------------------------------------------------------------------------
// Receipt cancellation and refunds. Both always wait for a second person; the receipt page
// shows the request until it is decided.
// ---------------------------------------------------------------------------

export async function requestReceiptCancel(receiptId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.approve);
  const values = typed(formData);
  if (!UUID.test(receiptId)) return { message: say("The receipt was not found.", "রসিদটি পাওয়া যায়নি।"), values };
  const reason = field(formData, "reason").replace(/\s+/g, " ").slice(0, 300);
  const requestId = field(formData, "request_id");
  if (!reason) return { errors: { reason: say("Write why it is cancelled.", "কেন বাতিল, লিখুন।") }, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_receipt_cancel", {
    p_receipt_id: receiptId,
    p_reason: reason,
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  revalidatePath(`/receipts/${receiptId}`);
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(`/receipts/${receiptId}?done=cancel`);
}

// A super admin cancels a receipt at once (not one they took themselves; that still asks).
export async function cancelReceiptNow(receiptId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.cancelReceiptNow);
  const values = typed(formData);
  if (!UUID.test(receiptId)) return { message: say("The receipt was not found.", "রসিদটি পাওয়া যায়নি।"), values };
  const reason = field(formData, "reason").replace(/\s+/g, " ").slice(0, 300);
  const requestId = field(formData, "request_id");
  if (!reason) return { errors: { reason: say("Write why it is cancelled.", "কেন বাতিল, লিখুন।") }, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_receipt_now", {
    p_receipt_id: receiptId,
    p_reason: reason,
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  revalidatePath(`/receipts/${receiptId}`);
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(`/receipts/${receiptId}?done=cancelled`);
}

// Correct a wrong receipt: cancel it (a super admin, at once) or take an already cancelled one,
// and issue the right receipt with the next number, linked to the wrong one.
export async function reissueReceipt(
  receiptId: string,
  needsCancel: boolean,
  _prev: MoneyFormState,
  formData: FormData,
): Promise<MoneyFormState> {
  await requireRole(needsCancel ? CAN.cancelReceiptNow : CAN.takePayment);
  const values = typed(formData);
  if (!UUID.test(receiptId)) return { message: say("The receipt was not found.", "রসিদটি পাওয়া যায়নি।"), values };
  const errors: Record<string, string> = {};
  const reason = field(formData, "reason").replace(/\s+/g, " ").slice(0, 300);
  if (needsCancel && !reason) errors.reason = say("Write what was wrong in the earlier receipt.", "আগের রসিদে কী ভুল ছিল, লিখুন।");
  const code = field(formData, "student_code").slice(0, 40);
  if (!code) errors.student_code = say("Enter the student's ID.", "স্টুডেন্টের ID লিখুন।");
  const amount = parseAmount(field(formData, "amount"));
  if (amount === null) errors.amount = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  const method = field(formData, "method") as Method;
  if (!Object.hasOwn(METHOD_NAMES, method) || method === "online") errors.method = say("Choose a method.", "মাধ্যম বাছুন।");
  const reference = field(formData, "reference").slice(0, 80);
  if (method !== "cash" && method !== "other" && !reference && !errors.method)
    errors.reference = say("Enter the bKash or bank transaction number (TrxID).", "বিকাশ/ব্যাংকের লেনদেন নম্বর (TrxID) লিখুন।");
  const note = field(formData, "note").slice(0, 300);
  const requestId = field(formData, "request_id");
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { data: student, error: findError } = await supabase
    .from("students")
    .select("id")
    .ilike("student_code", exactLike(code)) // IDs are unique whatever their case
    .maybeSingle();
  if (findError) return { message: say("The student could not be looked up. Please try again.", "স্টুডেন্টকে খোঁজা যায়নি। আবার চেষ্টা করুন।"), values };
  if (!student) return { errors: { student_code: say("No student has this ID.", "এই ID-র কোনো স্টুডেন্ট নেই।") }, values };

  const { data, error } = await supabase.rpc("reissue_receipt", {
    p_receipt_id: receiptId,
    p_reason: needsCancel ? reason : null,
    p_student_id: student.id,
    p_amount: amount!,
    p_method: method,
    p_reference: reference || null,
    p_note: note || null,
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error && isReferenceUsed(error)) return { errors: { reference: feeActionError(error) }, values };
  if (error) return { message: feeActionError(error), values };
  const newId = (data as { receipt_id?: string } | null)?.receipt_id;
  revalidatePath(`/receipts/${receiptId}`);
  revalidatePath("/receipts");
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(newId && UUID.test(newId) ? `/receipts/${newId}?new=1&done=reissued` : `/receipts/${receiptId}`);
}

export async function requestRefund(receiptId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  await requireRole(CAN.approve);
  const values = typed(formData);
  if (!UUID.test(receiptId)) return { message: say("The receipt was not found.", "রসিদটি পাওয়া যায়নি।"), values };
  const amount = parseAmount(field(formData, "amount"));
  const method = field(formData, "method");
  const reason = field(formData, "reason").replace(/\s+/g, " ").slice(0, 300);
  const requestId = field(formData, "request_id");
  const errors: Record<string, string> = {};
  if (amount === null) errors.amount = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  if (!isRefundMethod(method)) errors.method = say("Choose how you will refund it.", "কীভাবে ফেরত দেবেন বাছুন।");
  if (!reason) errors.reason = say("Write why it is refunded.", "কেন ফেরত, লিখুন।");
  if (Object.keys(errors).length || !isRefundMethod(method)) return { errors, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_refund", {
    p_receipt_id: receiptId,
    p_amount: amount ?? 0,
    p_method: method,
    p_reason: reason,
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error), values };
  revalidatePath(`/receipts/${receiptId}`);
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(`/receipts/${receiptId}?done=refund`);
}
