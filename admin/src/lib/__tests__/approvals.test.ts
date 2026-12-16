import { describe, expect, it } from "vitest";
import { approvalTab, countsAsDirectReduction, discountNeedsApproval, discountTarget } from "@/lib/approvals";

describe("discountNeedsApproval", () => {
  it("lets a discount up to the limit through", () => {
    expect(discountNeedsApproval(2000, 0, 2000)).toBe(false);
    expect(discountNeedsApproval(2000.01, 0, 2000)).toBe(true);
  });
  it("counts recent direct discounts towards the limit", () => {
    expect(discountNeedsApproval(1500, 600, 2000)).toBe(true);
    expect(discountNeedsApproval(1400, 600, 2000)).toBe(false);
  });
});

describe("countsAsDirectReduction", () => {
  it("counts unapproved discounts and charge reversals only", () => {
    expect(countsAsDirectReduction({ kind: "discount", is_reversal: false, approval_id: null })).toBe(true);
    expect(countsAsDirectReduction({ kind: "charge", is_reversal: true, approval_id: null })).toBe(true);
    expect(countsAsDirectReduction({ kind: "discount", is_reversal: false, approval_id: "x" })).toBe(false);
    expect(countsAsDirectReduction({ kind: "discount", is_reversal: true, approval_id: null })).toBe(false);
    expect(countsAsDirectReduction({ kind: "charge", is_reversal: false, approval_id: null })).toBe(false);
    expect(countsAsDirectReduction({ kind: "payment", is_reversal: false, approval_id: null })).toBe(false);
    expect(countsAsDirectReduction({ kind: "charge", is_reversal: true, approval_id: null, plan_update_id: "u" })).toBe(false);
  });
});

describe("approvalTab", () => {
  it("falls back to pending", () => {
    expect(approvalTab("mine")).toBe("mine");
    expect(approvalTab("done")).toBe("done");
    expect(approvalTab("toString")).toBe("pending");
    expect(approvalTab(["mine"])).toBe("pending");
    expect(approvalTab(undefined)).toBe("pending");
  });
});

describe("discountTarget", () => {
  it("reads ids from the payload", () => {
    expect(discountTarget({ installment_id: "a", fee_head_id: null })).toEqual({ installmentId: "a", feeHeadId: null });
    expect(discountTarget(null)).toEqual({ installmentId: null, feeHeadId: null });
    expect(discountTarget({ installment_id: 5 })).toEqual({ installmentId: null, feeHeadId: null });
  });
});

describe("feeActionError for discounts", async () => {
  const { feeActionError } = await import("@/lib/fee-errors");
  it("says discount, not payment, when the amount is over what is due", () => {
    expect(feeActionError({ message: "amount_exceeds_due", details: "due=4000" }, "discount")).toBe(
      "বাকির চেয়ে বেশি ডিসকাউন্ট দেওয়া যায় না। এখন বাকি ৳৪,০০০।",
    );
    expect(feeActionError({ message: "cannot_approve_own_request", code: "42501" })).toContain("নিজের অনুরোধ");
  });
});

describe("refunds", async () => {
  const { isRefundMethod } = await import("@/lib/approvals");
  const { feeActionError } = await import("@/lib/fee-errors");
  it("never offers online as a refund method", () => {
    expect(isRefundMethod("cash")).toBe(true);
    expect(isRefundMethod("online")).toBe(false);
    expect(isRefundMethod("")).toBe(false);
  });
  it("names the most that can be refunded", () => {
    expect(feeActionError({ message: "amount_exceeds_refundable", details: "refundable=1500" })).toBe(
      "এই রসিদ থেকে সর্বোচ্চ ৳১,৫০০ ফেরত দেওয়া যায়।",
    );
    expect(feeActionError({ message: "receipt_has_refunds" })).toContain("ফেরতের রসিদ");
  });
});
