// Small calculations for the reports page's tiles and charts.

import { addDays } from "@/lib/money";

/** One value per day from `from` to `to`, zero where the day had nothing. */
export function fillDays<T extends { day: string }>(
  from: string,
  to: string,
  rows: T[],
  pick: (r: T) => number,
): { day: string; value: number }[] {
  const byDay = new Map(rows.map((r) => [r.day, pick(r)]));
  const out: { day: string; value: number }[] = [];
  for (let d = from; d <= to && out.length <= 400; d = addDays(d, 1)) out.push({ day: d, value: byDay.get(d) ?? 0 });
  return out;
}

/** Percent change from `before` to `now`, or null when there was nothing before. */
export function change(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / Math.abs(before)) * 100);
}

/** A round top for a chart's scale: 1, 2, 2.5 or 5 times a power of ten, at or above `max`. */
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

/** Steps of one orange, light to dark, for overdue money. */
export const HEAT = ["#fdecd9", "#f9cf9f", "#f2ad66", "#e3843a", "#bf5f1a"] as const;

/** The step for a value out of the largest one; 0 is left blank by the caller. */
export function heatStep(value: number, max: number): number {
  if (value <= 0 || max <= 0) return -1;
  return Math.min(HEAT.length - 1, Math.floor((value / max) * HEAT.length - 1e-9));
}
