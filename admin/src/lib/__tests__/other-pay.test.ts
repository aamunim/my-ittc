import { describe, expect, it } from "vitest";
import { anyLower, formerDetails, readLines, splitByPurpose, sumTaka } from "@/lib/other-pay";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("other payments", () => {
  it("reads the chosen services", () => {
    expect(readLines({ [`item_${A}`]: "২০০", [`item_${B}`]: "1,500.50", method: "cash", item_x: "9" })).toEqual([
      { service_id: A, amount: 200 },
      { service_id: B, amount: 1500.5 },
    ]);
    expect(readLines({ [`item_${A}`]: "" })).toBeNull();
    expect(readLines({ [`item_${A}`]: "0" })).toBeNull();
    expect(readLines({})).toEqual([]);
  });
  it("sees a price that is lower than the set one", () => {
    const s = [{ id: A, name: "a", price: 200 }];
    expect(anyLower([{ service_id: A, amount: 199.99 }], s)).toBe(true);
    expect(anyLower([{ service_id: A, amount: 250 }], s)).toBe(false);
  });
  it("adds up without losing paisa", () => {
    expect(sumTaka([0.1, 0.2])).toBe(0.3);
  });
  it("splits a day in three parts", () => {
    expect(
      splitByPurpose([
        { purpose: "fee", kind: "payment", amount: 4000 },
        { purpose: "service", kind: "payment", amount: 700 },
        { purpose: "service", kind: "refund", amount: 200 },
      ]),
    ).toEqual([
      { purpose: "fee", count: 1, net: 4000 },
      { purpose: "service", count: 2, net: 500 },
      { purpose: "old_due", count: 0, net: 0 },
    ]);
  });
  it("names what is known of a former student", () => {
    expect(formerDetails({ course: "B.Ed", session: null, roll: "12" }, "Roll")).toBe("B.Ed · Roll 12");
    expect(formerDetails(null, "Roll")).toBe("");
  });
});
