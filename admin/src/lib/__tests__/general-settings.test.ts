import { describe, expect, it } from "vitest";
import { checkGeneral, lateFeeExample, prefixExample } from "@/lib/general-settings";

const late = { lateOn: false, lateAmount: "0", lateDays: "0" };

describe("checkGeneral", () => {
  it("takes Bangla digits, commas and zero", () => {
    expect(checkGeneral({ threshold: "৳ ২,৫০০", partial: false, prefix: " ittc ", ...late })).toEqual({
      ok: true,
      value: { discount_approval_threshold: 2500, partial_payment_enabled: false, receipt_prefix: "ITTC", late_fee_enabled: false, late_fee_amount: 0, late_fee_grace_days: 0 },
    });
    expect(checkGeneral({ threshold: "0", partial: true, prefix: "A1", ...late })).toMatchObject({ ok: true, value: { discount_approval_threshold: 0 } });
  });
  it("rejects bad values", () => {
    const r = checkGeneral({ threshold: "-5", partial: true, prefix: "IT-TC", ...late });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["prefix", "threshold"]);
    expect(checkGeneral({ threshold: "", partial: true, prefix: "ITTC", ...late }).ok).toBe(false);
    expect(checkGeneral({ threshold: "100", partial: true, prefix: "ABCDEFGHIJKLM", ...late }).ok).toBe(false);
  });
  it("late fee needs an amount when on, and sane days", () => {
    expect(checkGeneral({ threshold: "0", partial: true, prefix: "A", lateOn: true, lateAmount: "", lateDays: "7" })).toMatchObject({ ok: false, errors: { lateAmount: expect.any(String) } });
    expect(checkGeneral({ threshold: "0", partial: true, prefix: "A", lateOn: true, lateAmount: "২০০", lateDays: "৭" })).toMatchObject({
      ok: true,
      value: { late_fee_enabled: true, late_fee_amount: 200, late_fee_grace_days: 7 },
    });
    expect(checkGeneral({ threshold: "0", partial: true, prefix: "A", lateOn: false, lateAmount: "0", lateDays: "400" }).ok).toBe(false);
    expect(lateFeeExample("2027-01-10", 7)).toBe("2027-01-18");
  });
  it("shows an example number", () => {
    expect(prefixExample("NEW", 2026)).toBe("NEW-2026-000001");
  });
});
