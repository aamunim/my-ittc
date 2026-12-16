// Pure helpers for the counter screen: which installments an amount covers, what a click on an
// installment makes the amount, change for cash, and the cashier's own day by method.

// Amounts carry paisa; round sums to two places so 0.1 + 0.2 stays 0.3.
const roundTaka = (n: number) => Math.round(n * 100) / 100;

export type Cover = "full" | "part" | "none";

// Money is paid oldest installment first (record_payment), so an amount covers a run of
// installments from the oldest: some in full, then maybe one in part.
export function coverage(balances: number[], amount: number | null): Cover[] {
  let left = amount ?? 0;
  return balances.map((b) => {
    if (left <= 0) return "none";
    const c: Cover = left >= b ? "full" : "part";
    left = roundTaka(left - b);
    return c;
  });
}

// The total of installments 0..i.
export function amountThrough(balances: number[], i: number): number {
  return roundTaka(balances.slice(0, i + 1).reduce((t, b) => t + b, 0));
}

// A click on installment i: pay through it; a second click on the last one paid in full steps
// back one.
export function clickInstallment(balances: number[], i: number, amount: number | null): number {
  const through = amountThrough(balances, i);
  return amount === through ? amountThrough(balances, i - 1) : through;
}

// Change to hand back; null while what was given is not yet enough.
export function changeDue(given: number | null, amount: number | null): number | null {
  if (given === null || amount === null || given < amount) return null;
  return roundTaka(given - amount);
}

// "+500", "+1000": the next round sum at or above the amount, so the change is quick to count.
export function nextRound(amount: number, step: number): number {
  return Math.ceil(amount / step) * step;
}

export type MyRow = { amount: number; method: string };

export function tallyByMethod(rows: MyRow[]): { total: number; count: number; byMethod: { method: string; amount: number }[] } {
  const by = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    total = roundTaka(total + r.amount);
    by.set(r.method, roundTaka((by.get(r.method) ?? 0) + r.amount));
  }
  const byMethod = [...by].map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount);
  return { total, count: rows.length, byMethod };
}

// F1–F4 pick the four common methods; the rest are a click away.
export const METHOD_KEYS: Record<string, "cash" | "bkash" | "nagad" | "bank"> = { F1: "cash", F2: "bkash", F3: "nagad", F4: "bank" };

// The order money goes in: the chosen installment first (record_payment's p_installment_id),
// then the rest oldest first. Positions into the shown list.
export function payOrder(count: number, first: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i);
  return first >= 0 && first < count ? [first, ...all.filter((i) => i !== first)] : all;
}
