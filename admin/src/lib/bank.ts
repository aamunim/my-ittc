// The bank deposit page: reading its form and its date range.
import { bnNumber } from "@/lib/format";
import { addDays, parseAmount, parseDate } from "@/lib/money";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How far back a deposit may be dated; the database allows the same. */
export const DEPOSIT_MAX_DAYS_BACK = 31;

export type DepositInput = { accountId: string; date: string; amount: number; slipNo: string; note: string; requestId: string };

export function readDepositForm(
  v: Record<string, string>,
  today: string,
): { ok: true; input: DepositInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const accountId = (v.account ?? "").trim();
  if (!UUID.test(accountId)) errors.account = say("Choose the account it was deposited in.", "কোন অ্যাকাউন্টে জমা হলো, বেছে নিন।");
  const date = parseDate(v.date ?? "");
  if (!date) errors.date = say("Enter the date.", "তারিখ দিন।");
  else if (date > today) errors.date = say("The date cannot be in the future.", "আগামী দিনের তারিখ হবে না।");
  else if (date < addDays(today, -DEPOSIT_MAX_DAYS_BACK)) errors.date = say(`A deposit from more than ${bnNumber(DEPOSIT_MAX_DAYS_BACK)} days ago cannot be entered.`, `${bnNumber(DEPOSIT_MAX_DAYS_BACK)} দিনের বেশি আগের জমা লেখা যায় না।`);
  const amount = parseAmount(v.amount ?? "");
  if (amount === null) errors.amount = say("Enter the amount.", "টাকার অঙ্ক লিখুন।");
  const slipNo = (v.slip_no ?? "").trim();
  if (slipNo.length > 60) errors.slip_no = say("The slip number can be at most 60 characters.", "স্লিপ নম্বর ৬০ অক্ষরের বেশি নয়।");
  const note = (v.note ?? "").trim();
  if (note.length > 300) errors.note = say("The note can be at most 300 characters.", "নোট ৩০০ অক্ষরের বেশি নয়।");
  const requestId = (v.request_id ?? "").trim();
  if (!UUID.test(requestId)) errors.amount ??= say("Open the page again and retry.", "পাতাটি আবার খুলে চেষ্টা করুন।");
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, input: { accountId, date: date!, amount: amount!, slipNo, note, requestId } };
}

/** The cash book's days: from..to from the address bar, by default the last 14 days. */
export function readBankRange(sp: Record<string, string | string[] | undefined>, today: string): { from: string; to: string } {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  let to = parseDate(one("to")) ?? today;
  if (to > today) to = today;
  let from = parseDate(one("from")) ?? addDays(to, -13);
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -400)) from = addDays(to, -400);
  return { from, to };
}

export type CashDay = { day: string; cash_in: number; cash_out: number; deposited: number; in_hand: number };

/**
 * How long the cash has sat undeposited: the days since the last day with a deposit, or null
 * when the cash in hand is nothing (or less).
 */
export function daysSinceDeposit(lastDepositDate: string | null, inHand: number, today: string): number | null {
  if (inHand <= 0 || !lastDepositDate) return null;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastDepositDate}T00:00:00Z`)) / 86_400_000);
}
