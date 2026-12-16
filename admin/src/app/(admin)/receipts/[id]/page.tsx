import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ApprovalCard } from "@/app/(admin)/approvals/approval-card";
import { loadApprovals } from "@/app/(admin)/approvals/load";
import { requestReceiptCancel, requestRefund } from "@/app/(admin)/fees/money-actions";
import { ReceiptView } from "@/components/receipt-view";
import { Notice, btn } from "@/components/ui";
import { isRefundMethod } from "@/lib/approvals";
import { requireStaff } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { getInstitution } from "@/lib/institution-load";
import { taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { PAGE_MARGIN, PAGE_SIZE, toTemplate } from "@/lib/receipt-template";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { AutoPrint } from "./auto-print";
import { PrintButton } from "./print-button";
import { PrintOnOpen } from "./print-on-open";
import { ReceiptRequests } from "./receipt-requests";

export const metadata: Metadata = { title: "রসিদ" };

const DONE: Record<string, string> = {
  cancel: "বাতিলের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে রসিদ বাতিল হবে।",
  refund: "ফেরতের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে ফেরতের রসিদ তৈরি হবে।",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The verify link in the QR: the panel's own public /verify page.
async function verifyUrl(token: string): Promise<string> {
  const h = await headers();
  return `${publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"))}/verify/${token}`;
}

export default async function ReceiptPage({ params, searchParams }: PageProps<"/receipts/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const isNew = sp.new === "1";
  const printNow = sp.print === "1";
  const ask = sp.ask === "cancel" || sp.ask === "refund" ? sp.ask : null;
  const done = typeof sp.done === "string" && Object.hasOwn(DONE, sp.done) ? DONE[sp.done] : null;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  const { data: r, error } = await supabase
    .from("receipts")
    .select(
      "id, receipt_no, kind, amount, method, refund_of, reference, note, received_at, received_by, verify_token, cancelled_at, cancel_reason, external_receipt_no, student_id, template_version_id, students(student_code, full_name, courses(name), batches(name))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!r) notFound();

  const [lines, balance, receiver, refunds, original, pending, institution, design] = await Promise.all([
    supabase
      .from("ledger_entries")
      .select("amount, student_installments(seq, label), fee_heads(name_bn, sort_order)")
      .eq("receipt_id", r.id)
      .eq("is_reversal", false),
    supabase.from("student_balances").select("balance").eq("student_id", r.student_id).maybeSingle(),
    r.received_by
      ? supabase.from("staff").select("full_name").eq("user_id", r.received_by).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("receipts").select("id, receipt_no, amount, received_at, cancelled_at").eq("refund_of", r.id).order("received_at"),
    r.refund_of
      ? supabase.from("receipts").select("id, receipt_no").eq("id", r.refund_of).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    loadApprovals({ tab: "receipt", receiptId: r.id }),
    getInstitution(),
    // The design version the receipt was issued with; none: the built-in design.
    r.template_version_id
      ? supabase.from("receipt_template_versions").select("version, config, receipt_templates(name)").eq("id", r.template_version_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const template = toTemplate(design.data?.config);
  const templateName = design.data?.receipt_templates?.name ?? null;
  const templateVersion = design.data?.version ?? null;
  for (const x of [lines, balance, receiver, refunds, original]) if (x.error) throw new Error(x.error.message);
  const activeRefunds = (refunds.data ?? []).filter((x) => !x.cancelled_at);
  const refunded = activeRefunds.reduce((sum, x) => sum + Number(x.amount), 0);
  const refundable = Math.max(0, Math.round((Number(r.amount) - refunded) * 100) / 100);
  const canAsk = can(staff.role, "approve") && !r.cancelled_at;
  const cancelPending = pending.some((p) => p.kind === "cancel_receipt");

  const rows = (lines.data ?? [])
    .map((l) => ({
      seq: l.student_installments?.seq ?? 0,
      sort: l.fee_heads?.sort_order ?? 0,
      text: `${l.student_installments?.label ?? "—"} · ${l.fee_heads?.name_bn ?? "—"}`,
      amount: Number(l.amount),
    }))
    .sort((a, b) => a.seq - b.seq || a.sort - b.sort);
  const qr = await QRCode.toString(await verifyUrl(r.verify_token), { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  const s = r.students;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {printNow && !isNew && !r.cancelled_at ? <PrintOnOpen /> : null}
        {isNew && sp.next === "1" && !r.cancelled_at && can(staff.role, "takePayment") ? <AutoPrint receiptId={r.id} /> : null}
        {isNew && !r.cancelled_at ? (
          <Notice tone="ok">
            {taka(r.amount)} নেওয়া হয়েছে, রসিদ {r.receipt_no}।
          </Notice>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <PrintButton />
          {can(staff.role, "takePayment") ? (
            <Link href="/counter" className={btn.secondary}>
              পরের স্টুডেন্ট
            </Link>
          ) : null}
          <Link href={`/students/${r.student_id}`} className={btn.secondary}>
            স্টুডেন্টের পাতা
          </Link>
        </div>
      </div>
      {done ? (
        <div className="print:hidden">
          <Notice tone="ok">{done}</Notice>
        </div>
      ) : null}
      {canAsk ? (
        <ReceiptRequests
          cancelAction={requestReceiptCancel.bind(null, r.id)}
          refundAction={r.kind === "payment" && refundable > 0 ? requestRefund.bind(null, r.id) : null}
          canCancel={!cancelPending}
          cancelBlocked={
            activeRefunds.length > 0
              ? "এই রসিদ থেকে টাকা ফেরত দেওয়া হয়েছে। রসিদ বাতিল করতে আগে নিচের ফেরতের রসিদ বাতিল করুন।"
              : null
          }
          refundable={refundable}
          defaultMethod={isRefundMethod(r.method) ? r.method : "cash"}
          initial={ask === "refund" && r.kind === "payment" && refundable > 0 ? "refund" : ask === "cancel" && !cancelPending ? "cancel" : null}
        />
      ) : null}
      {pending.length > 0 ? (
        <section className="flex flex-col gap-2.5 print:hidden">
          <h2 className="text-lg font-semibold">অপেক্ষমাণ অনুরোধ</h2>
          {pending.map((item) => (
            <ApprovalCard key={item.id} item={item} userId={staff.id} canDecide={can(staff.role, "approve")} showStudent={false} />
          ))}
        </section>
      ) : null}
      {(refunds.data ?? []).length > 0 || original.data ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm print:hidden">
          {original.data ? (
            <span>
              যে রসিদের ফেরত:{" "}
              <Link href={`/receipts/${original.data.id}`} className={btn.link}>
                {original.data.receipt_no}
              </Link>
            </span>
          ) : null}
          {(refunds.data ?? []).map((x) => (
            <span key={x.id}>
              ফেরত:{" "}
              <Link href={`/receipts/${x.id}`} className={btn.link}>
                {x.receipt_no}
              </Link>{" "}
              {taka(x.amount)}
              {x.cancelled_at ? " (বাতিল)" : ""}
            </span>
          ))}
        </div>
      ) : null}

      <style>{`@media print { @page { size: ${PAGE_SIZE[template.paper]}; margin: ${PAGE_MARGIN[template.paper]}; } }`}</style>
      <ReceiptView
        template={template}
        institution={institution}
        qr={qr}
        data={{
          kind: r.kind,
          receipt_no: r.receipt_no,
          received_at: r.received_at,
          student_name: s?.full_name ?? "",
          student_code: s?.student_code ?? "",
          course: s?.courses?.name ?? null,
          batch: s?.batches?.name ?? null,
          rows,
          amount: Number(r.amount),
          method: METHOD_NAMES[r.method],
          reference: r.reference,
          note: r.note,
          balance: Number(balance.data?.balance ?? 0),
          receiver: receiver.data?.full_name ?? (r.received_by ? "—" : "অনলাইন"),
          external_receipt_no: r.external_receipt_no,
          cancelled: Boolean(r.cancelled_at),
          cancel_reason: r.cancel_reason,
        }}
      />
      <p className="text-center text-[12px] text-muted print:hidden">
        নকশা: {templateName ?? "প্যানেলের নিজস্ব নকশা"}
        {templateVersion ? ` · সংস্করণ ${templateVersion}` : ""}
      </p>
    </>
  );
}
