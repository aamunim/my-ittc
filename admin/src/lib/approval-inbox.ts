// What the approvals inbox works out for the person deciding: warnings worth a second look,
// the balance after a yes, how long a request has waited and the numbers at the top. The
// database still decides what is allowed; nothing here blocks a decision.
import { bnNumber, taka } from "@/lib/format";
import { plural, say } from "@/lib/say";

export type ApprovalKind = "discount" | "refund" | "cancel_receipt" | "reverse_entry" | "student_plan" | "service_price";

// Discounts that bring the total off a student's fee to this share or more get a warning.
export const DISCOUNT_SHARE_ALERT = 0.25;
// A receipt cancelled or refunded this many days after it was written gets a warning.
export const OLD_RECEIPT_DAYS = 7;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Flag = { tone: "bad" | "warn"; text: string };

export type FlagInput = {
  /** What the receipt is for; course fees when left out. */
  purpose?: string | null;
  kind: ApprovalKind;
  value: number; // the request's amount, or the receipt's for a cancellation
  requestedBy: string;
  charged: number; // everything charged to the student, before discounts
  discounted: number; // discounts already given
  paid: number; // payments less refunds
  balance: number;
  recentDirect: number; // discounts and charges taken back without approval, last 30 days
  otherPending: number; // this student's other requests still waiting
  receipt: { receivedAt: string; receivedBy: string | null; reissuedBy?: string | null } | null;
  now: Date;
};

export function approvalFlags(i: FlagInput): Flag[] {
  const flags: Flag[] = [];
  if (i.kind === "discount") {
    const total = i.discounted + i.value;
    if (i.charged > 0 && total / i.charged >= DISCOUNT_SHARE_ALERT) {
      const pct = Math.round((total / i.charged) * 100);
      const before = i.discounted > 0 ? say(`, with ${taka(i.discounted)} from before`, `, আগের ${taka(i.discounted)} সহ`) : "";
      flags.push({
        tone: "bad",
        text: say(`The discount will reach ${bnNumber(pct)}% of the total fee (${taka(total)} of ${taka(i.charged)}${before}).`, `মোট ফি-র ${bnNumber(pct)}% ছাড় হয়ে যাবে (${taka(i.charged)}-এর মধ্যে ${taka(total)}${before})।`),
      });
    }
    if (i.value > i.balance) {
      flags.push({
        tone: "bad",
        text: say(`The student owes ${taka(i.balance)}; the discount asked for is more than that.`, `ছাত্রের বাকি ${taka(i.balance)}, চাওয়া ছাড় তার চেয়ে বেশি।`),
      });
    }
    if (i.recentDirect > 0) {
      flags.push({
        tone: "warn",
        text: say(`In the last 30 days, ${taka(i.recentDirect)} was already taken off as discount or cancelled charges without approval.`, `গত ৩০ দিনে অনুমোদন ছাড়াই আগে ${taka(i.recentDirect)} ছাড় বা চার্জ বাতিল হয়েছে।`),
      });
    }
  }
  if (i.kind === "student_plan" && i.recentDirect > 0) {
    flags.push({
      tone: "warn",
      text: say(`In the last 30 days, ${taka(i.recentDirect)} was already taken off as discount or cancelled charges without approval.`, `গত ৩০ দিনে অনুমোদন ছাড়াই আগে ${taka(i.recentDirect)} ছাড় বা চার্জ বাতিল হয়েছে।`),
    });
  }
  // What a service cost is not in the fee account's "paid".
  if (i.kind === "refund" && (i.purpose ?? "fee") === "fee" && i.value > i.paid) {
    flags.push({
      tone: "bad",
      text: say(`The student has paid ${taka(i.paid)} in all; the refund asked for is more than that.`, `ছাত্র মোট জমা দিয়েছে ${taka(i.paid)}, ফেরত চাওয়া হচ্ছে তার চেয়ে বেশি।`),
    });
  }
  if (i.kind === "cancel_receipt" && i.receipt?.receivedBy && i.receipt.receivedBy === i.requestedBy) {
    flags.push({
      tone: "warn",
      text: say("The person who issued the receipt is the one asking to cancel it.", "যিনি রিসিটটি কেটেছিলেন, তিনিই বাতিল চাইছেন।"),
    });
  }
  if ((i.kind === "cancel_receipt" || i.kind === "refund") && i.receipt) {
    const days = Math.floor((i.now.getTime() - new Date(i.receipt.receivedAt).getTime()) / DAY);
    if (days >= OLD_RECEIPT_DAYS) flags.push({ tone: "warn", text: say(`The receipt is ${bnNumber(days)} ${plural(bnNumber(days), "day", "days")} old.`, `রিসিটটি ${bnNumber(days)} দিন আগের।`) });
  }
  if (i.otherPending > 0) {
    flags.push({
      tone: "warn",
      text: say(`This student has ${bnNumber(i.otherPending)} more ${plural(bnNumber(i.otherPending), "request", "requests")} waiting.`, `এই ছাত্রের আরও ${bnNumber(i.otherPending)}টি অনুরোধ অপেক্ষায় আছে।`),
    });
  }
  return flags;
}

// The student's balance once the request is approved. A reversed entry undoes what it added
// (entrySigned); a cancelled payment receipt is owed again, a cancelled refund receipt is not.
export function balanceAfter(
  kind: ApprovalKind,
  value: number,
  balance: number,
  extra: { entrySigned?: number | null; receiptKind?: string | null; planTotal?: number | null; purpose?: string | null } = {},
): number | null {
  if (kind === "discount") return balance - value;
  // A student's own plan: its charges are added once approved.
  if (kind === "student_plan") return typeof extra.planTotal === "number" ? balance + extra.planTotal : null;
  // Services and a former student's earlier dues are outside the fee account.
  if (kind === "service_price" || (extra.purpose && extra.purpose !== "fee")) return null;
  if (kind === "refund") return balance + value;
  if (kind === "cancel_receipt") return extra.receiptKind === "refund" ? balance - value : balance + value;
  if (extra.entrySigned === null || extra.entrySigned === undefined) return null;
  return balance - extra.entrySigned;
}

export type WaitTone = "new" | "mid" | "old";

export function waitTone(requestedAt: string, now: Date): WaitTone {
  const ms = now.getTime() - new Date(requestedAt).getTime();
  return ms < HOUR ? "new" : ms < DAY ? "mid" : "old";
}

// "৪০ মিনিট", "৫ ঘণ্টা", "২ দিন".
export function waitText(requestedAt: string, now: Date): string {
  const ms = Math.max(0, now.getTime() - new Date(requestedAt).getTime());
  if (ms < HOUR) return say(`${bnNumber(Math.max(1, Math.floor(ms / 60_000)))} min`, `${bnNumber(Math.max(1, Math.floor(ms / 60_000)))} মিনিট`);
  if (ms < DAY) return say(`${bnNumber(Math.floor(ms / HOUR))} ${plural(bnNumber(Math.floor(ms / HOUR)), "hour", "hours")}`, `${bnNumber(Math.floor(ms / HOUR))} ঘণ্টা`);
  return say(`${bnNumber(Math.floor(ms / DAY))} ${plural(bnNumber(Math.floor(ms / DAY)), "day", "days")}`, `${bnNumber(Math.floor(ms / DAY))} দিন`);
}

// The first moment of this month in Dhaka, for "this month" counts.
export function monthStartDhaka(today: string): string {
  return `${today.slice(0, 7)}-01T00:00:00+06:00`;
}

export type StatsPending = {
  value: number;
  requestedAt: string;
  kind: ApprovalKind;
  studentName: string;
};
export type StatsDecided = {
  kind: ApprovalKind;
  status: string;
  amount: number | null;
  requestedAt: string;
  decidedAt: string | null;
};

export type ApprovalStats = {
  pendingCount: number;
  pendingTotal: number;
  oldest: StatsPending | null;
  discountApproved: number;
  discountApprovedCount: number;
  rejected: number;
  avgHours: number | null; // from request to decision, over approved and rejected
};

export function approvalStats(pending: StatsPending[], decided: StatsDecided[]): ApprovalStats {
  let oldest: StatsPending | null = null;
  for (const p of pending) if (!oldest || p.requestedAt < oldest.requestedAt) oldest = p;
  const approvedDiscounts = decided.filter((d) => d.kind === "discount" && d.status === "approved");
  const judged = decided.filter((d) => (d.status === "approved" || d.status === "rejected") && d.decidedAt);
  const totalMs = judged.reduce((s, d) => s + (new Date(d.decidedAt!).getTime() - new Date(d.requestedAt).getTime()), 0);
  return {
    pendingCount: pending.length,
    pendingTotal: pending.reduce((s, p) => s + p.value, 0),
    oldest,
    discountApproved: approvedDiscounts.reduce((s, d) => s + Number(d.amount ?? 0), 0),
    discountApprovedCount: approvedDiscounts.length,
    rejected: decided.filter((d) => d.status === "rejected").length,
    avgHours: judged.length ? Math.round((totalMs / judged.length / HOUR) * 10) / 10 : null,
  };
}

// The items before and after the open one, for J/K and "next". If the open one has left the
// list (just decided), "next" is the first left.
export function neighbours(ids: string[], current: string | null): { prev: string | null; next: string | null } {
  const i = current ? ids.indexOf(current) : -1;
  if (i === -1) return { prev: null, next: ids[0] ?? null };
  return { prev: ids[i - 1] ?? null, next: ids[i + 1] ?? null };
}

// Short notes a decider adds with one click.
export const noteChips = () => [say("I have seen the papers", "কাগজপত্র দেখে নিয়েছি"), say("The principal has been told", "প্রধানের সাথে কথা হয়েছে"), say("Outside the rules", "নিয়মের বাইরে"), say("Ask again with proof", "প্রমাণ নিয়ে আবার চান")] as const;

export function addNote(current: string, chip: string): string {
  const t = current.trim();
  if (!t) return chip;
  if (t.includes(chip)) return t;
  return say(`${t.replace(/[।.]$/, "")}. ${chip}`, `${t.replace(/[।.]$/, "")}। ${chip}`);
}

export const KIND_FILTERS = ["discount", "refund", "cancel_receipt", "reverse_entry", "student_plan", "service_price"] as const;

export function kindFilter(raw: unknown): ApprovalKind | "flagged" | null {
  if (raw === "flagged") return "flagged";
  return typeof raw === "string" && (KIND_FILTERS as readonly string[]).includes(raw) ? (raw as ApprovalKind) : null;
}

// Most requests approved together in one go.
export const BULK_APPROVE_MAX = 50;

// A refund or cancel of a receipt this person took or corrected themselves: someone else must approve it.
export function isOwnReceipt(
  item: { kind: string; receipt: { receivedBy: string | null; reissuedBy?: string | null } | null },
  userId: string,
): boolean {
  return (item.kind === "refund" || item.kind === "cancel_receipt") && !!item.receipt && (item.receipt.receivedBy === userId || item.receipt.reissuedBy === userId);
}

export const ownReceiptNote = () =>
  say("You issued this receipt yourself, so you cannot approve cancelling or refunding it. Someone else must approve.", "এই রসিদ আপনি নিজে কেটেছেন, তাই এর বাতিল বা ফেরতের অনুমোদন আপনি দিতে পারবেন না। অন্য একজন অনুমোদন দেবেন।");
