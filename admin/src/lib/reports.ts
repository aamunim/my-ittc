// Date ranges for the collection report, in Asia/Dhaka days (YYYY-MM-DD).

import { addDays, parseDate } from "@/lib/money";
import { say } from "@/lib/say";

export const MAX_RANGE_DAYS = 400;

export type Preset = "today" | "yesterday" | "week" | "month" | "last_month";
export const PRESETS: Record<Preset, string> = {
  get today() {
    return say("Today", "আজ");
  },
  get yesterday() {
    return say("Yesterday", "গতকাল");
  },
  get week() {
    return say("Last 7 days", "গত ৭ দিন");
  },
  get month() {
    return say("This month", "এই মাস");
  },
  get last_month() {
    return say("Last month", "গত মাস");
  },
};

export function presetRange(p: Preset, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const first = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  switch (p) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const d = addDays(today, -1);
      return { from: d, to: d };
    }
    case "week":
      return { from: addDays(today, -6), to: today };
    case "month":
      return { from: first(y, m), to: today };
    case "last_month": {
      const start = m === 1 ? first(y - 1, 12) : first(y, m - 1);
      return { from: start, to: addDays(first(y, m), -1) };
    }
  }
}

// The range asked for in the URL, or today. A range that ends before it starts is swapped;
// one that is too long is cut to MAX_RANGE_DAYS ending on its last day.
export function readRange(fromRaw: unknown, toRaw: unknown, today: string): { from: string; to: string; cut: boolean } {
  const from = typeof fromRaw === "string" ? parseDate(fromRaw) : null;
  const to = typeof toRaw === "string" ? parseDate(toRaw) : null;
  if (!from && !to) return { from: today, to: today, cut: false };
  let a = from ?? to!;
  let b = to ?? from!;
  if (b < a) [a, b] = [b, a];
  const earliest = addDays(b, -MAX_RANGE_DAYS);
  if (a < earliest) return { from: earliest, to: b, cut: true };
  return { from: a, to: b, cut: false };
}

export function matchPreset(range: { from: string; to: string }, today: string): Preset | null {
  for (const p of Object.keys(PRESETS) as Preset[]) {
    const r = presetRange(p, today);
    if (r.from === range.from && r.to === range.to) return p;
  }
  return null;
}

// Whole days from one date to another (b - a).
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}
