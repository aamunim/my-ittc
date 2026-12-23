import { say } from "@/lib/say";

// A student's account statement: the ledger told as lines a guardian can read, oldest first,
// each with what it added or took off and the balance after it.

export type StatementEntry = {
  id: string;
  seq: number;
  kind: "charge" | "discount" | "payment" | "refund";
  amount: number | string;
  signed_amount: number | string | null;
  is_reversal: boolean;
  fee_head_id: string;
  installment_id: string;
  receipt_id: string | null;
  entry_date: string;
  created_at: string;
  note: string | null;
};

export type StatementReceipt = { id: string; receipt_no: string; method: string };

export type StatementLine = {
  key: string;
  date: string;
  kind: StatementEntry["kind"] | "late_fee";
  reversal: boolean;
  title: string;
  detail: string;
  /** Adds to what is owed (a charge, a refund). */
  debit: number;
  /** Takes off what is owed (a payment, a discount). */
  credit: number;
  balance: number;
};

const TITLES: Record<StatementLine["kind"], [string, string]> = {
  get charge(): [string, string] {
    return [say("Fee charged", "ফি ধার্য"), say("Fee charge cancelled", "ধার্য ফি বাতিল")];
  },
  get late_fee(): [string, string] {
    return [say("Late fee", "বিলম্ব ফি"), say("Late fee cancelled", "বিলম্ব ফি বাতিল")];
  },
  get discount(): [string, string] {
    return [say("Discount", "ছাড়"), say("Discount cancelled", "ছাড় বাতিল")];
  },
  get payment(): [string, string] {
    return [say("Paid", "জমা"), say("Payment cancelled (receipt cancelled)", "জমা বাতিল (রসিদ বাতিল)")];
  },
  get refund(): [string, string] {
    return [say("Refund", "টাকা ফেরত"), say("Refund cancelled", "ফেরত বাতিল")];
  },
};

function uniq(list: string[]): string[] {
  return [...new Set(list.filter(Boolean))];
}

/**
 * The statement's lines. Entries written together become one line: a payment or refund by its
 * receipt, a charge or discount by the moment it was written. lateEntries: ids of late-fee
 * entries (and their reversals), shown apart from the course fee.
 */
export function buildStatement(
  entries: StatementEntry[],
  names: {
    head: Map<string, string>;
    installment: Map<string, string>;
    receipt: Map<string, StatementReceipt>;
    method: (m: string) => string;
  },
  lateEntries: Set<string> = new Set(),
): StatementLine[] {
  const sorted = [...entries].sort((a, b) => a.seq - b.seq);
  const groups = new Map<string, StatementEntry[]>();
  for (const e of sorted) {
    const late = lateEntries.has(e.id);
    const key = e.receipt_id ? `r:${e.receipt_id}:${e.is_reversal}` : `m:${e.created_at}:${e.kind}:${late}:${e.is_reversal}`;
    const g = groups.get(key);
    if (g) g.push(e);
    else groups.set(key, [e]);
  }
  const lines: StatementLine[] = [];
  let balance = 0;
  for (const [key, items] of groups) {
    const first = items[0];
    const kind: StatementLine["kind"] = first.kind === "charge" && lateEntries.has(first.id) ? "late_fee" : first.kind;
    const signed = items.reduce((t, e) => t + Number(e.signed_amount ?? 0), 0);
    balance += signed;
    const installments = uniq(items.map((e) => names.installment.get(e.installment_id) ?? ""));
    const heads = uniq(items.map((e) => names.head.get(e.fee_head_id) ?? ""));
    let detail: string;
    if (first.receipt_id) {
      const r = names.receipt.get(first.receipt_id);
      detail = r ? say(`Receipt ${r.receipt_no} · ${names.method(r.method)}`, `রসিদ ${r.receipt_no} · ${names.method(r.method)}`) : "";
      if (installments.length) detail += `${detail ? " · " : ""}${installments.join(", ")}`;
    } else {
      detail = [heads.join(", "), installments.join(", ")].filter(Boolean).join(" · ");
      const note = uniq(items.map((e) => e.note ?? "")).join("; ");
      if (kind === "discount" && note) detail += ` (${note})`;
    }
    lines.push({
      key,
      date: first.entry_date,
      kind,
      reversal: first.is_reversal,
      title: TITLES[kind][first.is_reversal ? 1 : 0],
      detail,
      debit: signed > 0 ? signed : 0,
      credit: signed < 0 ? -signed : 0,
      balance,
    });
  }
  return lines;
}

/** Only the lines in a date range, with the balance carried in from before it. */
export function statementWindow(lines: StatementLine[], from: string | null, to: string | null): { opening: number; lines: StatementLine[] } {
  let opening = 0;
  const shown: StatementLine[] = [];
  for (const l of lines) {
    if (from && l.date < from) opening = l.balance;
    else if (!to || l.date <= to) shown.push(l);
  }
  return { opening, lines: shown };
}
