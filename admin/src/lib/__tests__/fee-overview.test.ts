import { describe, expect, it } from "vitest";
import {
  collectedPercent,
  courseCollection,
  coursesWithoutPlan,
  feeTab,
  groupGaps,
  planState,
  planStatus,
  planTimeline,
  staleFixedPlans,
} from "@/lib/fee-overview";

describe("feeTab", () => {
  it("takes a known tab, else follows what was saved", () => {
    expect(feeTab("heads", "")).toBe("heads");
    expect(feeTab("", "head")).toBe("heads");
    expect(feeTab("", "plan")).toBe("plans");
    expect(feeTab("x", "")).toBe("overview");
    expect(feeTab("constructor", "")).toBe("overview");
    expect(planStatus("off")).toBe("off");
    expect(planStatus("toString")).toBe("active");
    expect(feeTab("", "draft")).toBe("plans");
    expect(feeTab("", "order")).toBe("heads");
    expect(feeTab("assign", "")).toBe("assign");
    expect(feeTab("", "rule")).toBe("rules");
    expect(planState({ active: true, activated_at: null })).toBe("active");
    expect(planState({ active: false, activated_at: null })).toBe("draft");
    expect(planState({ active: false, activated_at: "2026-12-01T00:00:00Z" })).toBe("off");
  });
});

describe("collectedPercent", () => {
  it("rounds and clamps", () => {
    expect(collectedPercent(0, 0)).toBeNull();
    expect(collectedPercent(3000, 1000)).toBe(33);
    expect(collectedPercent(100, 150)).toBe(100);
    expect(collectedPercent(100, -5)).toBe(0);
  });
});

describe("planTimeline", () => {
  const step = (seq: number, amount: number) => ({ seq, label: `k${seq}`, due_offset_days: 0, due_on: null, amount });
  it("orders steps and shares the bar by amount, with a floor", () => {
    const t = planTimeline([step(2, 1000), step(1, 9000), step(3, 0)]);
    expect(t.map((x) => x.seq)).toEqual([1, 2, 3]);
    expect(t[0].share).toBe(90);
    expect(t[1].share).toBe(10);
    expect(t[2].share).toBe(6);
  });
  it("splits evenly with no amounts, and is empty with no steps", () => {
    expect(planTimeline([step(1, 0), step(2, 0)]).map((x) => x.share)).toEqual([50, 50]);
    expect(planTimeline([])).toEqual([]);
  });
});

describe("courseCollection", () => {
  it("adds plans up per course, largest first", () => {
    const plans = [
      { id: "p1", active: true, course_id: "c1", course: "A" },
      { id: "p2", active: false, course_id: "c1", course: "A" },
      { id: "p3", active: true, course_id: "c2", course: "B" },
      { id: "p4", active: true, course_id: "c3", course: "C" },
    ];
    const stats = [
      { fee_plan_id: "p1", billed: 100, paid: 50, balance: 50, overdue: 0, students: 1 },
      { fee_plan_id: "p2", billed: 200, paid: 200, balance: 0, overdue: 0, students: 2 },
      { fee_plan_id: "p3", billed: 500, paid: 0, balance: 500, overdue: 500, students: 3 },
    ];
    expect(courseCollection(plans, stats)).toEqual([
      { id: "c2", course: "B", billed: 500, paid: 0, students: 3 },
      { id: "c1", course: "A", billed: 300, paid: 250, students: 3 },
    ]);
  });
});

describe("groupGaps", () => {
  it("groups students without a plan by course", () => {
    const g = (id: string, course: string | null, gap: string) => ({
      student_id: id,
      student_code: id,
      full_name: id,
      course_id: course,
      gap,
    });
    const out = groupGaps(
      [g("s1", "c1", "no_plan"), g("s2", "c2", "no_plan"), g("s3", "c2", "no_plan"), g("s4", "c1", "other_course")],
      new Map([["c2", "B"]]),
    );
    expect(out.noPlan.map((x) => [x.course, x.students.length])).toEqual([
      ["B", 2],
      ["?", 1],
    ]);
    expect(out.otherCourse.map((x) => x.student_id)).toEqual(["s4"]);
  });
});

describe("staleFixedPlans", () => {
  it("names switched-on plans whose fixed dates are past", () => {
    const plans = [
      { id: "p1", name: "Z", active: true },
      { id: "p2", name: "A", active: true },
      { id: "p3", name: "Off", active: false },
    ];
    const steps = [
      { fee_plan_id: "p1", label: "k1", due_on: "2026-01-10" },
      { fee_plan_id: "p1", label: "k2", due_on: "2026-03-10" },
      { fee_plan_id: "p1", label: "k3", due_on: "2027-01-10" },
      { fee_plan_id: "p2", label: "x", due_on: null },
      { fee_plan_id: "p3", label: "y", due_on: "2026-01-01" },
    ];
    expect(staleFixedPlans(plans, steps, "2026-12-16")).toEqual([{ id: "p1", name: "Z", label: "k2", due_on: "2026-03-10", count: 2 }]);
  });
});

describe("coursesWithoutPlan", () => {
  it("lists switched-on courses with no switched-on plan", () => {
    const courses = [
      { id: "c1", name: "A", active: true },
      { id: "c2", name: "B", active: true },
      { id: "c3", name: "C", active: false },
    ];
    const plans = [
      { id: "p1", active: true, course_id: "c1", course: "A" },
      { id: "p2", active: false, course_id: "c2", course: "B" },
    ];
    expect(coursesWithoutPlan(courses, plans).map((c) => c.id)).toEqual(["c2"]);
  });
});
