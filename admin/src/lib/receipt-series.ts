import { toAsciiDigits } from "@/lib/money";
import { say } from "@/lib/say";

// Receipt number series: how a number looks, and the form that starts a new series.
// The database (public._format_receipt_no, start_receipt_series) applies the same rules.

export const SERIES_PREFIX = /^[A-Z0-9]{0,12}$/;
export const MAX_START = 999_999_999;

/** PREFIX-YEAR-000123 for a series that restarts each year, PREFIX-50001 otherwise. */
export function formatReceiptNo(prefix: string, yearly: boolean, year: number, no: number): string {
  const head = prefix ? `${prefix}-` : "";
  return yearly ? `${head}${year}-${String(no).padStart(6, "0")}` : `${head}${no}`;
}

export type SeriesInput = { prefix: string; start: string; yearly: boolean; note: string };
export type SeriesValue = { prefix: string; start: number; yearly: boolean; note: string };

export function checkSeries(input: SeriesInput):
  | { ok: true; value: SeriesValue }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const prefix = input.prefix.trim().toUpperCase();
  if (!SERIES_PREFIX.test(prefix)) errors.prefix = say("Only English letters and digits, up to 12. Leave it empty for a number alone.", "শুধু ইংরেজি অক্ষর আর সংখ্যা, ১২টা পর্যন্ত। ফাঁকা রাখলে শুধু সংখ্যা।");
  const raw = toAsciiDigits(input.start).replace(/[,\s]/g, "");
  const start = /^\d{1,9}$/.test(raw) ? Number(raw) : NaN;
  if (!(start >= 1 && start <= MAX_START)) errors.start = say("Enter a number from 1 to 999999999.", "১ থেকে ৯৯৯৯৯৯৯৯৯-এর মধ্যে একটা সংখ্যা লিখুন।");
  const note = input.note.trim().replace(/\s+/g, " ").slice(0, 200);
  if (!note) errors.note = say("Write why there is a new series, such as: a new receipt book.", "কেন নতুন সিরিজ, তা লিখুন। যেমন: নতুন রসিদ বই শুরু।");
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { prefix, start, yearly: input.yearly, note } };
}

/** "highest=50003" in the database's refusal: the number the new start must be above. */
export function highestFromError(message: string): number | null {
  const m = /highest=(\d+)/.exec(message);
  return m ? Number(m[1]) : null;
}

export type SeriesYear = {
  series_id: string;
  prefix: string;
  yearly_reset: boolean;
  start_no: number;
  note: string | null;
  started_at: string;
  started_by: string | null;
  closed_at: string | null;
  year: number;
  first_no: number;
  last_no: number;
  first_text: string;
  last_text: string;
  issued: number;
  cancelled: number;
  live_amount: number;
  cancelled_amount: number;
  missing: number;
};

export type SeriesRow = {
  id: string;
  prefix: string;
  yearly_reset: boolean;
  start_no: number;
  start_year: number;
  note: string | null;
  started_at: string;
  started_by: string | null;
  closed_at: string | null;
  closed_by: string | null;
};

export type Series = SeriesRow & { years: SeriesYear[] };

/** Each series with its years from the overview (newest year first); the open one first. */
export function groupSeries(series: SeriesRow[], years: SeriesYear[]): Series[] {
  return series
    .map((s) => ({ ...s, years: years.filter((y) => y.series_id === s.id).sort((a, b) => b.year - a.year) }))
    .sort((a, b) => (a.closed_at ? 1 : 0) - (b.closed_at ? 1 : 0) || b.started_at.localeCompare(a.started_at));
}

/** The number the next receipt of this series gets in this (Dhaka) year. */
export function nextReceiptNo(s: Series, year: number): string {
  const key = s.yearly_reset ? year : 0;
  const row = s.years.find((y) => y.year === key);
  const first = !s.yearly_reset || year === s.start_year ? s.start_no : 1;
  return formatReceiptNo(s.prefix, s.yearly_reset, year, row ? row.last_no + 1 : first);
}

/** "ITTC · প্রতি বছর নতুন" — a short name for a series. */
export function seriesLabel(prefix: string, yearly: boolean): string {
  return `${prefix || say("Number only", "শুধু সংখ্যা")} · ${yearly ? say("New every year", "প্রতি বছর নতুন") : say("Goes on", "চলতে থাকবে")}`;
}

export const REGISTER_PAGE = 100;

/** The serial numbers a register page shows: whole blocks of the series, so gaps stay in place. */
export function registerRange(first: number, last: number, page: number): { from: number; to: number; pages: number } {
  const pages = Math.max(1, Math.ceil((last - first + 1) / REGISTER_PAGE));
  const p = Math.min(Math.max(1, page), pages);
  const from = first + (p - 1) * REGISTER_PAGE;
  return { from, to: Math.min(last, from + REGISTER_PAGE - 1), pages };
}

export type RegisterItem<R> = { kind: "receipt"; row: R } | { kind: "gap"; from: number; to: number };

/** Receipts in number order with the missing numbers between them (clipped to the page). */
export function withGaps<R extends { serial_no: number }>(
  rows: R[],
  gaps: { from_no: number; to_no: number }[],
  range: { from: number; to: number },
): RegisterItem<R>[] {
  const at = (i: RegisterItem<R>) => (i.kind === "receipt" ? i.row.serial_no : i.from);
  const items: RegisterItem<R>[] = [
    ...rows.map((row) => ({ kind: "receipt" as const, row })),
    ...gaps
      .filter((g) => g.to_no >= range.from && g.from_no <= range.to)
      .map((g) => ({ kind: "gap" as const, from: Math.max(g.from_no, range.from), to: Math.min(g.to_no, range.to) })),
  ];
  return items.sort((a, b) => at(a) - at(b));
}
