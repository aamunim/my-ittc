import { describe, expect, it } from "vitest";
import { checkGeneral } from "@/lib/general-settings";

describe("checkGeneral", () => {
  it("takes Bangla digits, commas and zero", () => {
    expect(checkGeneral({ threshold: "৳ ২,৫০০" })).toEqual({
      ok: true,
      value: { discount_approval_threshold: 2500 },
    });
    expect(checkGeneral({ threshold: "0" })).toMatchObject({ ok: true, value: { discount_approval_threshold: 0 } });
  });
  it("rejects bad values", () => {
    const r = checkGeneral({ threshold: "-5" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(["threshold"]);
    expect(checkGeneral({ threshold: "" }).ok).toBe(false);
  });
});
