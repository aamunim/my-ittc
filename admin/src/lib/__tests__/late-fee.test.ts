import { describe, expect, it } from "vitest";
import { checkLateFee, exemptKind, lateFeeExample, previewSummary } from "../late-fee";

const base = { on: true, amount: "১০০", days: "৭", tier2: false, tier2Amount: "", tier2Days: "" };

describe("late fee settings", () => {
  it("reads one step", () => {
    expect(checkLateFee(base)).toEqual({
      ok: true,
      value: {
        late_fee_enabled: true,
        late_fee_amount: 100,
        late_fee_grace_days: 7,
        late_fee_tier2_amount: null,
        late_fee_tier2_days: null,
      },
    });
    expect(checkLateFee({ ...base, on: false, amount: "", days: "" })).toMatchObject({
      ok: true,
      value: { late_fee_amount: 0, late_fee_grace_days: 0 },
    });
  });

  it("needs an amount when on, sane days", () => {
    expect(checkLateFee({ ...base, amount: "" })).toMatchObject({ ok: false, errors: { amount: expect.any(String) } });
    expect(checkLateFee({ ...base, days: "400" })).toMatchObject({ ok: false, errors: { days: expect.any(String) } });
  });

  it("reads the second step after the first", () => {
    expect(checkLateFee({ ...base, tier2: true, tier2Amount: "২০০", tier2Days: "৩০" })).toMatchObject({
      ok: true,
      value: { late_fee_tier2_amount: 200, late_fee_tier2_days: 30 },
    });
    const r = checkLateFee({ ...base, tier2: true, tier2Amount: "", tier2Days: "7" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["tier2Amount", "tier2Days"]);
    // ignored when the step is off
    expect(checkLateFee({ ...base, tier2Amount: "x", tier2Days: "y" }).ok).toBe(true);
  });

  it("gives the first night and names exemptions", () => {
    expect(lateFeeExample("2027-01-10", 7)).toBe("2027-01-18");
    expect(exemptKind("plan")).toBe("plan");
    expect(exemptKind("constructor")).toBeNull();
    expect(exemptKind(null)).toBeNull();
  });

  it("sums the preview", () => {
    expect(
      previewSummary([
        { student_id: "a", amount: "100", exempt: null },
        { student_id: "a", amount: 200, exempt: null },
        { student_id: "b", amount: 100, exempt: null },
        { student_id: "c", amount: 100, exempt: "student" },
      ]),
    ).toEqual({ students: 2, steps: 3, amount: 400, skipped: 1, skippedStudents: 1 });
  });
});
