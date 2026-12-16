import { describe, expect, it } from "vitest";
import { daysSinceDeposit, readBankRange, readDepositForm } from "@/lib/bank";

const ACC = "11111111-2222-3333-4444-555555555555";
const RID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TODAY = "2026-12-17";

describe("readDepositForm", () => {
  it("reads a good slip, Bangla digits and a ৳ sign included", () => {
    expect(readDepositForm({ account: ACC, date: TODAY, amount: "৳২৫,০০০", slip_no: " 77 ", note: "", request_id: RID }, TODAY)).toEqual({
      ok: true,
      input: { accountId: ACC, date: TODAY, amount: 25000, slipNo: "77", note: "", requestId: RID },
    });
  });

  it("refuses a missing account, a future or old date and a bad amount", () => {
    const r = readDepositForm({ account: "", date: "2026-12-18", amount: "abc", request_id: RID }, TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["account", "amount", "date"]);
    const old = readDepositForm({ account: ACC, date: "2026-11-01", amount: "10", request_id: RID }, TODAY);
    expect(old.ok ? null : old.errors.date).toContain("৩১");
    const noId = readDepositForm({ account: ACC, date: TODAY, amount: "10" }, TODAY);
    expect(noId.ok).toBe(false);
  });
});

describe("readBankRange", () => {
  it("defaults to the last 14 days and keeps the range sane", () => {
    expect(readBankRange({}, TODAY)).toEqual({ from: "2026-12-04", to: TODAY });
    expect(readBankRange({ from: "2026-12-10", to: "2026-12-01" }, TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-10" });
    expect(readBankRange({ to: "2027-05-01" }, TODAY).to).toBe(TODAY);
    expect(readBankRange({ from: "2020-01-01" }, TODAY).from).toBe("2025-11-12");
  });
});

describe("daysSinceDeposit", () => {
  it("counts days only while cash waits", () => {
    expect(daysSinceDeposit("2026-12-10", 500, TODAY)).toBe(7);
    expect(daysSinceDeposit("2026-12-10", 0, TODAY)).toBeNull();
    expect(daysSinceDeposit(null, 500, TODAY)).toBeNull();
  });
});
