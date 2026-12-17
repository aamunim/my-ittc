"use server";

import { STEP_UP_MESSAGE } from "@/lib/security";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { readDepositForm } from "@/lib/bank";
import { todayDhaka } from "@/lib/format";
import { parseDate, toAsciiDigits } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type BankFormState =
  | { errors?: Record<string, string>; message?: string; saved?: string; values?: Record<string, string> }
  | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

const DB_ERRORS: Record<string, string> = {
  step_up_required: STEP_UP_MESSAGE,
  invalid_amount: "টাকার অঙ্কটা ঠিক নেই।",
  invalid_date: "তারিখটা ঠিক নেই: আগামী দিনের বা ৩১ দিনের বেশি আগের তারিখ হবে না।",
  unknown_account: "এই অ্যাকাউন্টটি বন্ধ বা নেই। অন্য অ্যাকাউন্ট বেছে নিন।",
  own_deposit: "নিজের লেখা জমা নিজে বাতিল করা যায় না। অন্য একজনকে বলুন।",
  already_cancelled: "এই জমা আগেই বাতিল হয়েছে।",
  reason_required: "বাতিলের কারণ লিখুন।",
  not_found: "জমাটি পাওয়া যায়নি।",
  request_id_reused: "পাতাটি আবার খুলে চেষ্টা করুন।",
};
const dbMessage = (m: string) => Object.entries(DB_ERRORS).find(([k]) => m.includes(k))?.[1] ?? "কাজটি করা যায়নি। আবার চেষ্টা করুন।";

export async function recordDeposit(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.takePayment);
  const values = formValues(formData);
  const read = readDepositForm(values, todayDhaka());
  if (!read.ok) return { errors: read.errors, values };
  const d = read.input;
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_bank_deposit", {
    p_account_id: d.accountId,
    p_deposit_date: d.date,
    p_amount: d.amount,
    p_slip_no: d.slipNo || undefined,
    p_note: d.note || undefined,
    p_client_request_id: d.requestId,
  });
  if (error) return { message: dbMessage(error.message), values };
  revalidatePath("/bank");
  return { saved: "ব্যাংকে জমা লেখা হয়েছে।" };
}

export async function cancelDeposit(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.approve);
  const values = formValues(formData);
  const id = values.id ?? "";
  const reason = (values.reason ?? "").trim().slice(0, 300);
  if (!UUID.test(id)) return { message: "জমাটি পাওয়া যায়নি।" };
  if (!reason) return { errors: { reason: "বাতিলের কারণ লিখুন।" }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_bank_deposit", { p_id: id, p_reason: reason });
  if (error) return { message: dbMessage(error.message), values };
  revalidatePath("/bank");
  return { saved: "জমাটি বাতিল হয়েছে।" };
}

export async function saveBankAccount(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.approve);
  const values = formValues(formData);
  const id = (values.id ?? "").trim();
  const name = (values.name ?? "").trim();
  const hint = (values.account_hint ?? "").trim();
  const errors: Record<string, string> = {};
  if (!name) errors.name = "অ্যাকাউন্টের নাম লিখুন, যেমন: সোনালী ব্যাংক, চলতি হিসাব।";
  else if (name.length > 80) errors.name = "নাম ৮০ অক্ষরের বেশি নয়।";
  if (hint.length > 40) errors.account_hint = "৪০ অক্ষরের বেশি নয়।";
  if (id && !UUID.test(id)) errors.name = "অ্যাকাউন্টটি পাওয়া যায়নি।";
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  // A new account starts switched on; an edit sends the checkbox (unticked sends nothing).
  const row = { name, account_hint: hint || null, active: id ? values.active === "on" : true };
  const { error } = id
    ? await supabase.from("bank_accounts").update(row).eq("id", id)
    : await supabase.from("bank_accounts").insert(row);
  if (error) return { message: "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।", values };
  revalidatePath("/bank");
  return { saved: id ? "অ্যাকাউন্ট হালনাগাদ হয়েছে।" : "নতুন অ্যাকাউন্ট যোগ হয়েছে।" };
}

export async function saveCashBookStart(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.manageSettings);
  const values = formValues(formData);
  const rawDate = (values.from ?? "").trim();
  const from = rawDate ? parseDate(rawDate) : null;
  const opening = Number(toAsciiDigits(values.opening ?? "0").replace(/[৳,\s]/g, "") || "0");
  const errors: Record<string, string> = {};
  if (rawDate && !from) errors.from = "তারিখটা ঠিক নেই।";
  else if (from && from > todayDhaka()) errors.from = "আগামী দিনের তারিখ হবে না।";
  if (!Number.isFinite(opening) || opening < 0 || Math.abs(Math.round(opening * 100) - opening * 100) > 1e-6) errors.opening = "টাকার অঙ্ক লিখুন (০ বা বেশি)।";
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_cash_book_start", { p_from: from, p_opening: from ? opening : 0 });
  if (error) return { message: dbMessage(error.message), values };
  revalidatePath("/bank");
  return { saved: "নগদের হিসাবের শুরু সংরক্ষণ হয়েছে।" };
}
