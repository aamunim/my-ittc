import { describe, expect, it } from "vitest";
import { changeText, previewTotals, skipReason, updateDoneText, updateMode } from "../plan-update";

describe("plan update", () => {
  it("reads the mode and reasons", () => {
    expect(updateMode("partial")).toBe("partial");
    expect(updateMode("x")).toBe("untouched");
    expect(skipReason("paid")).toBe("টাকা বা ছাড় দেওয়া হয়েছে");
    expect(skipReason("constructor")).toBe("constructor");
    expect(skipReason(null)).toBe("");
  });

  it("adds up the preview", () => {
    const row = { student_code: "X", full_name: "X", skipped: 0, reason: null };
    expect(
      previewTotals([
        { ...row, student_id: "a", changes: 3, amount_change: "800" },
        { ...row, student_id: "b", changes: 2, amount_change: -300, skipped: 1, reason: "paid" },
        { ...row, student_id: "c", changes: 0, amount_change: 0, skipped: 1, reason: "inactive" },
      ]),
    ).toEqual({ students: 2, installments: 5, change: 500, left: 2 });
  });

  it("writes the change and the answer", () => {
    expect(changeText(800)).toBe("+৳৮০০");
    expect(changeText(-200)).toBe("−৳২০০");
    expect(changeText(0)).toBe("৳০");
    expect(updateDoneText({ students: 3, installments: 8, amount_change: "1900" })).toBe(
      "৩ জনের ৮টি কিস্তি হালনাগাদ হয়েছে; মোট বাকি +৳১,৯০০।",
    );
    expect(updateDoneText({ students: 0 })).toBe("কিছু বদলানোর ছিল না।");
  });
});
