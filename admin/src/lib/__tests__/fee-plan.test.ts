import { describe, expect, it } from "vitest";
import { checkPlan, planSaveError, readDraft, rowTotal, type PlanDraft } from "@/lib/fee-plan";
import { addDays, parseAmount, parseDate, parseDays } from "@/lib/money";

const COURSE = "11111111-1111-4111-8111-111111111111";
const ADM = "22222222-2222-4222-8222-222222222222";
const TUI = "33333333-3333-4333-8333-333333333333";

function draft(patch: Partial<PlanDraft> = {}): PlanDraft {
  return {
    name: " নিয়মিত ",
    courseId: COURSE,
    mode: "offset",
    heads: [ADM, TUI],
    rows: [
      { label: "ভর্তির সময়", due: "০", amounts: { [ADM]: "৫,০০০", [TUI]: "3000" } },
      { label: "দ্বিতীয়", due: "30", amounts: { [TUI]: "5000.50" } },
    ],
    ...patch,
  };
}

describe("money", () => {
  it("reads amounts in either digits", () => {
    expect(parseAmount("৳ ১২,৫০০")).toBe(12500);
    expect(parseAmount("99.5")).toBe(99.5);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("1.005")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("10000000000")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
  it("reads days and dates", () => {
    expect(parseDays("৩০")).toBe(30);
    expect(parseDays("3651")).toBeNull();
    expect(parseDate("2026-02-30")).toBeNull();
    expect(parseDate("2026-02-28")).toBe("2026-02-28");
    expect(addDays("2026-01-15", 30)).toBe("2026-02-14");
  });
});

describe("checkPlan", () => {
  it("turns a good draft into installments", () => {
    const r = checkPlan(draft());
    expect(r).toEqual({
      ok: true,
      name: "নিয়মিত",
      courseId: COURSE,
      installments: [
        {
          label: "ভর্তির সময়",
          due_offset_days: 0,
          due_on: null,
          items: [
            { fee_head_id: ADM, amount: 5000 },
            { fee_head_id: TUI, amount: 3000 },
          ],
        },
        { label: "দ্বিতীয়", due_offset_days: 30, due_on: null, items: [{ fee_head_id: TUI, amount: 5000.5 }] },
      ],
    });
  });
  it("uses fixed dates in date mode", () => {
    const r = checkPlan(draft({ mode: "date", rows: [{ label: "A", due: "2027-01-31", amounts: { [TUI]: "1" } }] }));
    expect(r.ok && r.installments[0]).toMatchObject({ due_offset_days: null, due_on: "2027-01-31" });
  });
  it("names each problem by row", () => {
    const r = checkPlan(
      draft({
        name: "",
        courseId: "x",
        rows: [
          { label: "", due: "", amounts: {} },
          { label: "B", due: "5", amounts: { [TUI]: "abc" } },
        ],
      }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.name).toBeTruthy();
    expect(r.errors.courseId).toBeTruthy();
    expect(Object.keys(r.errors.rows ?? {})).toEqual(["0", "1"]);
  });
  it("ignores amounts under heads that are not columns", () => {
    const r = checkPlan(draft({ heads: [TUI] }));
    expect(r.ok && r.installments[0].items).toEqual([{ fee_head_id: TUI, amount: 3000 }]);
  });
  it("needs an installment", () => {
    const r = checkPlan(draft({ rows: [] }));
    expect(!r.ok && r.errors.form).toBeTruthy();
  });
});

describe("readDraft", () => {
  it("reads what the editor sends and refuses junk", () => {
    expect(readDraft(JSON.stringify(draft()))).toEqual(draft());
    expect(readDraft("{")).toBeNull();
    expect(readDraft("null")).toBeNull();
    expect(readDraft(JSON.stringify({ heads: "x", rows: [] }))).toBeNull();
    expect(readDraft(JSON.stringify({ heads: [], rows: [{ label: 5, amounts: { a: 7 } }] }))?.rows[0]).toEqual({
      label: "",
      due: "",
      amounts: { a: "" },
    });
  });
});

describe("planSaveError and rowTotal", () => {
  it("explains database errors", () => {
    expect(planSaveError({ code: "23505" }).name).toBeTruthy();
    expect(planSaveError({ message: "fee_plan_in_use" }).courseId).toBeTruthy();
    expect(planSaveError({ message: "fee_plan_installment_empty", details: "2" }).rows).toEqual({
      1: "অন্তত একটি ফি-তে টাকা দিন।",
    });
    expect(planSaveError({ message: "fee_plan_name_taken", code: "23505" }).name).toBeTruthy();
    expect(planSaveError({ message: "fee_head_repeated", details: "3" }).rows?.[2]).toBeTruthy();
    expect(planSaveError({ message: "invalid_due_on" }).form).toBeTruthy();
    expect(planSaveError({ message: "something else" }).form).toBe("সেভ করা যায়নি। আবার চেষ্টা করুন।");
  });
  it("adds a row's amounts", () => {
    expect(rowTotal(draft().rows[0], [ADM, TUI])).toBe(8000);
  });
});
