import "server-only";
import { discountTarget } from "@/lib/approvals";
import type { Database } from "@/lib/database.types";
import { METHOD_NAMES } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";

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
  receipt: { id: string; no: string; amount: number } | null;
  // Where a discount lands, or how a refund is paid back.
  detail: string | null;
  balance: number | null;
};

const SELECT =
  "id, kind, status, amount, reason, payload, requested_by, requested_at, decided_by, decided_at, decision_note, student_id, students!approvals_student_id_fkey(student_code, full_name), receipts!approvals_receipt_id_fkey(id, receipt_no, amount)";

export type ApprovalFilter =
  | { tab: "pending" }
  | { tab: "mine"; userId: string }
  | { tab: "done" }
  | { tab: "student"; studentId: string }
  | { tab: "receipt"; receiptId: string };

// Requests with the names and amounts the page shows. Staff names, installment labels and fee
// heads come in a second round, since approvals keep only ids.
export async function loadApprovals(filter: ApprovalFilter, limit = 100): Promise<ApprovalItem[]> {
  const supabase = await createClient();
  let q = supabase.from("approvals").select(SELECT);
  if (filter.tab === "pending") q = q.eq("status", "pending").order("requested_at");
  else if (filter.tab === "mine") q = q.eq("requested_by", filter.userId).order("requested_at", { ascending: false });
  else if (filter.tab === "done") q = q.neq("status", "pending").order("decided_at", { ascending: false });
  else if (filter.tab === "student") q = q.eq("student_id", filter.studentId).eq("status", "pending").order("requested_at");
  else q = q.eq("receipt_id", filter.receiptId).eq("status", "pending").order("requested_at");
  const { data, error } = await q.limit(limit);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (rows.length === 0) return [];

  const people = [...new Set(rows.flatMap((r) => [r.requested_by, r.decided_by]).filter((x): x is string => !!x))];
  const targets = rows.filter((r) => r.kind === "discount").map((r) => discountTarget(r.payload));
  const installmentIds = [...new Set(targets.map((t) => t.installmentId).filter((x): x is string => !!x))];
  const headIds = [...new Set(targets.map((t) => t.feeHeadId).filter((x): x is string => !!x))];
  const studentIds = [...new Set(rows.filter((r) => r.status === "pending").map((r) => r.student_id))];

  const [staff, installments, heads, balances] = await Promise.all([
    supabase.from("staff").select("user_id, full_name").in("user_id", people),
    installmentIds.length
      ? supabase.from("student_installments").select("id, label").in("id", installmentIds)
      : Promise.resolve({ data: [] as { id: string; label: string }[], error: null }),
    headIds.length
      ? supabase.from("fee_heads").select("id, name_bn").in("id", headIds)
      : Promise.resolve({ data: [] as { id: string; name_bn: string }[], error: null }),
    studentIds.length
      ? supabase.from("student_balances").select("student_id, balance").in("student_id", studentIds)
      : Promise.resolve({ data: [] as { student_id: string | null; balance: number | null }[], error: null }),
  ]);
  for (const r of [staff, installments, heads, balances]) if (r.error) throw new Error(r.error.message);

  const name = new Map((staff.data ?? []).map((s) => [s.user_id, s.full_name]));
  const label = new Map((installments.data ?? []).map((i) => [i.id, i.label]));
  const head = new Map((heads.data ?? []).map((h) => [h.id, h.name_bn]));
  const balance = new Map((balances.data ?? []).map((b) => [b.student_id, b.balance]));

  return rows.map((r) => {
    let detail: string | null = null;
    if (r.kind === "discount") {
      const t = discountTarget(r.payload);
      detail = t.installmentId
        ? `কিস্তি: ${label.get(t.installmentId) ?? "—"}`
        : t.feeHeadId
          ? `ফি হেড: ${head.get(t.feeHeadId) ?? "—"}`
          : "পুরো বাকি থেকে";
    } else if (r.kind === "refund") {
      const method = (r.payload as Record<string, unknown> | null)?.method;
      detail = typeof method === "string" && method in METHOD_NAMES ? `ফেরত: ${METHOD_NAMES[method as Enums["payment_method"]]}` : null;
    }
    return {
      id: r.id,
      kind: r.kind,
      status: r.status,
      amount: r.amount,
      reason: r.reason,
      requestedAt: r.requested_at,
      requestedBy: r.requested_by,
      requesterName: name.get(r.requested_by) ?? "অজানা",
      decidedAt: r.decided_at,
      deciderName: r.decided_by ? (name.get(r.decided_by) ?? "অজানা") : null,
      decisionNote: r.decision_note,
      student: { id: r.student_id, code: r.students?.student_code ?? "", name: r.students?.full_name ?? "" },
      receipt: r.receipts ? { id: r.receipts.id, no: r.receipts.receipt_no, amount: r.receipts.amount } : null,
      detail,
      balance: balance.get(r.student_id) ?? null,
    };
  });
}

export async function pendingApprovalCount(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase.from("approvals").select("id", { count: "exact", head: true }).eq("status", "pending");
  if (error) return 0;
  return count ?? 0;
}
