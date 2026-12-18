import "server-only";
import { studentSearchFilter } from "@/lib/search";
import type { ListParams } from "@/lib/student-list";

// The filter methods used here, whatever the select; PostgREST builders have them all.
type Loose = {
  or(filter: string): Loose;
  eq(column: string, value: unknown): Loose;
  neq(column: string, value: unknown): Loose;
  is(column: string, value: null): Loose;
  gt(column: string, value: number): Loose;
};

// The page's filters on a student_list query. withStatus false: everything but the status tab,
// for the tab counts.
export function applyListFilters<T>(query: T, p: ListParams, withStatus = true): T {
  let q = query as unknown as Loose;
  const search = studentSearchFilter(p.q);
  if (search) q = q.or(search);
  if (p.course) q = q.eq("course_id", p.course);
  if (p.batch) q = q.eq("batch_id", p.batch);
  if (p.money === "due") q = q.gt("balance", 0);
  if (p.money === "overdue") q = q.eq("overdue", true);
  if (p.noPhoto) q = q.is("photo_path", null);
  if (p.noPlan) q = q.eq("has_plan", false);
  if (p.blood) q = q.eq("blood_group", p.blood);
  if (withStatus) {
    if (p.status === "") q = q.eq("status", "active");
    else if (p.status !== "all") q = q.eq("status", p.status);
  }
  return q as unknown as T;
}

export const SORT_ORDER: Record<ListParams["sort"], { column: string; ascending: boolean }> = {
  code: { column: "student_code", ascending: true },
  name: { column: "full_name", ascending: true },
  due: { column: "balance", ascending: false },
  new: { column: "admitted_on", ascending: false },
};
