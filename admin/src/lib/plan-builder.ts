import { rowTotal, type DueMode, type PlanDraft, type PlanRow } from "@/lib/fee-plan";
import { addDays, parseAmount, parseDate, parseDays } from "@/lib/money";

// Helpers for the plan editor: fill a plan from a total ("quick build"), show the dates a
// student admitted today would get, and warn about likely mistakes before saving.

export const EVERY = { "15d": "১৫ দিন পর পর", "1m": "১ মাস পর পর", "2m": "২ মাস পর পর", "3m": "৩ মাস পর পর" } as const;
export type Every = keyof typeof EVERY;
export const ROUNDS = [100, 10, 1] as const;
export type Round = (typeof ROUNDS)[number];
export const MAX_BUILD = 24;

// A date some whole months later; a day the month lacks becomes its last day (31 Jan + 1 → 28/29 Feb).
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

// `total` split into `count` parts, each a multiple of `round` and the last taking what is left
// over. If parts that round would be zero, it splits to the taka (then to the poisha) instead.
export function splitTotal(total: number, count: number, round: Round): number[] {
  if (!(total > 0) || !Number.isInteger(count) || count < 1) return [];
  const paisa = Math.round(total * 100);
  for (const step of [round * 100, 100, 1]) {
    const part = Math.floor(paisa / count / step) * step;
    if (part <= 0) continue;
    const parts = Array.from({ length: count }, () => part);
    parts[count - 1] = paisa - part * (count - 1);
    return parts.map((p) => p / 100);
  }
  return [];
}

// An amount as the editor's cells hold it: plain digits, poisha only if any.
export function amountText(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export type BuildInput = {
  mode: DueMode;
  count: number;
  every: Every;
  start: string; // the first installment's date, for fixed dates
  total: number;
  totalHead: string;
  firstHead: string; // "" for none
  firstAmount: number; // added to the first installment only
  round: Round;
};

// Installment rows for a plan: the total spread over `count` installments, `every` apart from
// the admission day (or from the first date), and an extra amount on the first one.
export function buildRows(x: BuildInput): PlanRow[] | null {
  if (!Number.isInteger(x.count) || x.count < 1 || x.count > MAX_BUILD) return null;
  if (!x.totalHead || !(x.total > 0)) return null;
  if (x.mode === "date" && !parseDate(x.start)) return null;
  const parts = splitTotal(x.total, x.count, x.round);
  if (parts.length !== x.count) return null;
  const extra = x.firstHead && x.firstAmount > 0 ? x.firstAmount : 0;
  return parts.map((amount, i) => {
    const amounts: Record<string, string> = {};
    if (extra && i === 0 && x.firstHead !== x.totalHead) amounts[x.firstHead] = amountText(extra);
    amounts[x.totalHead] = amountText(i === 0 && x.firstHead === x.totalHead ? amount + extra : amount);
    return { label: x.mode === "offset" && i === 0 ? "ভর্তির সময়" : `কিস্তি ${toBn(i + 1)}`, due: dueFor(x, i), amounts };
  });
}

function dueFor(x: BuildInput, i: number): string {
  if (x.mode === "offset") {
    const days = { "15d": 15, "1m": 30, "2m": 60, "3m": 90 }[x.every];
    return String(Math.min(3650, days * i));
  }
  if (x.every === "15d") return addDays(x.start, 15 * i);
  return addMonths(x.start, { "1m": 1, "2m": 2, "3m": 3 }[x.every] * i);
}

function toBn(n: number): string {
  return String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
}

// Each installment's date for a student admitted (or given the plan) on `start`, and its total.
// The date is null where the row's day or date cannot be read.
export function previewDates(draft: PlanDraft, start: string) {
  return draft.rows.map((r) => {
    let date: string | null;
    if (draft.mode === "offset") {
      const d = parseDays(r.due);
      date = d === null ? null : addDays(start, d);
    } else date = parseDate(r.due);
    return { label: r.label.trim() || "—", date, total: rowTotal(r, draft.heads) };
  });
}

// Likely mistakes, shown while typing; saving still runs the full check.
export function planWarnings(draft: PlanDraft, today: string): string[] {
  const out: string[] = [];
  const dates = previewDates(draft, today);
  for (let i = 1; i < dates.length; i++) {
    const a = dates[i - 1].date;
    const b = dates[i].date;
    if (a && b && b < a) out.push(`কিস্তি ${toBn(i + 1)}-এর তারিখ আগের কিস্তির আগে পড়েছে।`);
    else if (a && b && a === b) out.push(`কিস্তি ${toBn(i)} আর ${toBn(i + 1)}-এর তারিখ একই।`);
  }
  if (draft.mode === "date") {
    const past = dates.filter((d) => d.date && d.date < today).length;
    if (past > 0) out.push(`${toBn(past)}টি কিস্তির তারিখ পার হয়ে গেছে: এখন কাউকে দিলে শুরু থেকেই মেয়াদোত্তীর্ণ হবে।`);
  }
  draft.rows.forEach((r, i) => {
    if (dates[i].date === null)
      out.push(draft.mode === "offset" ? `কিস্তি ${toBn(i + 1)}: ভর্তির কত দিন পর, তা লিখুন।` : `কিস্তি ${toBn(i + 1)}-এর তারিখ দিন।`);
    const typed = draft.heads.some((h) => (r.amounts[h] ?? "").trim() !== "");
    if (!typed) out.push(`কিস্তি ${toBn(i + 1)}-এ কোনো টাকা নেই।`);
    else if (draft.heads.some((h) => (r.amounts[h] ?? "").trim() !== "" && parseAmount(r.amounts[h]) === null))
      out.push(`কিস্তি ${toBn(i + 1)}-এ টাকার ঘরে ভুল লেখা আছে।`);
  });
  return out;
}
