// Sums for the courses page, from course_overview() rows (one per course and batch).

export type OverviewRow = {
  course_id: string | null;
  batch_id: string | null;
  students: number;
  active: number;
  fee: number;
  paid: number;
  due: number;
  overdue: number;
  collected_month: number;
};

export type Totals = Omit<OverviewRow, "course_id" | "batch_id">;

export const ZERO: Totals = { students: 0, active: 0, fee: 0, paid: 0, due: 0, overdue: 0, collected_month: 0 };

export function addUp(rows: readonly Totals[]): Totals {
  const t = { ...ZERO };
  for (const r of rows) {
    t.students += Number(r.students) || 0;
    t.active += Number(r.active) || 0;
    t.fee += Number(r.fee) || 0;
    t.paid += Number(r.paid) || 0;
    t.due += Number(r.due) || 0;
    t.overdue += Number(r.overdue) || 0;
    t.collected_month += Number(r.collected_month) || 0;
  }
  return t;
}

/** Totals per course id ("" for students with no course) and per batch id. */
export function indexOverview(rows: readonly OverviewRow[]) {
  const byCourse = new Map<string, Totals>();
  const byBatch = new Map<string, Totals>();
  const noBatch = new Map<string, Totals>();
  for (const r of rows) {
    const c = r.course_id ?? "";
    byCourse.set(c, addUp([byCourse.get(c) ?? ZERO, r]));
    if (r.batch_id) byBatch.set(r.batch_id, addUp([byBatch.get(r.batch_id) ?? ZERO, r]));
    else noBatch.set(c, addUp([noBatch.get(c) ?? ZERO, r]));
  }
  return { byCourse, byBatch, noBatch, all: addUp(rows) };
}

/** Paid share of the fee, 0-100; 0 when there is no fee yet. */
export function paidPct(t: Pick<Totals, "fee" | "paid">): number {
  if (!(t.fee > 0)) return 0;
  return Math.max(0, Math.min(100, (t.paid / t.fee) * 100));
}

/** Bar colour for a batch: red with overdue money, amber while something is owed, green when settled. */
export function batchTone(t: Pick<Totals, "due" | "overdue">): "bad" | "warn" | "ok" {
  if (t.overdue > 0) return "bad";
  if (t.due > 0) return "warn";
  return "ok";
}

/** Splits ids into chunks so a `.in()` filter keeps the URL short. */
export function chunks<T>(list: readonly T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
