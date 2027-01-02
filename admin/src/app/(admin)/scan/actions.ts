"use server";

import { headers } from "next/headers";
import { requireStaff } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { photoLinks } from "@/lib/photo";
import { can } from "@/lib/roles";
import { receiptNoSearch } from "@/lib/receipt-list";
import { exactLike, parseScan } from "@/lib/scan";
import { type ScanCard, type ScanReply, type ScanResult, type ScanStudent, isRevokeReason } from "@/lib/scan-types";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The hosts the panel is reached at: receipt and card links from any other are not ours. */
async function ourHosts(): Promise<string[]> {
  const h = await headers();
  const seen = [h.get("x-forwarded-host"), h.get("host")].flatMap((v) => (v ? v.split(",") : [])).map((v) => v.trim().toLowerCase());
  try {
    seen.push(new URL(publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"))).host.toLowerCase());
  } catch {
    // No public address set: the request's own host is enough.
  }
  return [...new Set(seen.filter(Boolean))];
}

async function studentSummary(supabase: Supabase, id: string): Promise<ScanStudent | null> {
  const [student, balance, due, paid, card] = await Promise.all([
    supabase
      .from("students")
      .select("id, student_code, full_name, status, photo_path, courses(name), batches(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("student_balances").select("balance").eq("student_id", id).maybeSingle(),
    supabase
      .from("installment_balances")
      .select("label, due_on, balance, status")
      .eq("student_id", id)
      .gt("balance", 0)
      .neq("status", "cancelled")
      .order("due_on")
      .order("seq")
      .limit(50),
    supabase
      .from("receipts")
      .select("amount, received_at")
      .eq("student_id", id)
      .eq("kind", "payment")
      .eq("purpose", "fee")
      .is("cancelled_at", null)
      .order("received_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("student_cards").select("serial").eq("student_id", id).is("revoked_at", null).limit(1).maybeSingle(),
  ]);
  for (const r of [student, balance, due, paid, card]) if (r.error) throw new Error(r.error.message);
  const s = student.data;
  if (!s) return null;
  const rows = due.data ?? [];
  const next = rows.find((r) => r.status !== "overdue") ?? null;
  const photo = s.photo_path ? ((await photoLinks(supabase, [s.photo_path])).get(s.photo_path) ?? null) : null;
  return {
    id: s.id,
    code: s.student_code,
    name: s.full_name,
    status: s.status,
    photo,
    course: s.courses?.name ?? null,
    batch: s.batches?.name ?? null,
    balance: Number(balance.data?.balance ?? 0),
    overdue: rows.filter((r) => r.status === "overdue").reduce((t, r) => t + Number(r.balance), 0),
    nextDue: next ? { label: next.label, dueOn: next.due_on, amount: Number(next.balance) } : null,
    lastPaid: paid.data ? { amount: Number(paid.data.amount), at: paid.data.received_at } : null,
    liveCard: card.data?.serial ?? null,
  };
}

// A receipt by its QR token or its printed number, with what the scan page warns about.
async function receiptResult(supabase: Supabase, by: "verify_token" | "receipt_no", value: string): Promise<ScanResult | null> {
  const base = supabase
    .from("receipts")
    .select(
      "id, receipt_no, kind, amount, method, received_at, received_by, cancelled_at, cancel_reason, student_id, students(full_name, student_code)",
    );
  const { data: r, error } = await (by === "verify_token" ? base.eq("verify_token", value) : base.ilike("receipt_no", exactLike(value))).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!r) return null;
  const [refunds, paper, pending, receiver] = await Promise.all([
    supabase.from("receipts").select("amount").eq("refund_of", r.id).is("cancelled_at", null),
    supabase.from("receipt_paper_checks").select("checked_at").eq("receipt_id", r.id).maybeSingle(),
    supabase.from("approvals").select("kind").eq("receipt_id", r.id).eq("status", "pending"),
    r.received_by
      ? supabase.from("staff").select("full_name").eq("user_id", r.received_by).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const x of [refunds, paper, pending, receiver]) if (x.error) throw new Error(x.error.message);
  const kinds = new Set((pending.data ?? []).map((p) => p.kind as string));
  return {
    type: "receipt",
    receipt: {
      id: r.id,
      no: r.receipt_no,
      kind: r.kind,
      amount: Number(r.amount),
      method: r.method,
      at: r.received_at,
      cancelled: Boolean(r.cancelled_at),
      cancelReason: r.cancel_reason,
      refunded: (refunds.data ?? []).reduce((t, x) => t + Number(x.amount), 0),
      studentId: r.student_id,
      studentName: r.students?.full_name ?? "",
      studentCode: r.students?.student_code ?? "",
      receivedBy: receiver.data?.full_name ?? null,
      online: !r.received_by,
      paperCheckedAt: paper.data?.checked_at ?? null,
      pendingCancel: kinds.has("cancel_receipt"),
      pendingRefund: kinds.has("refund"),
    },
  };
}

async function lookup(supabase: Supabase, raw: string): Promise<ScanResult> {
  const target = parseScan(raw, await ourHosts());
  switch (target.kind) {
    case "link":
      return { type: "foreign", what: "link", host: target.host };
    case "unknown": {
      // A receipt number typed in Bangla digits.
      const no = receiptNoSearch(target.text);
      const receipt = /\d/.test(no) ? await receiptResult(supabase, "receipt_no", no) : null;
      return receipt ?? { type: "not_found", text: target.text.slice(0, 80) };
    }
    case "card": {
      if (target.foreign) return { type: "foreign", what: "card", host: target.foreign };
      const { data, error } = await supabase
        .from("student_cards")
        .select("student_id, serial, issued_at, revoked_at, revoke_reason, revoke_note")
        .eq("token", target.token)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return { type: "fake_card" };
      const student = await studentSummary(supabase, data.student_id);
      if (!student) return { type: "fake_card" };
      const card: ScanCard = {
        serial: data.serial,
        issuedAt: data.issued_at,
        revokedAt: data.revoked_at,
        reason: isRevokeReason(data.revoke_reason) ? data.revoke_reason : null,
        note: data.revoke_note,
      };
      return { type: "student", via: "card", student, card };
    }
    case "exam": {
      // An admit card: its student. Whether they may sit is on the card's own page.
      if (target.foreign) return { type: "foreign", what: "card", host: target.foreign };
      const { data, error } = await supabase.from("exam_students").select("student_id").eq("token", target.token).maybeSingle();
      if (error) throw new Error(error.message);
      const student = data ? await studentSummary(supabase, data.student_id) : null;
      return student ? { type: "student", via: "exam", student, card: null, exam: target.token } : { type: "fake_card" };
    }
    case "student": {
      const { data, error } = await supabase.from("students").select("id").ilike("student_code", exactLike(target.code)).limit(2);
      if (error) throw new Error(error.message);
      if (!data || data.length !== 1) {
        // Not a student ID: maybe a receipt number typed by hand (the QR would not read).
        const no = receiptNoSearch(target.code);
        const receipt = data?.length ? null : no ? await receiptResult(supabase, "receipt_no", no) : null;
        return receipt ?? { type: "not_found", text: target.code };
      }
      const student = await studentSummary(supabase, data[0].id);
      return student ? { type: "student", via: "code", student, card: null } : { type: "not_found", text: target.code };
    }
    case "receipt": {
      if (target.foreign) return { type: "foreign", what: "receipt", host: target.foreign };
      return (await receiptResult(supabase, "verify_token", target.token)) ?? { type: "fake_receipt" };
    }
  }
}

/** What a scanned code is: a student (by ID card or code) or a receipt, with its warnings. */
export async function lookupScan(raw: string): Promise<ScanReply> {
  const staff = await requireStaff();
  const text = typeof raw === "string" ? raw.slice(0, 300) : "";
  const supabase = await createClient();
  let result: ScanResult;
  try {
    result = await lookup(supabase, text);
  } catch {
    result = { type: "error" };
  }
  return {
    raw: text,
    result,
    canTake: can(staff.role, "takePayment"),
    canApprove: can(staff.role, "approve"),
    canCancelNow: can(staff.role, "cancelReceiptNow"),
    canCards: can(staff.role, "idCards"),
  };
}
