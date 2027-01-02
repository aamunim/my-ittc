import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ApprovalCard } from "@/app/(admin)/approvals/approval-card";
import { loadApprovals } from "@/app/(admin)/approvals/load";
import {
  cancelReceiptNow,
  reissueReceipt,
  requestReceiptCancel,
  requestRefund,
} from "@/app/(admin)/fees/money-actions";
import { ReceiptView } from "@/components/receipt-view";
import { Badge, btn } from "@/components/ui";
import { isRefundMethod } from "@/lib/approvals";
import { requireStaff } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { getInstitution } from "@/lib/institution-load";
import { bnDateTime, bnNumber, taka } from "@/lib/format";
import { METHOD_NAMES, PRINTED_METHOD_NAMES, isPurpose, purposeName } from "@/lib/labels";
import { formerDetails, formerHref } from "@/lib/other-pay";
import { PAGE_MARGIN, PAGE_SIZE, toTemplate } from "@/lib/receipt-template";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { AutoPrint } from "./auto-print";
import { PrintButton } from "./print-button";
import { PrintLog } from "./print-log";
import { PrintOnOpen } from "./print-on-open";
import { ReceiptRequests } from "./receipt-requests";
import { ReissueForm } from "./reissue-form";
import { SuccessNotice } from "@/components/toast";
import { plural, say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Receipt", "রসিদ") };
}

const DONE: Record<string, string> = {
  get cancel() {
    return say("The request to cancel has gone for approval. The receipt is cancelled once someone else approves.", "বাতিলের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে রসিদ বাতিল হবে।");
  },
  get cancelled() {
    return say("The receipt is cancelled.", "রসিদটি বাতিল হয়েছে।");
  },
  get refund() {
    return say("The request for a refund has gone for approval. The refund receipt is made once someone else approves.", "ফেরতের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে ফেরতের রসিদ তৈরি হবে।");
  },
  get reissued() {
    return say("The right receipt has been given. The wrong one is cancelled and stays in the register with its number; the two are linked.", "সঠিক রসিদ দেওয়া হয়েছে। ভুল রসিদটি বাতিল হয়ে নম্বরসহ রেজিস্টারে আছে, দুটো রসিদ একে অপরের সাথে জোড়া।");
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The verify link in the QR: the panel's own public /verify page.
async function verifyUrl(token: string): Promise<string> {
  const h = await headers();
  return `${publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"))}/verify/${token}`;
}

export default async function ReceiptPage({
  params,
  searchParams,
}: PageProps<"/receipts/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const isNew = sp.new === "1";
  const printNow = sp.print === "1";
  const ask = sp.ask === "cancel" || sp.ask === "refund" ? sp.ask : null;
  const done =
    typeof sp.done === "string" && Object.hasOwn(DONE, sp.done)
      ? DONE[sp.done]
      : null;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  const { data: r, error } = await supabase
    .from("receipts")
    .select(
      "id, receipt_no, kind, purpose, amount, method, refund_of, reference, note, received_at, received_by, verify_token, cancelled_at, cancelled_by, cancel_reason, external_receipt_no, import_batch_id, student_id, template_version_id, replaces_id, reissued_by, students(student_code, full_name, former, courses(name), batches(name))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!r) notFound();

  const [
    lines,
    balance,
    people,
    refunds,
    original,
    pending,
    institution,
    design,
    paper,
    replaced,
    replacedBy,
    prints,
    items,
    former,
    oldLeft,
    rule,
  ] = await Promise.all([
    supabase
      .from("ledger_entries")
      .select(
        "amount, student_installments(seq, label), fee_heads(name_bn, sort_order)",
      )
      .eq("receipt_id", r.id)
      .eq("is_reversal", false),
    supabase
      .from("student_balances")
      .select("balance")
      .eq("student_id", r.student_id)
      .maybeSingle(),
    supabase.from("staff").select("user_id, full_name"),
    supabase
      .from("receipts")
      .select("id, receipt_no, amount, method, received_at, cancelled_at")
      .eq("refund_of", r.id)
      .order("received_at"),
    r.refund_of
      ? supabase
          .from("receipts")
          .select("id, receipt_no, amount, received_at")
          .eq("id", r.refund_of)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    loadApprovals({ tab: "receipt", receiptId: r.id }),
    getInstitution(),
    // The design version the receipt was issued with; none: the built-in design.
    r.template_version_id
      ? supabase
          .from("receipt_template_versions")
          .select("version, config, receipt_templates(name)")
          .eq("id", r.template_version_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("receipt_paper_checks")
      .select("checked_at, checked_by, how")
      .eq("receipt_id", r.id)
      .maybeSingle(),
    r.replaces_id
      ? supabase.from("receipts").select("id, receipt_no").eq("id", r.replaces_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("receipts").select("id, receipt_no").eq("replaces_id", r.id).maybeSingle(),
    supabase
      .from("receipt_prints")
      .select("printed_at, printed_by")
      .eq("receipt_id", r.id)
      .order("printed_at", { ascending: false })
      .limit(5),
    supabase.from("receipt_items").select("line, name_bn, amount").eq("receipt_id", r.id).order("line"),
    supabase.from("former_students").select("roll, course, session").eq("student_id", r.student_id).maybeSingle(),
    supabase.rpc("former_due_left", { p_student_id: r.student_id }),
    supabase.from("app_settings").select("app_hide_fees").single(),
  ]);
  const template = toTemplate(design.data?.config);
  const templateName = design.data?.receipt_templates?.name ?? null;
  const templateVersion = design.data?.version ?? null;
  for (const x of [lines, balance, people, refunds, original, paper, replaced, replacedBy, prints, items, former, oldLeft, rule])
    if (x.error) throw new Error(x.error.message);
  const who = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));
  const receiverName = r.received_by ? (who.get(r.received_by) ?? null) : null;
  const activeRefunds = (refunds.data ?? []).filter((x) => !x.cancelled_at);
  const refunded = activeRefunds.reduce((sum, x) => sum + Number(x.amount), 0);
  const refundable = Math.max(
    0,
    Math.round((Number(r.amount) - refunded) * 100) / 100,
  );
  const canAsk = can(staff.role, "approve") && !r.cancelled_at;
  const cancelPending = pending.some((p) => p.kind === "cancel_receipt");
  // A super admin cancels at once, except a receipt they took or corrected themselves (that one still asks).
  const cancelNow = can(staff.role, "cancelReceiptNow") && r.received_by !== staff.id && r.reissued_by !== staff.id;
  // Correct a wrong payment receipt: a super admin cancels and reissues in one step; once it is
  // cancelled (e.g. after approval), anyone who takes payments issues the right one.
  const reissue =
    r.purpose === "fee" && r.kind === "payment" && !replacedBy.data && activeRefunds.length === 0
      ? r.cancelled_at
        ? can(staff.role, "takePayment")
          ? "after"
          : null
        : cancelNow
          ? "now"
          : null
      : null;
  const reissued = sp.done === "reissued";
  const { count: printCount, error: printError } = await supabase
    .from("receipt_prints")
    .select("id", { count: "exact", head: true })
    .eq("receipt_id", r.id);
  if (printError) throw new Error(printError.message);
  const printed = printCount ?? 0;

  const purpose = isPurpose(r.purpose) ? r.purpose : "fee";
  const oldDueLeft = oldLeft.data === null ? null : Number(oldLeft.data);
  const itemRows = (items.data ?? []).map((i) => ({ text: i.name_bn, amount: Number(i.amount) }));
  const feeRows = (lines.data ?? [])
    .map((l) => ({
      seq: l.student_installments?.seq ?? 0,
      sort: l.fee_heads?.sort_order ?? 0,
      text: `${l.student_installments?.label ?? "—"} · ${l.fee_heads?.name_bn ?? "—"}`,
      amount: Number(l.amount),
    }))
    .sort((a, b) => a.seq - b.seq || a.sort - b.sort);
  const qr = await QRCode.toString(await verifyUrl(r.verify_token), {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
  });
  const s = r.students;
  const personHref = s?.former ? formerHref(r.student_id, s.student_code, can(staff.role, "takePayment")) : `/students/${r.student_id}`;

  const paperCheck = paper.data;
  const status = r.cancelled_at
    ? {
        label: say("Cancelled", "বাতিল"),
        tone: "bad" as const,
        ring: "border-bad/30 bg-bad-soft",
      }
    : r.kind === "refund"
      ? {
          label: say("Refund receipt", "ফেরতের রসিদ"),
          tone: "warn" as const,
          ring: "border-warn-line bg-warn-soft",
        }
      : refunded > 0
        ? {
            label: refundable > 0 ? say("Partly refunded", "আংশিক ফেরত") : say("Fully refunded", "পুরো ফেরত"),
            tone: "warn" as const,
            ring: "border-warn-line bg-warn-soft",
          }
        : {
            label: say("Valid", "ঠিক আছে"),
            tone: "ok" as const,
            ring: "border-ok-line bg-ok-soft",
          };

  return (
    <>
      <PrintLog receiptId={r.id} />
      {printNow && !isNew && !r.cancelled_at ? <PrintOnOpen /> : null}
      {isNew &&
      sp.next === "1" &&
      !r.cancelled_at &&
      can(staff.role, "takePayment") ? (
        <AutoPrint receiptId={r.id} />
      ) : null}
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <nav aria-label={say("You are here", "অবস্থান")} className="text-[13px] text-muted">
          <Link href={personHref} className="hover:text-ink">
            {s?.full_name ?? say("Student", "স্টুডেন্ট")}
          </Link>{say(" › Receipts ", " › রসিদ ")}<span className="font-mono">{r.receipt_no}</span>
        </nav>
        <span className="flex-1" />
        <PrintButton />
        {can(staff.role, "takePayment") ? (
          <Link href="/counter" className={btn.secondary}>
            {say("Next student", "পরের স্টুডেন্ট")}
          </Link>
        ) : null}
      </div>
      {isNew && !reissued && !r.cancelled_at ? (
        <div className="print:hidden">
          <SuccessNotice>
            {say(`${taka(r.amount)} taken, receipt ${r.receipt_no}.`, `${taka(r.amount)} নেওয়া হয়েছে, রসিদ ${r.receipt_no}।`)}
          </SuccessNotice>
        </div>
      ) : null}
      {done ? (
        <div className="print:hidden">
          <SuccessNotice>{done}</SuccessNotice>
        </div>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] print:block">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="rounded-[20px] bg-[#e8eef2] p-3 sm:p-6 print:bg-transparent print:p-0">
            <div className="mx-auto max-w-3xl rounded-xl bg-white shadow-[0_8px_30px_#13202b1f] print:max-w-none print:rounded-none print:shadow-none">
              <style>{`@media print { @page { size: ${PAGE_SIZE[template.paper]}; margin: ${PAGE_MARGIN[template.paper]}; } }`}</style>
              <ReceiptView
                template={template}
                institution={institution}
                qr={qr}
                data={{
                  kind: r.kind,
                  purpose,
                  receipt_no: r.receipt_no,
                  received_at: r.received_at,
                  student_name: s?.full_name ?? "",
                  student_code: s?.student_code ?? "",
                  course: s?.former ? formerDetails(former.data, "রোল") || null : (s?.courses?.name ?? null),
                  batch: s?.batches?.name ?? null,
                  rows: purpose === "fee" ? feeRows : itemRows,
                  amount: Number(r.amount),
                  method: PRINTED_METHOD_NAMES[r.method],
                  reference: r.reference,
                  note: r.note,
                  // Not on paper while the amounts are covered: whoever sees it would learn what is left.
                  balance: purpose === "fee" && !rule.data?.app_hide_fees ? Number(balance.data?.balance ?? 0) : null,
                  old_due_left: purpose === "old_due" ? oldDueLeft : null,
                  receiver: receiverName ?? (r.received_by ? "—" : "অনলাইন"),
                  external_receipt_no: r.external_receipt_no,
                  cancelled: Boolean(r.cancelled_at),
                  cancel_reason: r.cancel_reason,
                  replaces_no: replaced.data?.receipt_no ?? null,
                  replaced_by_no: replacedBy.data?.receipt_no ?? null,
                  print_no: printed + 1,
                }}
              />
            </div>
            <p className="mt-3 text-center text-[12px] text-muted print:hidden">
              {say(`Design: ${templateName ?? "The panel's own design"}${templateVersion ? ` · version ${templateVersion}` : ""}`, `নকশা: ${templateName ?? "প্যানেলের নিজস্ব নকশা"}${templateVersion ? ` · সংস্করণ ${templateVersion}` : ""}`)}
            </p>
          </div>
          {pending.length > 0 ? (
            <section
              id="requests"
              className="flex scroll-mt-4 flex-col gap-2.5 print:hidden"
            >
              <h2 className="text-[16.5px] font-bold">{say("Requests waiting", "অপেক্ষমাণ অনুরোধ")}</h2>
              {pending.map((item) => (
                <ApprovalCard
                  key={item.id}
                  item={item}
                  userId={staff.id}
                  canDecide={can(staff.role, "approve")}
                  showStudent={false}
                />
              ))}
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-3 print:hidden">
          <section className={`rounded-[20px] border p-4 ${status.ring}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-muted">{say("Status", "অবস্থা")}</span>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
            <div
              className={`mt-1 text-[26px] font-bold ${r.cancelled_at ? "text-muted line-through" : ""}`}
            >
              {r.kind === "refund" ? "− " : ""}
              {taka(r.amount)}
            </div>
            <dl className="mt-2 grid gap-1 text-[13.5px]">
              <Row label={say("For what", "কিসের টাকা")}>{purposeName(purpose)}</Row>
              <Row label={say("Method", "মাধ্যম")}>
                {METHOD_NAMES[r.method]}
                {r.reference ? ` · ${r.reference}` : ""}
              </Row>
              <Row label={say("Time", "সময়")}>{bnDateTime(r.received_at)}</Row>
              <Row label={say("Taken by", "নিয়েছেন")}>
                {receiverName ?? (r.received_by ? "—" : say("Online", "অনলাইন"))}
              </Row>
              {r.external_receipt_no ? (
                <Row label={say("Earlier number", "আগের নম্বর")}>{r.external_receipt_no}</Row>
              ) : null}
              <Row label={say("Printed", "প্রিন্ট")}>
                {printed === 0 ? (
                  say("Not yet (the next one is the original)", "এখনো হয়নি (পরেরটা মূল কপি)")
                ) : (
                  <span title={(prints.data ?? []).map((p) => `${bnDateTime(p.printed_at)} · ${who.get(p.printed_by) ?? "—"}`).join("\n")}>
                    {say(`${bnNumber(printed)} ${plural(bnNumber(printed), "time", "times")} · last ${bnDateTime(prints.data?.[0]?.printed_at ?? r.received_at)}${prints.data?.[0] && who.get(prints.data[0].printed_by) ? ` · ${who.get(prints.data[0].printed_by)}` : ""}`, `${bnNumber(printed)}বার · শেষ ${bnDateTime(prints.data?.[0]?.printed_at ?? r.received_at)}${prints.data?.[0] && who.get(prints.data[0].printed_by) ? ` · ${who.get(prints.data[0].printed_by)}` : ""}`)}
                  </span>
                )}
              </Row>
            </dl>
            {r.cancelled_at ? (
              <div className="mt-3 rounded-xl bg-white/70 p-3 text-[13.5px] text-bad">
                <b>{say("Cancelled", "বাতিল হয়েছে")}</b> {bnDateTime(r.cancelled_at)}
                {r.cancelled_by && who.get(r.cancelled_by)
                  ? ` · ${who.get(r.cancelled_by)}`
                  : ""}
                {r.cancel_reason ? (
                  <div className="mt-0.5">{say(`Reason: ${r.cancel_reason}`, `কারণ: ${r.cancel_reason}`)}</div>
                ) : null}
                <div className="mt-0.5 text-[12.5px] text-muted">
                  {say("This receipt's money is not counted anywhere.", "এই রসিদের টাকা কোনো হিসাবে ধরা হয় না।")}
                </div>
              </div>
            ) : null}
            {replacedBy.data ? (
              <p className="mt-2 text-[13.5px]">
                {say("Corrected: ", "সংশোধিত: ")}
                <Link href={`/receipts/${replacedBy.data.id}`} className={`${btn.link} font-mono`}>
                  {replacedBy.data.receipt_no}
                </Link>{say(" (the right receipt)", " (সঠিক রসিদ)")}
              </p>
            ) : null}
            {replaced.data ? (
              <p className="mt-2 text-[13.5px]">
                <Link href={`/receipts/${replaced.data.id}`} className={`${btn.link} font-mono`}>
                  {replaced.data.receipt_no}
                </Link>
                {say(": given in its place (that one is cancelled)", "-এর বদলে দেওয়া (সেটি বাতিল)")}
                {r.reissued_by ? (
                  <span className="block text-[12.5px] text-muted">
                    {say(`Corrected by ${who.get(r.reissued_by) ?? "—"}. The time and the receiver are the same as on the earlier receipt.`, `সংশোধন করেছেন ${who.get(r.reissued_by) ?? "—"}। টাকা নেওয়ার সময় আর গ্রহণকারী আগের রসিদের মতোই।`)}
                  </span>
                ) : null}
              </p>
            ) : null}
          </section>

          <section className="rounded-[20px] border border-line bg-card p-4">
            <h2 className="text-[15px] font-bold">{say("Office copy", "অফিস কপি")}</h2>
            {paperCheck ? (
              <p className="mt-1 text-[13.5px]">
                <Badge tone="ok">{say("Matched", "মিলেছে")}</Badge>{" "}
                {bnDateTime(paperCheck.checked_at)}
                {who.get(paperCheck.checked_by)
                  ? ` · ${who.get(paperCheck.checked_by)}`
                  : ""}
                <span className="block text-[12.5px] text-muted">
                  {paperCheck.how === "scan"
                    ? say("Matched by scanning", "স্ক্যান করে মেলানো")
                    : say("Matched by hand", "হাতে টিক দিয়ে মেলানো")}
                </span>
              </p>
            ) : r.cancelled_at || r.import_batch_id || r.method === "online" ? (
              <p className="mt-1 text-[13.5px] text-muted">
                {r.cancelled_at
                  ? say("Papers of cancelled receipts need no matching.", "বাতিল রসিদের কাগজ মেলাতে হয় না।")
                  : r.method === "online"
                    ? say("Papers of online receipts need no matching.", "অনলাইন রসিদের কাগজ মেলাতে হয় না।")
                    : say("An old receipt brought in by import.", "ইমপোর্ট করা পুরনো রসিদ।")}
              </p>
            ) : (
              <p className="mt-1 text-[13.5px]">
                <Badge tone="warn">{say("Not matched yet", "এখনো মেলানো হয়নি")}</Badge>{" "}
                {can(staff.role, "takePayment") ? (
                  <Link
                    href="/counter/papers"
                    className={`${btn.link} text-[13px]`}
                  >
                    {say("Match papers →", "কাগজ মেলান →")}
                  </Link>
                ) : null}
              </p>
            )}
          </section>

          {original.data || (refunds.data ?? []).length > 0 ? (
            <section className="rounded-[20px] border border-line bg-card p-4">
              <h2 className="text-[15px] font-bold">{say("How the money is linked", "টাকার যোগসূত্র")}</h2>
              <ol className="mt-2 border-l-2 border-line pl-4">
                {original.data ? (
                  <ChainItem
                    href={`/receipts/${original.data.id}`}
                    no={original.data.receipt_no}
                    title={say("Original receipt", "মূল রসিদ")}
                    amount={taka(original.data.amount)}
                    at={original.data.received_at}
                  />
                ) : null}
                <ChainItem
                  here
                  no={r.receipt_no}
                  title={r.kind === "refund" ? say("This refund receipt", "এই ফেরতের রসিদ") : say("This receipt", "এই রসিদ")}
                  amount={`${r.kind === "refund" ? "− " : ""}${taka(r.amount)}`}
                  at={r.received_at}
                />
                {(refunds.data ?? []).map((x) => (
                  <ChainItem
                    key={x.id}
                    href={`/receipts/${x.id}`}
                    no={x.receipt_no}
                    title={
                      x.cancelled_at
                        ? say("Refund (cancelled)", "ফেরত (বাতিল)")
                        : say(`Refund · ${METHOD_NAMES[x.method]}`, `ফেরত · ${METHOD_NAMES[x.method]}`)
                    }
                    amount={`− ${taka(x.amount)}`}
                    at={x.received_at}
                    muted={!!x.cancelled_at}
                  />
                ))}
              </ol>
              {r.kind === "payment" && !r.cancelled_at ? (
                <div className="mt-2 text-[13px]">
                  <span className="block h-1.75 overflow-hidden rounded-full bg-line">
                    <i
                      className="block h-full rounded-full bg-[#e3843a]"
                      style={{
                        width: `${Math.min(100, (refunded / Number(r.amount)) * 100)}%`,
                      }}
                    />
                  </span>
                  <span className="mt-1 block text-muted">
                    {say(`Refunded ${taka(refunded)} · ${taka(refundable)} can still be refunded`, `ফেরত ${taka(refunded)} · আর ফেরত দেওয়া যায় ${taka(refundable)}`)}
                  </span>
                </div>
              ) : null}
            </section>
          ) : null}

          {pending.length > 0 ? (
            <a
              href="#requests"
              className="rounded-[20px] border border-warn-line bg-warn-soft p-4 text-warn hover:brightness-98"
            >
              <b>{say(`${pending.length} ${plural(pending.length, "request", "requests")} waiting`, `${pending.length}টি অনুরোধ অপেক্ষায়`)}</b>
              <span className="block text-[12.5px]">
                {say(`${pending
                  .map((p) =>
                    p.kind === "refund"
                      ? "Refund"
                      : p.kind === "cancel_receipt"
                        ? "Cancelled"
                        : "Other",
                  )
                  .join(", ")} · see below →`, `${pending
                  .map((p) =>
                    p.kind === "refund"
                      ? "ফেরত"
                      : p.kind === "cancel_receipt"
                        ? "বাতিল"
                        : "অন্য",
                  )
                  .join(", ")} · নিচে দেখুন →`)}
              </span>
            </a>
          ) : null}

          {reissue ? (
            <section className="rounded-[20px] border border-line bg-card p-4">
              <h2 className="mb-2 text-[15px] font-bold">{say("Correct a wrong receipt", "ভুল রসিদ সংশোধন")}</h2>
              <div {...(reissue === "now" ? { "data-step-up": true } : {})} className="contents">
                <ReissueForm
                  action={reissueReceipt.bind(null, r.id, reissue === "now")}
                  needsCancel={reissue === "now"}
                  receiptNo={r.receipt_no}
                  initial={{
                    studentCode: s?.student_code ?? "",
                    amount: String(Number(r.amount)),
                    method: r.method,
                    reference: r.reference ?? "",
                  }}
                />
              </div>
            </section>
          ) : null}

          {canAsk ? (
            <section className="rounded-[20px] border border-line bg-card p-4">
              <h2 className="mb-2 text-[15px] font-bold">{cancelNow ? say("Cancel and refund", "বাতিল ও ফেরত") : say("Requests", "অনুরোধ")}</h2>
              <div data-step-up className="contents">
                <ReceiptRequests
                  cancelAction={
                    cancelNow
                      ? cancelReceiptNow.bind(null, r.id)
                      : requestReceiptCancel.bind(null, r.id)
                  }
                  direct={cancelNow}
                  service={purpose === "service"}
                  refundAction={
                    r.kind === "payment" && refundable > 0
                      ? requestRefund.bind(null, r.id)
                      : null
                  }
                  canCancel={cancelNow || !cancelPending}
                  cancelBlocked={
                    activeRefunds.length > 0
                      ? say("Money from this receipt has been refunded. Cancel the refund receipt before cancelling this one.", "এই রসিদ থেকে টাকা ফেরত দেওয়া হয়েছে। রসিদ বাতিল করতে আগে ফেরতের রসিদ বাতিল করুন।")
                      : null
                  }
                  refundable={refundable}
                  defaultMethod={isRefundMethod(r.method) ? r.method : "cash"}
                  initial={
                    ask === "refund" && r.kind === "payment" && refundable > 0
                      ? "refund"
                      : ask === "cancel" && (cancelNow || !cancelPending)
                        ? "cancel"
                        : null
                  }
                />
              </div>
            </section>
          ) : null}

          <Link
            href={personHref}
            className="rounded-[20px] border border-line bg-card p-4 hover:bg-page"
          >
            <span className="text-[12.5px] text-muted">{say("Student", "স্টুডেন্ট")}</span>
            <b className="block">{s?.full_name ?? "—"}</b>
            <span className="text-[12.5px] text-muted">
              <span className="font-mono">{s?.student_code}</span>{s?.former
                ? oldDueLeft === null
                  ? say(" · former student →", " · পুরোনো ছাত্র →")
                  : say(` · earlier dues left ${taka(oldDueLeft)} →`, ` · পূর্বের বকেয়া বাকি ${taka(oldDueLeft)} →`)
                : say(` · due now ${taka(balance.data?.balance ?? 0)} →`, ` · এখন বাকি ${taka(balance.data?.balance ?? 0)} →`)}
            </span>
          </Link>
          {can(staff.role, "viewAudit") ? (
            <Link
              href={`/audit?receipt=${r.id}`}
              className={`${btn.link} px-1 text-sm`}
            >
              {say("All changes to this receipt (audit log) →", "এই রসিদের সব বদল (অডিট লগ) →")}
            </Link>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

function ChainItem({
  href,
  no,
  title,
  amount,
  at,
  here = false,
  muted = false,
}: {
  href?: string;
  no: string;
  title: string;
  amount: string;
  at: string;
  here?: boolean;
  muted?: boolean;
}) {
  const body = (
    <>
      <span
        aria-hidden
        className={`absolute top-1.5 -left-[23px] size-3 rounded-full border-2 ${here ? "border-accent bg-accent" : "border-line bg-card"}`}
      />
      <span className="flex justify-between gap-2">
        <span
          className={`font-mono text-[13.5px] ${muted ? "line-through" : ""}`}
        >
          {no}
        </span>
        <b className="text-[13.5px] whitespace-nowrap">{amount}</b>
      </span>
      <span className="block text-[12px] text-muted">
        {title} · {bnDateTime(at)}
      </span>
    </>
  );
  return (
    <li className={`relative pb-3 last:pb-0 ${muted ? "opacity-60" : ""}`}>
      {href ? (
        <Link href={href} className="block rounded-lg hover:bg-page">
          {body}
        </Link>
      ) : (
        <div className={here ? "rounded-lg bg-accent-soft" : ""}>{body}</div>
      )}
    </li>
  );
}
