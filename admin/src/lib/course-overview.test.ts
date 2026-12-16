import { describe, expect, it } from "vitest";
import { addUp, batchTone, chunks, indexOverview, paidPct, type OverviewRow } from "./course-overview";

const row = (course_id: string | null, batch_id: string | null, n: Partial<OverviewRow> = {}): OverviewRow => ({
  course_id,
  batch_id,
  students: 1,
  active: 1,
  fee: 1000,
  paid: 400,
  due: 600,
  overdue: 0,
  collected_month: 0,
  ...n,
});

describe("course overview", () => {
  it("adds rows up, reading numbers sent as strings", () => {
    const t = addUp([row("c", "b"), { ...row("c", "b2"), fee: "500" as unknown as number }]);
    expect(t.students).toBe(2);
    expect(t.fee).toBe(1500);
  });

  it("indexes by course, batch and students without a batch", () => {
    const x = indexOverview([row("c", "b1"), row("c", "b2", { overdue: 100 }), row("c", null), row(null, null, { students: 3 })]);
    expect(x.byCourse.get("c")?.students).toBe(3);
    expect(x.byBatch.get("b2")?.overdue).toBe(100);
    expect(x.noBatch.get("c")?.students).toBe(1);
    expect(x.byCourse.get("")?.students).toBe(3);
    expect(x.all.students).toBe(6);
  });

  it("gives the paid share, capped and safe with no fee", () => {
    expect(paidPct({ fee: 1000, paid: 250 })).toBe(25);
    expect(paidPct({ fee: 0, paid: 50 })).toBe(0);
    expect(paidPct({ fee: 100, paid: 150 })).toBe(100);
  });

  it("colours a batch by what it owes", () => {
    expect(batchTone({ due: 10, overdue: 5 })).toBe("bad");
    expect(batchTone({ due: 10, overdue: 0 })).toBe("warn");
    expect(batchTone({ due: 0, overdue: 0 })).toBe("ok");
  });

  it("splits a list into chunks", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 2)).toEqual([]);
  });
});
