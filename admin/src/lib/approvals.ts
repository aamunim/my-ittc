import { say } from "@/lib/say";

// Rules the discount form and the approvals page share. The database decides; these only let
// the panel say beforehand what will happen.

// Direct (unapproved) reductions in the last 30 days count towards the limit, as in
// give_discount: several small discounts in a row still go to a second person.
export function discountNeedsApproval(amount: number, recentDirect: number, threshold: number): boolean {
  return amount + recentDirect > threshold;
}

// What a ledger row adds to recentDirect: a discount given without an approval, or a charge
// taken back without one (_direct_reductions_recent). A plan update's rows are not discounts.
export function countsAsDirectReduction(e: {
  kind: string;
  is_reversal: boolean;
  approval_id: string | null;
  plan_update_id?: string | null;
}): boolean {
  if (e.approval_id || e.plan_update_id) return false;
  return (e.kind === "discount" && !e.is_reversal) || (e.kind === "charge" && e.is_reversal);
}

// Ledger rows that can be cancelled on their own (_assert_reversible). Payments and refunds are
// undone by cancelling their receipt.
export function isCancellable(e: { kind: string; is_reversal: boolean }): boolean {
  return !e.is_reversal && (e.kind === "charge" || e.kind === "discount");
}

// What is still due on a charge's own line: the same instalment and the same fee head.
export function lineDue(
  charge: { installment_id: string; fee_head_id: string },
  rows: { installment_id: string; fee_head_id: string; signed_amount: number | string | null }[],
): number {
  const paisa = rows
    .filter((r) => r.installment_id === charge.installment_id && r.fee_head_id === charge.fee_head_id)
    .reduce((sum, r) => sum + Math.round(Number(r.signed_amount ?? 0) * 100), 0);
  return paisa / 100;
}

export const APPROVAL_TABS = {
  get pending() {
    return say("Waiting", "অপেক্ষমাণ");
  },
  get mine() {
    return say("My requests", "আমার অনুরোধ");
  },
  get done() {
    return say("History and report", "ইতিহাস ও রিপোর্ট");
  },
} as const;

export type ApprovalTab = keyof typeof APPROVAL_TABS;

export function approvalTab(raw: unknown): ApprovalTab {
  return typeof raw === "string" && Object.hasOwn(APPROVAL_TABS, raw) ? (raw as ApprovalTab) : "pending";
}

export const APPROVAL_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  pending: { get label() {
    return say("Waiting", "অপেক্ষমাণ");
  }, tone: "warn" },
  approved: { get label() {
    return say("Approved", "অনুমোদিত");
  }, tone: "ok" },
  rejected: { get label() {
    return say("Refused", "নাকচ");
  }, tone: "bad" },
  withdrawn: { get label() {
    return say("Withdrawn", "তুলে নেওয়া");
  }, tone: "neutral" },
};

// A discount request's target, from its payload.
export function discountTarget(payload: unknown): { installmentId: string | null; feeHeadId: string | null } {
  const p = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { installmentId: str(p.installment_id), feeHeadId: str(p.fee_head_id) };
}

// What a student's own plan request carries: its total and the total of the plan it came from.
export function planOf(payload: unknown): { planId: string | null; total: number | null; baseTotal: number | null } {
  const p = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  return { planId: typeof p.plan_id === "string" ? p.plan_id : null, total: num(p.total), baseTotal: num(p.base_total) };
}

// Ways money can be handed back. Online payments are refunded through the gateway, not here.
export const REFUND_METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "card", "other"] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

export function isRefundMethod(value: string): value is RefundMethod {
  return (REFUND_METHODS as readonly string[]).includes(value);
}
