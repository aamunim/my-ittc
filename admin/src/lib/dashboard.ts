// Small calculations for the dashboard and the sidebar's "today's till".

export type DayTotal = { day: string; amount: number; online: number; receipts: number };

/** Rows from staff_daily_collections, as numbers (numeric columns can arrive as strings). */
export function toDays(raw: unknown): DayTotal[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => r as Record<string, unknown>)
    .map((r) => ({ day: String(r.day ?? ""), amount: Number(r.amount ?? 0), online: Number(r.online ?? 0), receipts: Number(r.receipts ?? 0) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.day) && Number.isFinite(r.amount));
}

/**
 * Today against a usual day: today's total, and the average of the earlier days that had any
 * collection (closed days would drag the average down). ratio is null with nothing to compare.
 */
export function tillSummary(days: DayTotal[]): { today: number; yesterday: number; average: number; ratio: number | null } {
  const today = days.at(-1)?.amount ?? 0;
  const yesterday = days.at(-2)?.amount ?? 0;
  const open = days.slice(0, -1).filter((d) => d.amount > 0);
  const average = open.length ? open.reduce((s, d) => s + d.amount, 0) / open.length : 0;
  return { today, yesterday, average, ratio: average > 0 ? today / average : null };
}

/** A greeting for the hour in Dhaka. */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "শুভ সকাল";
  if (hour >= 12 && hour < 17) return "শুভ দুপুর";
  if (hour >= 17 && hour < 21) return "শুভ সন্ধ্যা";
  return "শুভ রাত্রি";
}

/** The current hour in Dhaka (UTC+6, no daylight saving). */
export function dhakaHour(now = new Date()): number {
  return (now.getUTCHours() + 6) % 24;
}

/** A round step for a chart's guide lines: 1, 2 or 5 times a power of ten, about max/2. */
export function niceStep(max: number): number {
  if (!(max > 0)) return 1;
  const raw = max / 2;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
}

/** ৳ in short form for chart labels: 1250 → "১.২৫ হা.", 142000 → "১.৪২ লা.". */
export function shortTaka(n: number): string {
  const bn = (x: number) => x.toLocaleString("bn-BD", { maximumFractionDigits: 2 });
  if (n >= 100000) return `৳${bn(Math.round(n / 1000) / 100)} লা.`;
  if (n >= 1000) return `৳${bn(Math.round(n / 10) / 100)} হা.`;
  return `৳${bn(n)}`;
}
