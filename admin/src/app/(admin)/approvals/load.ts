import "server-only";
import { type ApprovalStats, approvalFlags, approvalStats, balanceAfter, type Flag, monthStartDhaka } from "@/lib/approval-inbox";
import { approvalReport, type HistoryParams, historyRange, type ReportRow } from "@/lib/approval-history";
import { countsAsDirectReduction, discountTarget, planOf } from "@/lib/approvals";
import { taka, todayDhaka } from "@/lib/format";
import { ENTRY_KIND_NAMES } from "@/lib/labels";
import { addDays } from "@/lib/money";
import type { Database } from "@/lib/database.types";
import { METHOD_NAMES } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";

type Enums = Database["public"]["Enums"];

export type ApprovalItem = {
  id: string;
  kind: Enums["approval_kind"];
  status: Enums["approval_status"];
  amount: number | null;
  reason: string;
  requestedAt: string;
  requestedBy: string;
  requesterName: string;
  decidedAt: string | null;
  deciderName: string | null;
  decisionNote: string | null;
  student: { id: string; code: string; name: string };
  receipt: {
    id: string;
    no: string;
    amount: number;
    kind: string;
    receivedAt: string;
    receivedBy: string | null;
    reissuedBy: string | null;
  } | null;
  // The amount at stake: the request's own, or the receipt's for a cancellation.
  value: number;
  // Set when approved for less than asked.
  approvedAmount: number | null;
  // A decider asked something and the person who asked has not answered yet.
  questionOpen: boolean;
  // Where a discount lands, or how a refund is paid back.
  detail: string | null;
  balance: number | null;
  // Pending requests only: the balance once approved and what to look at twice.
  after: number | null;
  flags: Flag[];
  money: { charged: number; discounted: number; paid: number } | null;
};

const SELECT =
  "id, kind, status, amount, reason, payload, requested_by, requested_at, decided_by, decided_at, decision_note, approved_amount, question_open, student_id, students!approvals_student_id_fkey(student_code, full_name), receipts!approvals_receipt_id_fkey(id, receipt_no, amount, kind, received_at, received_by, reissued_by), entry_id";

export type ApprovalFilter =
  | { tab: "pending" }
  | { tab: "mine"; userId: string }
  | { tab: "done"; history?: HistoryParams; kind?: Enums["approval_kind"] | null }
  | { tab: "student"; studentId: string }
  | { tab: "receipt"; receiptId: string }
  | { tab: "one"; id: string };

// Requests with the names and amounts the page shows. Staff names, installment labels and fee
// heads come in a second round, since approvals keep only ids.
export async function loadApprovals(filter: ApprovalFilter, limit = 100): Promise<ApprovalItem[]> {
  const supabase = await createClient();
  let q = supabase.from("approvals").select(SELECT);
  if (filter.tab === "pending") q = q.eq("status", "pending").order("requested_at");
  else if (filter.tab === "mine") q = q.eq("requested_by", filter.userId).order("requested_at", { ascending: false });
  else if (filter.tab === "done") {
    q = q.neq("status", "pending").order("decided_at", { ascending: false });
    if (filter.history) {
      const h = filter.history;
      const { start, end } = historyRange(h);
      q = q.gte("decided_at", start).lt("decided_at", end);
      if (h.status) q = q.eq("status", h.status);
      if (h.requester) q = q.eq("requested_by", h.requester);
      if (h.decider) q = q.eq("decided_by", h.decider);
    }
    if (filter.kind) q = q.eq("kind", filter.kind);
  }
  else if (filter.tab === "student") q = q.eq("student_id", filter.studentId).eq("status", "pending").order("requested_at");
  else if (filter.tab === "receipt") q = q.eq("receipt_id", filter.receiptId).eq("status", "pending").order("requested_at");
  else q = q.eq("id", filter.id);
  const { data, error } = await q.limit(limit);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (rows.length === 0) return [];

  const people = [...new Set(rows.flatMap((r) => [r.requested_by, r.decided_by]).filter((x): x is string => !!x))];
  const targets = rows.filter((r) => r.kind === "discount").map((r) => discountTarget(r.payload));
  const installmentIds = [...new Set(targets.map((t) => t.installmentId).filter((x): x is string => !!x))];
  const headIds = targets.map((t) => t.feeHeadId).filter((x): x is string => !!x);
  const entryIds = [...new Set(rows.map((r) => r.entry_id).filter((x): x is string => !!x))];
  const studentIds = [...new Set(rows.filter((r) => r.status === "pending").map((r) => r.student_id))];
  // The same 30-day window as give_discount, for discounts given without approval.
  const since = addDays(todayDhaka(), -29);

  const [staff, installments, entries, balances, recent, waiting] = await Promise.all([
    supabase.from("staff").select("user_id, full_name").in("user_id", people),
    installmentIds.length
      ? supabase.from("student_installments").select("id, label").in("id", installmentIds)
      : Promise.resolve({
          data: [] as { id: string; label: string }[],
          error: null,
        }),
    entryIds.length
      ? supabase.from("ledger_entries").select("id, kind, is_reversal, signed_amount, fee_head_id").in("id", entryIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            kind: Enums["entry_kind"];
            is_reversal: boolean;
            signed_amount: number | null;
            fee_head_id: string;
          }[],
          error: null,
        }),
    studentIds.length
      ? supabase.from("student_balances").select("student_id, balance, charged, discounted, paid, refunded").in("student_id", studentIds)
      : Promise.resolve({
          data: [] as {
            student_id: string;
            balance: number | null;
            charged: number | null;
            discounted: number | null;
            paid: number | null;
            refunded: number | null;
          }[],
          error: null,
        }),
    studentIds.length
      ? supabase
          .from("ledger_entries")
          .select("student_id, kind, is_reversal, approval_id, plan_update_id, amount")
          .in("student_id", studentIds)
          .gte("entry_date", since)
          .in("kind", ["discount", "charge"])
      : Promise.resolve({
          data: [] as {
            student_id: string;
            kind: string;
            is_reversal: boolean;
            approval_id: string | null;
            plan_update_id: string | null;
            amount: number;
          }[],
          error: null,
        }),
    studentIds.length
      ? supabase.from("approvals").select("id, student_id").eq("status", "pending").in("student_id", studentIds)
      : Promise.resolve({
          data: [] as { id: string; student_id: string }[],
          error: null,
        }),
  ]);
  for (const r of [staff, installments, entries, balances, recent, waiting]) if (r.error) throw new Error(r.error.message);
  const entry = new Map((entries.data ?? []).map((e) => [e.id, e]));
  for (const e of entries.data ?? []) headIds.push(e.fee_head_id);
  const heads = headIds.length
    ? await supabase
        .from("fee_heads")
        .select("id, name_bn, name_en")
        .in("id", [...new Set(headIds)])
    : { data: [] as { id: string; name_bn: string; name_en: string }[], error: null };
  if (heads.error) throw new Error(heads.error.message);

  const name = new Map((staff.data ?? []).map((s) => [s.user_id, s.full_name]));
  const label = new Map((installments.data ?? []).map((i) => [i.id, i.label]));
  const head = new Map((heads.data ?? []).map((h) => [h.id, headLabel(h)]));
  const money = new Map((balances.data ?? []).map((b) => [b.student_id, b]));
  const direct = new Map<string, number>();
  for (const e of recent.data ?? []) {
    if (countsAsDirectReduction(e)) direct.set(e.student_id, (direct.get(e.student_id) ?? 0) + Number(e.amount));
  }
  const now = new Date();

  return rows.map((r) => {
    let detail: string | null = null;
    if (r.kind === "discount") {
      const t = discountTarget(r.payload);
      detail = t.installmentId
        ? say(`Instalment: ${label.get(t.installmentId) ?? "—"}`, `কিস্তি: ${label.get(t.installmentId) ?? "—"}`)
        : t.feeHeadId
          ? say(`Fee head: ${head.get(t.feeHeadId) ?? "—"}`, `ফি হেড: ${head.get(t.feeHeadId) ?? "—"}`)
          : say("From the whole balance", "পুরো বাকি থেকে");
    } else if (r.kind === "refund") {
      const method = (r.payload as Record<string, unknown> | null)?.method;
      detail = typeof method === "string" && method in METHOD_NAMES ? say(`Refund by: ${METHOD_NAMES[method as Enums["payment_method"]]}`, `ফেরত: ${METHOD_NAMES[method as Enums["payment_method"]]}`) : null;
    } else if (r.kind === "reverse_entry" && r.entry_id) {
      const e = entry.get(r.entry_id);
      if (e) detail = `${e.is_reversal ? say("Reversed ", "উল্টানো ") : ""}${ENTRY_KIND_NAMES[e.kind]}: ${head.get(e.fee_head_id) ?? "—"}`;
    } else if (r.kind === "student_plan") {
      const p = planOf(r.payload);
      detail = p.total !== null && p.baseTotal !== null ? say(`Own plan ${taka(p.total)} (usual plan ${taka(p.baseTotal)})`, `নিজস্ব প্ল্যান ${taka(p.total)} (মূল প্ল্যান ${taka(p.baseTotal)})`) : say("Own plan", "নিজস্ব প্ল্যান");
    }
    const value = Number(r.amount ?? r.receipts?.amount ?? 0);
    const receipt = r.receipts
      ? {
          id: r.receipts.id,
          no: r.receipts.receipt_no,
          amount: r.receipts.amount,
          kind: r.receipts.kind,
          receivedAt: r.receipts.received_at,
          receivedBy: r.receipts.received_by,
          reissuedBy: r.receipts.reissued_by,
        }
      : null;
    const m = r.status === "pending" ? money.get(r.student_id) : undefined;
    const bal = m ? Number(m.balance ?? 0) : null;
    const sums = m
      ? {
          charged: Number(m.charged ?? 0),
          discounted: Number(m.discounted ?? 0),
          paid: Number(m.paid ?? 0) - Number(m.refunded ?? 0),
        }
      : null;
    const e = r.entry_id ? entry.get(r.entry_id) : undefined;
    return {
      id: r.id,
      kind: r.kind,
      status: r.status,
      amount: r.amount,
      reason: r.reason,
      requestedAt: r.requested_at,
      requestedBy: r.requested_by,
      requesterName: name.get(r.requested_by) ?? say("Unknown", "অজানা"),
      decidedAt: r.decided_at,
      deciderName: r.decided_by ? (name.get(r.decided_by) ?? say("Unknown", "অজানা")) : null,
      decisionNote: r.decision_note,
      student: {
        id: r.student_id,
        code: r.students?.student_code ?? "",
        name: r.students?.full_name ?? "",
      },
      receipt,
      value,
      approvedAmount: r.approved_amount,
      questionOpen: r.question_open,
      detail,
      balance: bal,
      money: sums,
      after:
        bal === null
          ? null
          : balanceAfter(r.kind, value, bal, {
              entrySigned: e?.signed_amount ?? null,
              receiptKind: receipt?.kind,
              planTotal: r.kind === "student_plan" ? planOf(r.payload).total : null,
            }),
      flags:
        bal === null || !sums
          ? []
          : approvalFlags({
              kind: r.kind,
              value,
              requestedBy: r.requested_by,
              ...sums,
              balance: bal,
              recentDirect: direct.get(r.student_id) ?? 0,
              otherPending: (waiting.data ?? []).filter((w) => w.student_id === r.student_id && w.id !== r.id).length,
              receipt: receipt
                ? {
                    receivedAt: receipt.receivedAt,
                    receivedBy: receipt.receivedBy,
                    reissuedBy: receipt.reissuedBy,
                  }
                : null,
              now,
            }),
    };
  });
}

// The menu's badge: for those who decide, every request waiting; for everyone else, their own
// requests with a question to answer.
export async function pendingApprovalCount(forUser?: string): Promise<number> {
  const supabase = await createClient();
  let q = supabase.from("approvals").select("id", { count: "exact", head: true }).eq("status", "pending");
  if (forUser) q = q.eq("requested_by", forUser).eq("question_open", true);
  const { count, error } = await q;
  if (error) return 0;
  return count ?? 0;
}

export type ApprovalDetail = {
  course: string | null;
  batch: string | null;
  overdue: { amount: number; since: string } | null;
  // The student's other requests, newest first.
  history: {
    id: string;
    kind: Enums["approval_kind"];
    status: Enums["approval_status"];
    value: number;
    at: string;
  }[];
  // What the person who asked has asked for this month.
  requester: {
    total: number;
    approved: number;
    rejected: number;
    pending: number;
  };
  // Questions from deciders and the answers, oldest first.
  thread: { id: string; kind: "question" | "answer"; body: string; at: string; author: string }[];
};

// What the open request's side panel shows beyond the card itself.
export async function loadApprovalDetail(item: ApprovalItem): Promise<ApprovalDetail> {
  const supabase = await createClient();
  const [student, overdue, history, asked, messages] = await Promise.all([
    supabase.from("students").select("courses(name), batches(name)").eq("id", item.student.id).maybeSingle(),
    supabase.from("installment_balances").select("balance, due_on").eq("student_id", item.student.id).eq("status", "overdue"),
    supabase
      .from("approvals")
      .select("id, kind, status, amount, requested_at, receipts!approvals_receipt_id_fkey(amount)")
      .eq("student_id", item.student.id)
      .neq("id", item.id)
      .order("requested_at", { ascending: false })
      .limit(5),
    supabase.from("approvals").select("status").eq("requested_by", item.requestedBy).gte("requested_at", monthStartDhaka(todayDhaka())),
    supabase.from("approval_messages").select("id, kind, body, created_at, author").eq("approval_id", item.id).order("created_at"),
  ]);
  for (const r of [student, overdue, history, asked, messages]) if (r.error) throw new Error(r.error.message);
  const authors = [...new Set((messages.data ?? []).map((m) => m.author))];
  const names = authors.length ? await supabase.from("staff").select("user_id, full_name").in("user_id", authors) : { data: [] };
  const who = new Map((names.data ?? []).map((n) => [n.user_id, n.full_name]));
  const late = overdue.data ?? [];
  const count = (s: string) => (asked.data ?? []).filter((a) => a.status === s).length;
  return {
    course: student.data?.courses?.name ?? null,
    batch: student.data?.batches?.name ?? null,
    overdue: late.length
      ? {
          amount: late.reduce((s, i) => s + Number(i.balance ?? 0), 0),
          since: late.map((i) => i.due_on).sort()[0],
        }
      : null,
    history: (history.data ?? []).map((h) => ({
      id: h.id,
      kind: h.kind,
      status: h.status,
      value: Number(h.amount ?? h.receipts?.amount ?? 0),
      at: h.requested_at,
    })),
    thread: (messages.data ?? []).map((m) => ({
      id: m.id,
      kind: m.kind === "answer" ? ("answer" as const) : ("question" as const),
      body: m.body,
      at: m.created_at,
      author: who.get(m.author) ?? say("Unknown", "অজানা"),
    })),
    requester: {
      total: (asked.data ?? []).length,
      approved: count("approved"),
      rejected: count("rejected"),
      pending: count("pending"),
    },
  };
}

// The numbers along the top: the queue and this month's decisions.
export async function loadApprovalStats(): Promise<ApprovalStats> {
  const supabase = await createClient();
  const [pending, decided] = await Promise.all([
    supabase
      .from("approvals")
      .select("kind, amount, requested_at, students!approvals_student_id_fkey(full_name), receipts!approvals_receipt_id_fkey(amount)")
      .eq("status", "pending"),
    supabase
      .from("approvals")
      .select("kind, status, amount, requested_at, decided_at")
      .neq("status", "pending")
      .gte("decided_at", monthStartDhaka(todayDhaka())),
  ]);
  for (const r of [pending, decided]) if (r.error) throw new Error(r.error.message);
  return approvalStats(
    (pending.data ?? []).map((p) => ({
      kind: p.kind,
      value: Number(p.amount ?? p.receipts?.amount ?? 0),
      requestedAt: p.requested_at,
      studentName: p.students?.full_name ?? "",
    })),
    (decided.data ?? []).map((d) => ({
      kind: d.kind,
      status: d.status,
      amount: d.amount,
      requestedAt: d.requested_at,
      decidedAt: d.decided_at,
    })),
  );
}

// Everyone's name, for the history's pickers and the report.
export async function loadStaffNames(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").select("user_id, full_name").order("full_name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({ id: s.user_id, name: s.full_name }));
}

// Per staff member, over the requests decided in the range (all kinds and outcomes).
export async function loadApprovalReport(h: HistoryParams): Promise<{ rows: ReportRow[]; capped: boolean }> {
  const supabase = await createClient();
  const { start, end } = historyRange(h);
  const MAX = 5000;
  const { data, error } = await supabase
    .from("approvals")
    .select("requested_by, decided_by, kind, status, amount, approved_amount")
    .neq("status", "pending")
    .gte("decided_at", start)
    .lt("decided_at", end)
    .limit(MAX);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  return {
    rows: approvalReport(
      rows.map((a) => ({
        requestedBy: a.requested_by,
        decidedBy: a.decided_by,
        kind: a.kind,
        status: a.status,
        amount: a.amount,
        approvedAmount: a.approved_amount,
      })),
    ),
    capped: rows.length >= MAX,
  };
}
