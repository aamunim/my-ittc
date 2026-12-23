"use server";

import { stepUpMessage } from "@/lib/security";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { readDepositForm } from "@/lib/bank";
import { todayDhaka } from "@/lib/format";
import { parseDate, toAsciiDigits } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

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
  get step_up_required() {
    return stepUpMessage();
  },
  get invalid_amount() {
    return say("The amount is not right.", "টাকার অঙ্কটা ঠিক নেই।");
  },
  get invalid_date() {
    return say("The date is not right: not in the future and not more than 31 days ago.", "তারিখটা ঠিক নেই: আগামী দিনের বা ৩১ দিনের বেশি আগের তারিখ হবে না।");
  },
  get unknown_account() {
    return say("This account is closed or does not exist. Choose another one.", "এই অ্যাকাউন্টটি বন্ধ বা নেই। অন্য অ্যাকাউন্ট বেছে নিন।");
  },
  get own_deposit() {
    return say("You cannot cancel a deposit you entered yourself. Ask someone else.", "নিজের লেখা জমা নিজে বাতিল করা যায় না। অন্য একজনকে বলুন।");
  },
  get already_cancelled() {
    return say("This deposit is already cancelled.", "এই জমা আগেই বাতিল হয়েছে।");
  },
  get reason_required() {
    return say("Write why it is cancelled.", "বাতিলের কারণ লিখুন।");
  },
  get not_found() {
    return say("The deposit was not found.", "জমাটি পাওয়া যায়নি।");
  },
  get request_id_reused() {
    return say("Open the page again and retry.", "পাতাটি আবার খুলে চেষ্টা করুন।");
  },
};
const dbMessage = (m: string) => Object.entries(DB_ERRORS).find(([k]) => m.includes(k))?.[1] ?? say("That could not be done. Please try again.", "কাজটি করা যায়নি। আবার চেষ্টা করুন।");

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
  return { saved: say("The bank deposit has been entered.", "ব্যাংকে জমা লেখা হয়েছে।") };
}

export async function cancelDeposit(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.approve);
  const values = formValues(formData);
  const id = values.id ?? "";
  const reason = (values.reason ?? "").trim().slice(0, 300);
  if (!UUID.test(id)) return { message: say("The deposit was not found.", "জমাটি পাওয়া যায়নি।") };
  if (!reason) return { errors: { reason: say("Write why it is cancelled.", "বাতিলের কারণ লিখুন।") }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_bank_deposit", { p_id: id, p_reason: reason });
  if (error) return { message: dbMessage(error.message), values };
  revalidatePath("/bank");
  return { saved: say("The deposit has been cancelled.", "জমাটি বাতিল হয়েছে।") };
}

export async function saveBankAccount(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.approve);
  const values = formValues(formData);
  const id = (values.id ?? "").trim();
  const name = (values.name ?? "").trim();
  const hint = (values.account_hint ?? "").trim();
  const errors: Record<string, string> = {};
  if (!name) errors.name = say("Write the account's name, such as: Sonali Bank, current account.", "অ্যাকাউন্টের নাম লিখুন, যেমন: সোনালী ব্যাংক, চলতি হিসাব।");
  else if (name.length > 80) errors.name = say("The name can be at most 80 characters.", "নাম ৮০ অক্ষরের বেশি নয়।");
  if (hint.length > 40) errors.account_hint = say("At most 40 characters.", "৪০ অক্ষরের বেশি নয়।");
  if (id && !UUID.test(id)) errors.name = say("The account was not found.", "অ্যাকাউন্টটি পাওয়া যায়নি।");
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  // A new account starts switched on; an edit sends the checkbox (unticked sends nothing).
  const row = { name, account_hint: hint || null, active: id ? values.active === "on" : true };
  const { error } = id
    ? await supabase.from("bank_accounts").update(row).eq("id", id)
    : await supabase.from("bank_accounts").insert(row);
  if (error) return { message: say("It could not be saved. Please try again.", "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"), values };
  revalidatePath("/bank");
  return { saved: id ? say("The account has been updated.", "অ্যাকাউন্ট হালনাগাদ হয়েছে।") : say("The new account has been added.", "নতুন অ্যাকাউন্ট যোগ হয়েছে।") };
}

export async function saveCashBookStart(_prev: BankFormState, formData: FormData): Promise<BankFormState> {
  await requireRole(CAN.manageSettings);
  const values = formValues(formData);
  const rawDate = (values.from ?? "").trim();
  const from = rawDate ? parseDate(rawDate) : null;
  const opening = Number(toAsciiDigits(values.opening ?? "0").replace(/[৳,\s]/g, "") || "0");
  const errors: Record<string, string> = {};
  if (rawDate && !from) errors.from = say("The date is not right.", "তারিখটা ঠিক নেই।");
  else if (from && from > todayDhaka()) errors.from = say("The date cannot be in the future.", "আগামী দিনের তারিখ হবে না।");
  if (!Number.isFinite(opening) || opening < 0 || Math.abs(Math.round(opening * 100) - opening * 100) > 1e-6) errors.opening = say("Enter the amount (0 or more).", "টাকার অঙ্ক লিখুন (০ বা বেশি)।");
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_cash_book_start", { p_from: from, p_opening: from ? opening : 0 });
  if (error) return { message: dbMessage(error.message), values };
  revalidatePath("/bank");
  return { saved: say("The start of the cash account has been saved.", "নগদের হিসাবের শুরু সংরক্ষণ হয়েছে।") };
}
