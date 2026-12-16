import { describe, expect, it } from "vitest";
import { checkGeneral, prefixExample } from "@/lib/general-settings";

describe("checkGeneral", () => {
  it("takes Bangla digits, commas and zero", () => {
    expect(checkGeneral({ threshold: "৳ ২,৫০০", partial: false, prefix: " ittc " })).toEqual({
      ok: true,
      value: { discount_approval_threshold: 2500, partial_payment_enabled: false, receipt_prefix: "ITTC" },
    });
    expect(checkGeneral({ threshold: "0", partial: true, prefix: "A1" })).toMatchObject({ ok: true, value: { discount_approval_threshold: 0 } });
  });
  it("rejects bad values", () => {
    const r = checkGeneral({ threshold: "-5", partial: true, prefix: "IT-TC" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["prefix", "threshold"]);
    expect(checkGeneral({ threshold: "", partial: true, prefix: "ITTC" }).ok).toBe(false);
    expect(checkGeneral({ threshold: "100", partial: true, prefix: "ABCDEFGHIJKLM" }).ok).toBe(false);
  });
  it("shows an example number", () => {
    expect(prefixExample("NEW", 2026)).toBe("NEW-2026-000001");
  });
});
