// Bringing students already on a fee plan up to its latest version: the options, the reasons an
// installment is left alone, and the preview's figures. Pure functions, tested without a database.

import { bnNumber, taka } from "./format";
import { plural, say } from "@/lib/say";

export const UPDATE_MODES = {
  get untouched() {
    return say("Only future instalments on which nothing has been paid yet", "শুধু ভবিষ্যতের কিস্তি, যেখানে এখনো কিছুই দেওয়া হয়নি");
  },
  get partial() {
    return say("Partly paid instalments too (never below what has been paid)", "আংশিক দেওয়া কিস্তিও (যা দেওয়া হয়েছে তার নিচে নামবে না)");
  },
} as const;
export type UpdateMode = keyof typeof UPDATE_MODES;

export function updateMode(v: string): UpdateMode {
  return v === "partial" ? "partial" : "untouched";
}

// Why an installment (or a whole student) is left alone.
export const SKIP_REASONS: Record<string, string> = {
  get past_due() {
    return say("The due date has passed", "শেষ তারিখ পার হয়ে গেছে");
  },
  get paid() {
    return say("Something has been paid or discounted", "টাকা বা ছাড় দেওয়া হয়েছে");
  },
  get late_fee() {
    return say("A late fee has been added", "বিলম্ব ফি বসেছে");
  },
  get settled() {
    return say("It would fall below what has been paid", "যা দেওয়া হয়েছে তার চেয়ে কমে যেত");
  },
  get inactive() {
    return say("Not an active student", "চলমান স্টুডেন্ট নন");
  },
};

export function skipReason(v: string | null): string {
  if (!v) return "";
  return Object.hasOwn(SKIP_REASONS, v) ? SKIP_REASONS[v] : v;
}

export type PreviewStudent = {
  student_id: string;
  student_code: string;
  full_name: string;
  changes: number;
  amount_change: number | string;
  skipped: number;
  reason: string | null;
};

export function previewTotals(rows: PreviewStudent[]): { students: number; installments: number; change: number; left: number } {
  const changing = rows.filter((r) => r.changes > 0);
  return {
    students: changing.length,
    installments: changing.reduce((s, r) => s + r.changes, 0),
    change: changing.reduce((s, r) => s + Number(r.amount_change), 0),
    left: rows.filter((r) => r.skipped > 0).length,
  };
}

// "+৳৮০০", "−৳২০০", "৳০".
export function changeText(n: number): string {
  if (Math.abs(n) < 0.005) return taka(0);
  return n > 0 ? `+${taka(n)}` : `−${taka(-n)}`;
}

// The answer after an update, in one line.
export function updateDoneText(r: { students?: number; installments?: number; amount_change?: number | string }): string {
  const students = r.students ?? 0;
  if (students === 0) return say("There was nothing to change.", "কিছু বদলানোর ছিল না।");
  return say(`${bnNumber(r.installments ?? 0)} ${plural(bnNumber(r.installments ?? 0), "instalment", "instalments")} of ${bnNumber(students)} ${plural(bnNumber(students), "student", "students")} updated; total due ${changeText(Number(r.amount_change ?? 0))}.`, `${bnNumber(students)} জনের ${bnNumber(r.installments ?? 0)}টি কিস্তি হালনাগাদ হয়েছে; মোট বাকি ${changeText(Number(r.amount_change ?? 0))}।`);
}
