import { bnNumber } from "@/lib/format";
import { parseAmount, toAsciiDigits } from "@/lib/money";
import { inBangla, plural, say } from "@/lib/say";

// Settings → Security: daily approval limits, the large-discount alert and office hours.
export type MoneyLimits = {
  refundLimit: number | null;
  cancelLimit: number | null;
  largeDiscount: number | null;
  officeStart: string; // HH:MM
  officeEnd: string;
};

/** Whole hours a day may start or end at, "08:00" … "23:00", and the day's end. */
export const OFFICE_TIMES = [...Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`), "23:59"];

/** "08:00" → "সকাল ৮:০০", "18:00" → "সন্ধ্যা ৬:০০". */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map((x) => Number.parseInt(x, 10));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  if (!inBangla()) return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  const part = h < 4 ? "রাত" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const digits = (x: string) => x.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
  return `${part} ${digits(String(h12))}:${digits(String(m).padStart(2, "0"))}`;
}

/** "08:00:00" from the database → "08:00". */
export const shortTime = (t: string) => t.slice(0, 5);

const blank = (v: string) => toAsciiDigits(v).replace(/[৳,\s]/g, "") === "";

/** The form's values, checked. Empty limits mean no limit. */
export function parseMoneyLimits(v: Record<string, string>): { limits?: MoneyLimits; errors?: Record<string, string> } {
  const errors: Record<string, string> = {};
  const refundLimit = blank(v.refund ?? "") ? null : parseAmount(v.refund ?? "");
  if (!blank(v.refund ?? "") && refundLimit === null) errors.refund = say("The amount is not right; you can also leave it empty.", "টাকার অঙ্ক ঠিক নেই, বা খালি রাখুন।");
  let cancelLimit: number | null = null;
  if (!blank(v.cancel ?? "")) {
    const s = toAsciiDigits(v.cancel ?? "").trim();
    cancelLimit = /^\d{1,4}$/.test(s) ? Number(s) : null;
    if (cancelLimit === null || cancelLimit < 1 || cancelLimit > 1000) {
      cancelLimit = null;
      errors.cancel = say("Enter a number from 1 to 1000, or leave it empty.", "১ থেকে ১০০০-এর মধ্যে একটি সংখ্যা দিন, বা খালি রাখুন।");
    }
  }
  const largeDiscount = blank(v.discount ?? "") ? null : parseAmount(v.discount ?? "");
  if (!blank(v.discount ?? "") && largeDiscount === null) errors.discount = say("The amount is not right; you can also leave it empty.", "টাকার অঙ্ক ঠিক নেই, বা খালি রাখুন।");
  const officeStart = v.start ?? "";
  const officeEnd = v.end ?? "";
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!hhmm.test(officeStart) || !hhmm.test(officeEnd) || officeStart >= officeEnd)
    errors.hours = say("Office hours must start before they end.", "অফিস শুরুর সময় শেষের আগে হবে।");
  if (Object.keys(errors).length) return { errors };
  return { limits: { refundLimit, cancelLimit, largeDiscount, officeStart, officeEnd } };
}

// ---------------------------------------------------------------------------
// The nightly check.
// ---------------------------------------------------------------------------
export type IntegrityCounts = { receipts: number; reversals: number; cash: number; guards: number; gaps: number };

export const INTEGRITY_CHECKS: { key: keyof IntegrityCounts; label: string; problem: (n: number) => string }[] = [
  { key: "receipts", get label() {
    return say("The amount of every receipt = its ledger entries", "প্রতিটি রসিদের টাকা = খাতার এন্ট্রি");
  }, problem: (n) => say(`${bnNumber(n)} ${plural(bnNumber(n), "receipt does", "receipts do")} not match`, `${bnNumber(n)}টি রসিদ মেলেনি`) },
  { key: "reversals", get label() {
    return say("Every reversed ledger entry = the original entry", "খাতার উল্টো এন্ট্রি = আসল এন্ট্রি");
  }, problem: (n) => say(`${bnNumber(n)} ${plural(bnNumber(n), "does", "do")} not match`, `${bnNumber(n)}টি মেলেনি`) },
  { key: "cash", get label() {
    return say("Cash counted at the day's end = the accounts (last 7 days)", "দিনশেষের ক্যাশ গোনা = হিসাব (গত ৭ দিন)");
  }, problem: (n) => say(`${bnNumber(n)} ${plural(bnNumber(n), "difference", "differences")}`, `${bnNumber(n)}টি পার্থক্য`) },
  { key: "guards", get label() {
    return say("The guard against changing the ledger and receipts is on", "খাতা আর রসিদ বদল ঠেকানোর পাহারা চালু");
  }, problem: (n) => say(`${bnNumber(n)} found turned off`, `${bnNumber(n)}টি বন্ধ পাওয়া গেছে`) },
  { key: "gaps", get label() {
    return say("No gaps in the receipt numbers", "রসিদ নম্বরে কোনো ফাঁক নেই");
  }, problem: (n) => say(`Numbers are missing in ${bnNumber(n)} ${plural(bnNumber(n), "place", "places")}`, `${bnNumber(n)} জায়গায় নম্বর বাদ পড়েছে`) },
];

export function integrityCounts(raw: unknown): IntegrityCounts {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : 0);
  return { receipts: n("receipts"), reversals: n("reversals"), cash: n("cash"), guards: n("guards"), gaps: n("gaps") };
}

export type IntegrityProblem =
  | { check: "receipts"; receipt_id: string; receipt_no: string; student_id: string; expected: number; found: number }
  | { check: "reversals"; entry_id: string; student_id: string }
  | {
      check: "cash";
      closing_id: string;
      staff_id: string;
      day: string;
      difference: number;
      cash_in: number;
      cash_out: number;
      cash_in_now: number;
      cash_out_now: number;
    }
  | { check: "guards"; trigger: string }
  | { check: "gaps"; series_id: string; year: number; from_no: string; to_no: string };

export function integrityProblems(raw: unknown): IntegrityProblem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (p): p is IntegrityProblem =>
      !!p && typeof p === "object" && ["receipts", "reversals", "cash", "guards", "gaps"].includes((p as { check?: string }).check ?? ""),
  );
}

// ---------------------------------------------------------------------------
// Red flags on the dashboard.
// ---------------------------------------------------------------------------
export type SuspiciousActivity = {
  off_hours: { id: string; receipt_no: string; amount: number; received_at: string; staff_name: string }[];
  many_cancels: { requested_by: string; staff_name: string; count: number; first_at: string }[];
  big_discounts: { id: string; student_id: string; student_name: string; amount: number; created_at: string }[];
  integrity: { run_at: string; counts: unknown } | null;
};

export function suspiciousActivity(raw: unknown): SuspiciousActivity {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = <T,>(k: string) => (Array.isArray(o[k]) ? (o[k] as T[]) : []);
  const integrity = o.integrity && typeof o.integrity === "object" ? (o.integrity as SuspiciousActivity["integrity"]) : null;
  return {
    off_hours: list("off_hours"),
    many_cancels: list("many_cancels"),
    big_discounts: list("big_discounts"),
    integrity,
  };
}

export function flagCount(s: SuspiciousActivity): number {
  return s.off_hours.length + s.many_cancels.length + s.big_discounts.length + (s.integrity ? 1 : 0);
}
