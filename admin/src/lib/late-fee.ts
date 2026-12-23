// Late fees on the fee set-up page: the settings form's checks, the example dates it shows, and
// the figures of tonight's preview. Pure functions, so they can be tested without a database.

import { parseAmount, parseDays, toAsciiDigits } from "./money";
import { say } from "@/lib/say";

export type LateFeeSettings = {
  late_fee_enabled: boolean;
  late_fee_amount: number;
  late_fee_grace_days: number;
  late_fee_tier2_amount: number | null;
  late_fee_tier2_days: number | null;
};

export type LateFeeInput = { on: boolean; amount: string; days: string; tier2: boolean; tier2Amount: string; tier2Days: string };
export type LateFeeErrors = Partial<Record<"amount" | "days" | "tier2Amount" | "tier2Days", string>>;

// An amount box that may be left empty or 0 (only when switched off).
function amountOrZero(raw: string): number | null {
  const s = toAsciiDigits(raw).replace(/[৳,\s]/g, "");
  return s === "" || /^0+(\.0{1,2})?$/.test(s) ? 0 : parseAmount(raw);
}

export function checkLateFee(input: LateFeeInput): { ok: true; value: LateFeeSettings } | { ok: false; errors: LateFeeErrors } {
  const errors: LateFeeErrors = {};
  const amount = amountOrZero(input.amount);
  if (amount === null) errors.amount = say("Enter the amount correctly.", "টাকার পরিমাণ ঠিকমতো লিখুন।");
  else if (input.on && amount <= 0) errors.amount = say("Enter an amount to turn on late fees.", "বিলম্ব ফি চালু করতে পরিমাণ দিন।");
  const days = input.days.trim() === "" ? 0 : parseDays(input.days);
  if (days === null || days > 365) errors.days = say("0 to 365 days.", "০ থেকে ৩৬৫ দিন।");

  let tier2Amount: number | null = null;
  let tier2Days: number | null = null;
  if (input.tier2) {
    tier2Amount = parseAmount(input.tier2Amount);
    if (tier2Amount === null) errors.tier2Amount = say("Enter the amount of the second step.", "দ্বিতীয় ধাপের টাকা লিখুন।");
    tier2Days = parseDays(input.tier2Days);
    if (tier2Days === null || tier2Days < 1 || tier2Days > 365) errors.tier2Days = say("1 to 365 days.", "১ থেকে ৩৬৫ দিন।");
    else if (days !== null && tier2Days <= days) errors.tier2Days = say("It must be more than the days of the first step.", "প্রথম ধাপের দিনের চেয়ে বেশি হতে হবে।");
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      late_fee_enabled: input.on,
      late_fee_amount: amount ?? 0,
      late_fee_grace_days: days ?? 0,
      late_fee_tier2_amount: tier2Amount,
      late_fee_tier2_days: tier2Days,
    },
  };
}

// The first night an installment due on `dueOn` gets the step: still owing `days` days later.
export function lateFeeExample(dueOn: string, days: number): string {
  const d = new Date(`${dueOn}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days + 1);
  return d.toISOString().slice(0, 10);
}

export const EXEMPT_KINDS = { get student() {
    return say("Student", "স্টুডেন্ট");
  }, get plan() {
    return say("Plan", "প্ল্যান");
  }, get course() {
    return say("Course", "কোর্স");
  }, get rule() {
    return say("Discount rule", "ছাড়ের নিয়ম");
  } } as const;
export type ExemptKind = keyof typeof EXEMPT_KINDS;

export function exemptKind(v: string | null | undefined): ExemptKind | null {
  return v && Object.hasOwn(EXEMPT_KINDS, v) ? (v as ExemptKind) : null;
}

export type PreviewRow = { student_id: string; amount: number | string; exempt: string | null };

// Tonight in short: charged (students, steps, amount) and skipped for an exemption.
export function previewSummary(rows: PreviewRow[]): {
  students: number;
  steps: number;
  amount: number;
  skipped: number;
  skippedStudents: number;
} {
  const charged = rows.filter((r) => !r.exempt);
  const skipped = rows.filter((r) => r.exempt);
  return {
    students: new Set(charged.map((r) => r.student_id)).size,
    steps: charged.length,
    amount: charged.reduce((s, r) => s + Number(r.amount), 0),
    skipped: skipped.length,
    skippedStudents: new Set(skipped.map((r) => r.student_id)).size,
  };
}
