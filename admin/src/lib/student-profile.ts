// Plain calculations behind the student page: how much is paid, the running balance, the next
// installment and the history feed. Kept apart from the page so they can be tested.

/** Whole days from `from` to `to`, both YYYY-MM-DD. Positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export type Money = { charged: number; discounted: number; paid: number; refunded: number; balance: number };

/** Share of the fee (after discount) that is paid, 0..100, and the discount's share of the ring. */
export function paidShare(m: Money): { paid: number; discount: number } {
  if (m.charged <= 0) return { paid: 0, discount: 0 };
  const net = Math.max(0, m.paid - m.refunded);
  const paid = Math.min(100, (net / m.charged) * 100);
  const discount = Math.min(100 - paid, (m.discounted / m.charged) * 100);
  return { paid, discount };
}

/** Percent of the fee after discount that is paid, rounded down, for the middle of the ring. */
export function paidPercent(m: Money): number {
  const due = m.charged - m.discounted;
  if (due <= 0) return m.charged > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.floor(((m.paid - m.refunded) / due) * 100)));
}

/**
 * The balance after each entry, newest first. `entries` must be newest first; the newest entry
 * leaves the student's current balance, and each older one leaves that minus what came after it.
 */
export function runningBalances(entries: { signed_amount: number | string | null }[], balance: number): number[] {
  const out: number[] = [];
  let after = balance;
  for (const e of entries) {
    out.push(after);
    after -= Number(e.signed_amount ?? 0);
  }
  return out;
}

export type InstallmentLite = {
  installment_id: string | null;
  label: string | null;
  due_on: string | null;
  balance: number | string | null;
  status: string | null;
};

/** The first installment still owed whose due date is today or later. */
export function nextInstallment<T extends InstallmentLite>(list: T[], today: string): T | null {
  return (
    list.find(
      (i) =>
        i.status !== "paid" && i.status !== "cancelled" && i.status !== "overdue" && Number(i.balance) > 0 && (i.due_on ?? "") >= today,
    ) ?? null
  );
}

/** Installments past their date with money left, oldest first. */
export function overdueInstallments<T extends InstallmentLite>(list: T[]): T[] {
  return list.filter((i) => i.status === "overdue" && Number(i.balance) > 0);
}

export type TimelineTone = "accent" | "ok" | "bad" | "warn";
export type TimelineEvent = {
  at: string; // an ISO time, or a bare date for the admission day
  tone: TimelineTone;
  title: string;
  detail?: string;
  href?: string;
};

/** Newest first, grouped by Dhaka calendar day. */
export function groupByDay(events: TimelineEvent[]): { day: string; events: TimelineEvent[] }[] {
  const sorted = [...events].sort((a, b) => stamp(b.at) - stamp(a.at));
  const days: { day: string; events: TimelineEvent[] }[] = [];
  for (const e of sorted) {
    const day = dhakaDay(e.at);
    const last = days.at(-1);
    if (last && last.day === day) last.events.push(e);
    else days.push({ day, events: [e] });
  }
  return days;
}

function stamp(at: string): number {
  // A bare date sorts as the very start of that day, under anything else that happened on it.
  return /^\d{4}-\d{2}-\d{2}$/.test(at) ? Date.parse(`${at}T00:00:00+06:00`) : Date.parse(at);
}

function dhakaDay(at: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(at));
}

/**
 * Charges and discounts written together (a plan, a late fee, a discount over several
 * installments) share one moment. Folds each run into one item with the entries' total.
 */
export function groupEntries<T extends { created_at: string; kind: string; amount: number | string; is_reversal: boolean }>(
  entries: T[],
): { at: string; kind: string; reversal: boolean; total: number; items: T[] }[] {
  const out: { at: string; kind: string; reversal: boolean; total: number; items: T[] }[] = [];
  for (const e of entries) {
    const g = out.find((x) => x.at === e.created_at && x.kind === e.kind && x.reversal === e.is_reversal);
    if (g) {
      g.items.push(e);
      g.total += Number(e.amount);
    } else out.push({ at: e.created_at, kind: e.kind, reversal: e.is_reversal, total: Number(e.amount), items: [e] });
  }
  return out;
}
