import { describe, expect, it } from "vitest";
import { checkRule, headDues, ruleKind, ruleValueText, suggestedAmount, type RuleValues } from "../discount-rules";

const H = "11111111-1111-4111-8111-111111111111";
const base: RuleValues = { name: "ভাই-বোন", note: "", kind: "percent", value: "10", fee_head_id: "", always_approve: "", sort_order: "" };

describe("discount rules", () => {
  it("shows the value", () => {
    expect(ruleValueText("percent", 10)).toBe("১০%");
    expect(ruleValueText("fixed", 500)).toBe("৳৫০০");
    expect(ruleKind("fixed")).toBe("fixed");
    expect(ruleKind("x")).toBe("percent");
  });

  it("suggests an amount", () => {
    expect(suggestedAmount({ kind: "percent", value: 10 }, 12345)).toBe(1234);
    expect(suggestedAmount({ kind: "percent", value: 100 }, 800)).toBe(800);
    expect(suggestedAmount({ kind: "fixed", value: 500 }, 300)).toBe(300);
    expect(suggestedAmount({ kind: "fixed", value: 500 }, 3000)).toBe(500);
    expect(suggestedAmount({ kind: "fixed", value: 500 }, 0)).toBe(0);
  });

  it("adds up dues per head, within the balance", () => {
    const dues = headDues(
      [
        { fee_head_id: "a", signed_amount: 1000 },
        { fee_head_id: "a", signed_amount: "-300" },
        { fee_head_id: "b", signed_amount: 5000 },
        { fee_head_id: "c", signed_amount: -100 },
        { fee_head_id: null, signed_amount: 1 },
      ],
      4000,
    );
    expect(dues).toEqual({ a: 700, b: 4000, c: 0 });
  });

  it("checks the form", () => {
    const ok = checkRule({ ...base, name: "  ভাই  বোন ", fee_head_id: H, always_approve: "on", sort_order: "২০" });
    expect(ok).toEqual({
      ok: true,
      row: { name: "ভাই বোন", note: null, kind: "percent", value: 10, fee_head_id: H, always_approve: true, sort_order: 20 },
    });
    const bad = checkRule({ ...base, name: " ", value: "101", fee_head_id: "x", sort_order: "-1" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["fee_head_id", "name", "sort_order", "value"]);
    expect(checkRule({ ...base, kind: "fixed", value: "1500" }).ok).toBe(true);
    expect(checkRule({ ...base, value: "0" }).ok).toBe(false);
  });
});
