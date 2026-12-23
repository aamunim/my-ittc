// The approvals page's history: which decided requests to show, a summary per staff member,
// and the CSV. Dates are Dhaka calendar days on the decision time.
import { addDays, parseDate } from "@/lib/money";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const HISTORY_STATUSES = { get approved() {
    return say("Approved", "অনুমোদিত");
  }, get rejected() {
    return say("Refused", "নাকচ");
  }, get withdrawn() {
    return say("Withdrawn", "তুলে নেওয়া");
  } } as const;
export type HistoryStatus = keyof typeof HISTORY_STATUSES;

export type HistoryParams = {
  from: string;
  to: string;
  status: HistoryStatus | null;
  requester: string | null;
  decider: string | null;
};

// From the address bar. Without dates: this month so far. A reversed range is put right.
export function readHistoryParams(sp: Record<string, string | string[] | undefined>, today: string): HistoryParams {
  const one = (k: string) => {
    const v = sp[k];
    return typeof v === "string" ? v : "";
  };
  let from = parseDate(one("from")) ?? `${today.slice(0, 7)}-01`;
  let to = parseDate(one("to")) ?? today;
  if (from > to) [from, to] = [to, from];
  const status = one("status");
  return {
    from,
    to,
    status: Object.hasOwn(HISTORY_STATUSES, status) ? (status as HistoryStatus) : null,
    requester: UUID.test(one("requester")) ? one("requester") : null,
    decider: UUID.test(one("decider")) ? one("decider") : null,
  };
}

// The filters as query parameters, for links that keep them.
export function historyQuery(p: HistoryParams): [string, string][] {
  const q: [string, string][] = [
    ["from", p.from],
    ["to", p.to],
  ];
  if (p.status) q.push(["status", p.status]);
  if (p.requester) q.push(["requester", p.requester]);
  if (p.decider) q.push(["decider", p.decider]);
  return q;
}

// The range as timestamps: from the first day's start to the day after the last, in Dhaka.
export function historyRange(p: HistoryParams): { start: string; end: string } {
  return { start: `${p.from}T00:00:00+06:00`, end: `${addDays(p.to, 1)}T00:00:00+06:00` };
}

export type ReportInput = {
  requestedBy: string;
  decidedBy: string | null;
  kind: string;
  status: string;
  amount: number | null;
  approvedAmount: number | null;
};

export type ReportRow = {
  staffId: string;
  asked: number; // requests of theirs decided in the range
  approved: number;
  rejected: number;
  withdrawn: number;
  discountAsked: number; // discount amounts they asked for, approved or not
  discountGiven: number; // what was actually given on their discounts
  decided: number; // requests of others they approved or rejected
};

// One row per staff member who asked or decided, most asked first.
export function approvalReport(rows: ReportInput[]): ReportRow[] {
  const by = new Map<string, ReportRow>();
  const row = (id: string) => {
    let r = by.get(id);
    if (!r) {
      r = { staffId: id, asked: 0, approved: 0, rejected: 0, withdrawn: 0, discountAsked: 0, discountGiven: 0, decided: 0 };
      by.set(id, r);
    }
    return r;
  };
  for (const a of rows) {
    const r = row(a.requestedBy);
    r.asked += 1;
    if (a.status === "approved") r.approved += 1;
    else if (a.status === "rejected") r.rejected += 1;
    else if (a.status === "withdrawn") r.withdrawn += 1;
    if (a.kind === "discount") {
      r.discountAsked += Number(a.amount ?? 0);
      if (a.status === "approved") r.discountGiven += Number(a.approvedAmount ?? a.amount ?? 0);
    }
    if (a.decidedBy && (a.status === "approved" || a.status === "rejected")) row(a.decidedBy).decided += 1;
  }
  return [...by.values()].sort((x, y) => y.asked - x.asked || y.decided - x.decided);
}
