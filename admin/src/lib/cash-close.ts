// The day-end cash count: notes in the drawer, what they add up to, and how that compares with
// what should be there. close_cash in the database checks and works out the same again.
import { toAsciiDigits } from "@/lib/money";

export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

export type CashNotes = Partial<Record<`${(typeof DENOMINATIONS)[number]}` | "loose", number>>;

// A count of notes: whole, 0–100000, English or Bangla digits; blank is 0. null if not a count.
export function parseCount(raw: string): number | null {
  const s = toAsciiDigits(raw).trim();
  if (s === "") return 0;
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n <= 100000 ? n : null;
}

// Loose money counted as a sum (coins, torn notes): up to two decimals; blank is 0.
export function parseLoose(raw: string): number | null {
  const s = toAsciiDigits(raw).replace(/[৳,\s]/g, "");
  if (s === "") return 0;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

export function notesTotal(notes: CashNotes): number {
  let t = 0;
  for (const d of DENOMINATIONS) t += d * (notes[`${d}`] ?? 0);
  return Math.round((t + (notes.loose ?? 0)) * 100) / 100;
}

// Only what was counted, so the saved row stays short.
export function cleanNotes(notes: CashNotes): CashNotes {
  const out: CashNotes = {};
  for (const [k, v] of Object.entries(notes) as [keyof CashNotes, number][]) if (v) out[k] = v;
  return out;
}

export type Verdict = { tone: "ok" | "short" | "over"; amount: number };

export function verdict(counted: number, expected: number): Verdict {
  const d = Math.round((counted - expected) * 100) / 100;
  return d === 0 ? { tone: "ok", amount: 0 } : d < 0 ? { tone: "short", amount: -d } : { tone: "over", amount: d };
}
