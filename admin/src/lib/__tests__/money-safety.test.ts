import { describe, expect, it } from "vitest";
import { feeActionError } from "@/lib/fee-errors";
import {
  flagCount,
  integrityCounts,
  integrityProblems,
  parseMoneyLimits,
  shortTime,
  suspiciousActivity,
  timeLabel,
} from "@/lib/money-safety";

describe("parseMoneyLimits", () => {
  const base = { refund: "", cancel: "", discount: "", start: "08:00", end: "18:00" };
  it("takes empty limits as no limit", () => {
    expect(parseMoneyLimits(base).limits).toEqual({
      refundLimit: null,
      cancelLimit: null,
      largeDiscount: null,
      officeStart: "08:00",
      officeEnd: "18:00",
    });
  });
  it("reads Bangla digits, commas and the taka sign", () => {
    expect(parseMoneyLimits({ ...base, refund: "৳২০,০০০", cancel: "৫", discount: "5,000.50" }).limits).toMatchObject({
      refundLimit: 20000,
      cancelLimit: 5,
      largeDiscount: 5000.5,
    });
  });
  it("refuses nonsense", () => {
    expect(parseMoneyLimits({ ...base, refund: "abc" }).errors?.refund).toBeTruthy();
    expect(parseMoneyLimits({ ...base, cancel: "0" }).errors?.cancel).toBeTruthy();
    expect(parseMoneyLimits({ ...base, cancel: "2.5" }).errors?.cancel).toBeTruthy();
    expect(parseMoneyLimits({ ...base, discount: "0" }).errors?.discount).toBeTruthy();
  });
  it("wants the office to open before it closes", () => {
    expect(parseMoneyLimits({ ...base, start: "18:00", end: "08:00" }).errors?.hours).toBeTruthy();
    expect(parseMoneyLimits({ ...base, start: "08:00", end: "08:00" }).errors?.hours).toBeTruthy();
    expect(parseMoneyLimits({ ...base, start: "7:30", end: "18:00" }).errors?.hours).toBeTruthy();
    expect(parseMoneyLimits({ ...base, start: "24:00", end: "23:59" }).errors?.hours).toBeTruthy();
    expect(parseMoneyLimits({ ...base, start: "08:30", end: "17:45" }).limits).toBeTruthy();
    expect(parseMoneyLimits({ ...base, start: "00:00", end: "23:59" }).limits).toBeTruthy();
  });
});

describe("times", () => {
  it("says the time of day in Bangla", () => {
    expect(timeLabel("08:00")).toBe("সকাল ৮:০০");
    expect(timeLabel("18:00")).toBe("সন্ধ্যা ৬:০০");
    expect(timeLabel("00:00")).toBe("রাত ১২:০০");
    expect(timeLabel("13:00")).toBe("দুপুর ১:০০");
  });
  it("drops the database's seconds", () => {
    expect(shortTime("08:00:00")).toBe("08:00");
  });
});

describe("the nightly check", () => {
  it("reads counts safely", () => {
    expect(integrityCounts({ receipts: 2, cash: 1 })).toEqual({ receipts: 2, reversals: 0, cash: 1, guards: 0, gaps: 0 });
    expect(integrityCounts(null)).toEqual({ receipts: 0, reversals: 0, cash: 0, guards: 0, gaps: 0 });
    expect(integrityCounts({ gaps: 1 }).gaps).toBe(1);
  });
  it("keeps only problems it knows", () => {
    expect(integrityProblems([{ check: "guards", trigger: "x" }, { check: "gaps", from_no: "5", to_no: "5" }, { check: "other" }, null])).toHaveLength(2);
    expect(integrityProblems("no")).toEqual([]);
  });
});

describe("red flags", () => {
  it("counts every flag", () => {
    const s = suspiciousActivity({
      off_hours: [{ id: "1" }, { id: "2" }],
      many_cancels: [{ requested_by: "a" }],
      big_discounts: [],
      integrity: { run_at: "2026-12-17T20:00:00Z", counts: {} },
    });
    expect(flagCount(s)).toBe(4);
    expect(flagCount(suspiciousActivity(null))).toBe(0);
  });
});

describe("approval errors", () => {
  it("explains the new refusals", () => {
    expect(feeActionError({ message: "cannot_approve_own_receipt", code: "42501" })).toContain("নিজে কেটেছেন");
    expect(feeActionError({ message: "daily_limit", code: "42501" })).toContain("দৈনিক সীমা");
  });
});

describe("isOwnReceipt", async () => {
  const { isOwnReceipt } = await import("@/lib/approval-inbox");
  it("spots a refund or cancel of one's own receipt", () => {
    expect(isOwnReceipt({ kind: "refund", receipt: { receivedBy: "u1" } }, "u1")).toBe(true);
    expect(isOwnReceipt({ kind: "cancel_receipt", receipt: { receivedBy: "u1" } }, "u1")).toBe(true);
    expect(isOwnReceipt({ kind: "cancel_receipt", receipt: { receivedBy: "u2" } }, "u1")).toBe(false);
    expect(isOwnReceipt({ kind: "cancel_receipt", receipt: { receivedBy: null } }, "u1")).toBe(false);
    expect(isOwnReceipt({ kind: "cancel_receipt", receipt: { receivedBy: "u2", reissuedBy: "u1" } }, "u1")).toBe(true);
    expect(isOwnReceipt({ kind: "discount", receipt: null }, "u1")).toBe(false);
  });
});
