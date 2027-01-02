import { say } from "@/lib/say";

// The fee set-up page: its tabs, and the figures and warnings its overview shows. Pure
// functions over rows the page has loaded, so they can be tested without a database.

export const FEE_TABS = {
  get overview() {
    return say("Overview", "সারসংক্ষেপ");
  },
  get plans() {
    return say("Plans", "প্ল্যান");
  },
  get heads() {
    return say("Fee heads", "ফি হেড");
  },
  get rules() {
    return say("Discount rules", "ছাড়ের নিয়ম");
  },
  get late() {
    return say("Late fee", "বিলম্ব ফি");
  },
  get services() {
    return say("Services", "সেবা ও দাম");
  },
  get assign() {
    return say("Give plans", "প্ল্যান প্রয়োগ");
  },
} as const;
export type FeeTab = keyof typeof FEE_TABS;

// The tab to show: the one asked for, or after a save the tab of what was saved.
export function feeTab(tab: string, done: string): FeeTab {
  if (Object.hasOwn(FEE_TABS, tab)) return tab as FeeTab;
  if (done === "head" || done === "order") return "heads";
  if (done === "assign") return "assign";
  if (done === "rule") return "rules";
  if (done === "plan" || done === "draft") return "plans";
  return "overview";
}

export const PLAN_STATUSES = { get active() {
    return say("Active", "চালু");
  }, get draft() {
    return say("Draft", "খসড়া");
  }, get off() {
    return say("Off", "বন্ধ");
  }, get all() {
    return say("All", "সব");
  } } as const;
export type PlanStatus = keyof typeof PLAN_STATUSES;

// A plan never switched on is a draft; one switched on once and then off is "off".
export function planState(p: { active: boolean; activated_at: string | null }): "active" | "draft" | "off" {
  return p.active ? "active" : p.activated_at ? "off" : "draft";
}

export function planStatus(v: string): PlanStatus {
  return Object.hasOwn(PLAN_STATUSES, v) ? (v as PlanStatus) : "active";
}

// Paid as a whole percent of billed; null when nothing was billed.
export function collectedPercent(billed: number, paid: number): number | null {
  if (!(billed > 0)) return null;
  return Math.max(0, Math.min(100, Math.round((paid / billed) * 100)));
}

export type PlanStep = {
  seq: number;
  label: string;
  due_offset_days: number | null;
  due_on: string | null;
  amount: number;
};

// A plan's installments in order, each with its share of the plan's total (percent of the bar
// it takes up). A step is never drawn thinner than `min` percent, so a small one stays visible.
export function planTimeline(steps: PlanStep[], min = 6): (PlanStep & { share: number })[] {
  const sorted = [...steps].sort((a, b) => a.seq - b.seq);
  const total = sorted.reduce((s, x) => s + Math.max(0, x.amount), 0);
  if (sorted.length === 0) return [];
  return sorted.map((x) => ({
    ...x,
    share: total > 0 ? Math.max(min, (Math.max(0, x.amount) / total) * 100) : 100 / sorted.length,
  }));
}

export type PlanCourseRow = { id: string; active: boolean; course_id: string; course: string };
export type PlanStatsRow = { fee_plan_id: string; billed: number; paid: number; balance: number; overdue: number; students: number };

// Billed and paid per course, over all of its plans (switched off ones too: their students still owe).
export function courseCollection(plans: PlanCourseRow[], stats: PlanStatsRow[]) {
  const byPlan = new Map(stats.map((s) => [s.fee_plan_id, s]));
  const out = new Map<string, { course: string; billed: number; paid: number; students: number }>();
  for (const p of plans) {
    const s = byPlan.get(p.id);
    if (!s) continue;
    const row = out.get(p.course_id) ?? { course: p.course, billed: 0, paid: 0, students: 0 };
    row.billed += Number(s.billed);
    row.paid += Number(s.paid);
    row.students += Number(s.students);
    out.set(p.course_id, row);
  }
  return [...out.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => b.billed - a.billed);
}

export type GapRow = { student_id: string; student_code: string; full_name: string; course_id: string | null; gap: string };

// Students without a plan, grouped by course (largest group first), and students whose plan
// belongs to another course.
export function groupGaps(gaps: GapRow[], courseName: Map<string, string>) {
  const noPlan = new Map<string, GapRow[]>();
  const otherCourse: GapRow[] = [];
  for (const g of gaps) {
    if (g.gap === "other_course") otherCourse.push(g);
    else if (g.gap === "no_plan" && g.course_id) noPlan.set(g.course_id, [...(noPlan.get(g.course_id) ?? []), g]);
  }
  return {
    noPlan: [...noPlan.entries()]
      .map(([courseId, students]) => ({ courseId, course: courseName.get(courseId) ?? "?", students }))
      .sort((a, b) => b.students.length - a.students.length),
    otherCourse,
  };
}

// Switched-on plans with a fixed date already gone: given to someone now, that installment is
// overdue from the first day. One entry per plan, naming its latest past installment.
export function staleFixedPlans(
  plans: { id: string; name: string; active: boolean }[],
  steps: { fee_plan_id: string; label: string; due_on: string | null }[],
  today: string,
) {
  const active = new Map(plans.filter((p) => p.active).map((p) => [p.id, p.name]));
  const out = new Map<string, { id: string; name: string; label: string; due_on: string; count: number }>();
  for (const s of steps) {
    if (!s.due_on || s.due_on >= today || !active.has(s.fee_plan_id)) continue;
    const cur = out.get(s.fee_plan_id);
    if (!cur) out.set(s.fee_plan_id, { id: s.fee_plan_id, name: active.get(s.fee_plan_id)!, label: s.label, due_on: s.due_on, count: 1 });
    else {
      cur.count += 1;
      if (s.due_on > cur.due_on) Object.assign(cur, { label: s.label, due_on: s.due_on });
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Switched-on courses that have no switched-on plan.
export function coursesWithoutPlan(courses: { id: string; name: string; active: boolean }[], plans: PlanCourseRow[]) {
  const covered = new Set(plans.filter((p) => p.active).map((p) => p.course_id));
  return courses.filter((c) => c.active && !covered.has(c.id));
}
