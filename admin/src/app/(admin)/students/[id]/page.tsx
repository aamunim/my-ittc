import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { OnlineRecheck } from "@/app/(admin)/online-payments/recheck";
import { ApprovalCard } from "@/app/(admin)/approvals/approval-card";
import { loadApprovals } from "@/app/(admin)/approvals/load";
import { Badge, Card, EmptyState, Table, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { APPROVAL_STATUS, isCancellable } from "@/lib/approvals";
import { bnDate, bnDateTime, bnNumber, taka, todayDhaka } from "@/lib/format";
import { APPROVAL_KIND_NAMES, ENTRY_KIND_NAMES, METHOD_NAMES, STUDENT_STATUS_NAMES } from "@/lib/labels";
import { photoLinks } from "@/lib/photo";
import { type Gateway, ONLINE_STATUS, gatewayName, standing } from "@/lib/online-payments";
import { formerHref, sumTaka } from "@/lib/other-pay";
import { can } from "@/lib/roles";
import { CARD_REVOKE_REASONS, isRevokeReason } from "@/lib/scan-types";
import {
  type Money,
  type TimelineEvent,
  daysBetween,
  groupEntries,
  nextInstallment,
  overdueInstallments,
  runningBalances,
} from "@/lib/student-profile";
import { createClient } from "@/lib/supabase/server";
import { revokeCard } from "./card-actions";
import { type CardRow, CardPanel } from "./card-panel";
import { MoreMenu, type MoreLink } from "./more-menu";
import { OtherAmount } from "./other-amount";
import { PayLink } from "./pay-link";
import { AppLoginCard } from "./app-login-card";
import type { AppLogin } from "@/lib/app-login";
import {
  type InstallmentCardData,
  type RailStep,
  type ReceiptItem,
  type TabKey,
  Hero,
  InstallmentCards,
  InstallmentRail,
  OverdueAlert,
  Panel,
  ReceiptList,
  Stat,
  Tabs,
  Timeline,
  heroBtn,
  isTab,
  shortDate,
  tabHref,
} from "./profile-parts";
import { StudentPhoto } from "./student-photo";
import { SuccessNotice } from "@/components/toast";
import { plural, say, headLabel } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Student", "স্টুডেন্ট") };
}

const DONE: Record<string, string> = {
  get plan() {
    return say("The plan has been given.", "প্ল্যান দেওয়া হয়েছে।");
  },
  get own() {
    return say("The own plan has been given.", "নিজস্ব প্ল্যান দেওয়া হয়েছে।");
  },
  get own_pending() {
    return say("The own plan is much less than the usual plan, so it has gone for approval. The instalments are set once it is approved.", "নিজস্ব প্ল্যানটি মূল প্ল্যানের চেয়ে অনেক কম, তাই অনুমোদনে গেছে। অনুমোদন হলে কিস্তি বসবে।");
  },
  get charge() {
    return say("The charge has been added.", "চার্জ যোগ হয়েছে।");
  },
  get discount() {
    return say("The discount has been given.", "ডিসকাউন্ট দেওয়া হয়েছে।");
  },
  get cancelled() {
    return say("The entry has been cancelled.", "এন্ট্রি বাতিল হয়েছে।");
  },
  get cancel_pending() {
    return say("The request to cancel the entry has gone for approval. The dues go down once someone else approves.", "এন্ট্রি বাতিলের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে বাকি কমবে।");
  },
  get discount_pending() {
    return say("The request for a discount has gone for approval. The dues go down once someone else approves.", "ডিসকাউন্টের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে বাকি কমবে।");
  },
};

// How many ledger entries the page reads. A student has far fewer; the running balance still
// starts from the true balance if one ever has more.
const ENTRY_LIMIT = 500;

export default async function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const done = typeof sp.done === "string" && Object.hasOwn(DONE, sp.done) ? DONE[sp.done] : null;
  const tab: TabKey = isTab(sp.tab) ? sp.tab : "summary";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const today = todayDhaka();

  const { data: s, error } = await supabase
    .from("students")
    .select(
      "id, student_code, full_name, phone, guardian_name, guardian_phone, admitted_on, status, former, photo_path, blood_group, created_at, courses(name), batches(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();
  // A former student has no fee account: the counter shows what there is.
  if (s.former) redirect(formerHref(s.id, s.student_code, can(staff.role, "takePayment")));

  const [pending, balance, installments, receipts, entries, heads, online, settings, lateFees, cardRows, approvals, staffRows, appLogin, otherAmount] =
    await Promise.all([
      loadApprovals({ tab: "student", studentId: id }),
      supabase.from("student_balances").select("charged, discounted, paid, refunded, balance").eq("student_id", id).maybeSingle(),
      supabase
        .from("installment_balances")
        .select("installment_id, seq, label, due_on, charged, discounted, paid, refunded, balance, status")
        .eq("student_id", id)
        .order("seq"),
      supabase
        .from("receipts")
        .select(
          "id, receipt_no, kind, purpose, amount, method, reference, received_at, received_by, cancelled_at, cancelled_by, external_receipt_no",
        )
        .eq("student_id", id)
        .order("received_at", { ascending: false }),
      supabase
        .from("ledger_entries")
        .select(
          "id, seq, kind, amount, signed_amount, is_reversal, reverses_id, fee_head_id, installment_id, entry_date, note, created_at, created_by",
        )
        .eq("student_id", id)
        .order("seq", { ascending: false })
        .limit(ENTRY_LIMIT),
      supabase.from("fee_heads").select("id, name_bn, name_en"),
      supabase
        .from("online_payments")
        // Every column: the mismatch ones came later than the panel that first read them.
        .select("*, receipts(receipt_no)")
        .eq("student_id", id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase.from("app_settings").select("online_payment_enabled, app_password_login").maybeSingle(),
      supabase.from("late_fee_charges").select("installment_id, amount, entry_id").eq("student_id", id),
      supabase
        .from("student_cards")
        .select(
          "serial, issued_at, revoked_at, revoke_reason, revoke_note, issuer:staff!student_cards_issued_by_fkey(full_name), revoker:staff!student_cards_revoked_by_fkey(full_name)",
        )
        .eq("student_id", id)
        .order("serial", { ascending: false }),
      supabase
        .from("approvals")
        .select("id, kind, status, entry_id, amount, approved_amount, requested_at, requested_by, decided_at, decided_by")
        .eq("student_id", id)
        .order("requested_at", { ascending: false })
        .limit(50),
      supabase.from("staff").select("user_id, full_name"),
      supabase.rpc("staff_app_login", { p_student_id: id }),
      supabase.from("other_amounts").select("once, note, created_by, created_at").eq("student_id", id).maybeSingle(),
    ]);
  for (const r of [balance, installments, receipts, entries, heads, online, lateFees, cardRows, approvals, staffRows, appLogin, otherAmount]) {
    if (r.error) throw new Error(r.error.message);
  }
  const receiptRows = receipts.data ?? [];
  const [photoUrl, checks] = await Promise.all([
    s.photo_path ? photoLinks(supabase, [s.photo_path]).then((m) => m.get(s.photo_path!) ?? null) : Promise.resolve(null),
    receiptRows.length
      ? supabase
          .from("receipt_paper_checks")
          .select("receipt_id")
          .in(
            "receipt_id",
            receiptRows.map((r) => r.id),
          )
      : Promise.resolve({ data: [] as { receipt_id: string }[], error: null }),
  ]);
  if (checks.error) throw new Error(checks.error.message);
  const checked = new Set((checks.data ?? []).map((c) => c.receipt_id));

  const who = new Map((staffRows.data ?? []).map((x) => [x.user_id, x.full_name]));
  const headName = new Map((heads.data ?? []).map((h) => [h.id, headLabel(h)]));
  const instRows = installments.data ?? [];
  const installmentLabel = new Map(instRows.map((i) => [i.installment_id, i.label]));
  const entryRows = entries.data ?? [];
  const reversedIds = new Set(entryRows.flatMap((e) => (e.reverses_id ? [e.reverses_id] : [])));
  const waitingIds = new Set((approvals.data ?? []).flatMap((a) => (a.status === "pending" && a.entry_id ? [a.entry_id] : [])));
  // Both steps of a late fee on one installment add up; a waived one is not asked for.
  const lateFee = new Map<string, number>();
  const lateEntry = new Set<string>();
  for (const x of lateFees.data ?? []) {
    if (!reversedIds.has(x.entry_id)) lateFee.set(x.installment_id, (lateFee.get(x.installment_id) ?? 0) + Number(x.amount));
    lateEntry.add(x.entry_id);
  }
  // A late fee taken back is still a late fee, not part of the installment's own charge.
  for (const e of entryRows) if (e.reverses_id && lateEntry.has(e.reverses_id)) lateEntry.add(e.id);

  const b = balance.data;
  const money: Money = {
    charged: Number(b?.charged ?? 0),
    discounted: Number(b?.discounted ?? 0),
    paid: Number(b?.paid ?? 0),
    refunded: Number(b?.refunded ?? 0),
    balance: Number(b?.balance ?? 0),
  };
  const live = s.status !== "archived";
  const canCancelEntries = can(staff.role, "approve") && live;
  const canPay = can(staff.role, "takePayment") && live;

  const cards: CardRow[] = (cardRows.data ?? []).map((c) => ({
    serial: c.serial,
    issuedAt: c.issued_at,
    issuedBy: c.issuer?.full_name ?? null,
    revokedAt: c.revoked_at,
    revokedBy: c.revoker?.full_name ?? null,
    reason: isRevokeReason(c.revoke_reason) ? c.revoke_reason : null,
    note: c.revoke_note,
  }));
  const liveCard = cards.find((c) => !c.revokedAt) ?? null;

  // Installments, with each fee head's share of the charge (late fees shown on their own).
  const headsByInstallment = new Map<string, Map<string, number>>();
  for (const e of entryRows) {
    if (e.kind !== "charge" || lateEntry.has(e.id)) continue;
    const m = headsByInstallment.get(e.installment_id) ?? new Map<string, number>();
    m.set(e.fee_head_id, (m.get(e.fee_head_id) ?? 0) + Number(e.signed_amount ?? 0));
    headsByInstallment.set(e.installment_id, m);
  }
  // The chips need every charge; with a cut-off ledger they would not add up, so leave them out.
  const headsKnown = entryRows.length < ENTRY_LIMIT;
  const steps: InstallmentCardData[] = instRows.map((i) => ({
    key: i.installment_id ?? String(i.seq),
    label: i.label ?? "—",
    due: i.due_on,
    amount: Number(i.charged) - Number(i.discounted),
    balance: Number(i.balance),
    status: i.status ?? "due",
    lateFee: i.installment_id ? (lateFee.get(i.installment_id) ?? 0) : 0,
    charged: Number(i.charged),
    discounted: Number(i.discounted),
    paidNet: Number(i.paid) - Number(i.refunded),
    heads: [...((headsKnown && headsByInstallment.get(i.installment_id ?? "")) || new Map<string, number>())]
      .filter(([, v]) => v > 0)
      .map(([h, v]) => ({ name: headName.get(h) ?? "—", amount: v })),
  }));
  // Cancelled installments stay on the installments tab only.
  const shown = instRows.filter((i) => i.status !== "cancelled");
  const rail: RailStep[] = steps.filter((i) => i.status !== "cancelled");

  const overdue = overdueInstallments(shown);
  const next = nextInstallment(shown, today);
  const receiptItems: ReceiptItem[] = receiptRows.map((r) => ({
    id: r.id,
    no: r.receipt_no,
    oldNo: r.external_receipt_no,
    kind: r.kind,
    purpose: r.purpose,
    amount: Number(r.amount),
    at: r.received_at,
    method: METHOD_NAMES[r.method],
    reference: r.reference,
    by: r.received_by ? (who.get(r.received_by) ?? null) : null,
    cancelled: !!r.cancelled_at,
    checked: checked.has(r.id),
  }));
  const goodPayments = receiptRows.filter((r) => r.kind === "payment" && !r.cancelled_at);
  const lastPayment = goodPayments.find((r) => r.purpose === "fee") ?? null;
  // What was paid, refunds taken off: course fees and the rest apart.
  const netOf = (fee: boolean) =>
    sumTaka(receiptRows.filter((r) => !r.cancelled_at && (r.purpose === "fee") === fee).map((r) => (r.kind === "refund" ? -1 : 1) * Number(r.amount)));
  const paidOther = netOf(false);

  // The "আরও" menu: jobs used now and then.
  const more: MoreLink[] = [];
  if (can(staff.role, "editFees") && live) {
    more.push({ href: `/students/${s.id}/plan`, label: say("Give a plan", "প্ল্যান দিন") }, { href: `/students/${s.id}/plan/own`, label: say("Own plan", "নিজস্ব প্ল্যান") }, { href: `/students/${s.id}/charge`, label: say("Add a charge", "চার্জ যোগ") });
  }
  more.push({ href: `/students/${s.id}/statement`, label: say("Print the statement", "হিসাব বিবরণী প্রিন্ট") });
  if (can(staff.role, "approve") && live) more.push({ href: `/sms?student=${s.id}`, label: say("Send an SMS about dues", "বকেয়ার SMS পাঠান") });
  if (canPay) more.push({ href: `${tabHref(s.id, "receipts")}#online`, label: say("Payment link", "পেমেন্ট লিংক") });
  if (canPay) more.push({ href: `/counter?id=${s.id}&for=service`, label: say("Other payment", "অন্যান্য পেমেন্ট") });
  if (can(staff.role, "editFees") && live) more.push({ href: `${tabHref(s.id, "receipts")}#other-amount`, label: say("Another amount online", "অনলাইনে অন্য পরিমাণ") });
  if (can(staff.role, "idCards") && live) more.push({ href: `/id-cards?student=${s.id}`, label: say("Print the ID card", "আইডি কার্ড প্রিন্ট") });
  if (can(staff.role, "editStudents")) more.push({ href: `/students/${s.id}/edit`, label: say("Change details", "তথ্য বদলান") });
  if (can(staff.role, "editStudents") && live) more.push({ href: `${tabHref(s.id, "card")}#app-login`, label: say("App passwords", "অ্যাপের পাসওয়ার্ড") });
  if (can(staff.role, "viewAudit")) more.push({ href: `/audit?student=${s.id}`, label: say("Full log of changes", "পরিবর্তনের পুরো লগ") });

  const chips = [
    [s.courses?.name, s.batches?.name].filter(Boolean).join(" · "),
    s.admitted_on ? say(`Admitted ${bnDate(s.admitted_on)}`, `ভর্তি ${bnDate(s.admitted_on)}`) : "",
    s.blood_group ? say(`Blood ${s.blood_group}`, `রক্ত ${s.blood_group}`) : "",
    liveCard ? say(`Card no. ${bnNumber(liveCard.serial)} · valid`, `কার্ড নং ${bnNumber(liveCard.serial)} · বৈধ`) : "",
    s.phone ? say(`Phone ${s.phone}`, `ফোন ${s.phone}`) : "",
    s.guardian_phone
      ? say(`Guardian ${s.guardian_name ? `${s.guardian_name} · ` : ""}${s.guardian_phone}`, `অভিভাবক ${s.guardian_name ? `${s.guardian_name} · ` : ""}${s.guardian_phone}`)
      : s.guardian_name
        ? say(`Guardian ${s.guardian_name}`, `অভিভাবক ${s.guardian_name}`)
        : "",
  ].filter(Boolean);

  const counts: Partial<Record<TabKey, { n: number; alert?: boolean }>> = {
    installments: { n: overdue.length, alert: true },
    receipts: { n: receiptRows.length },
  };

  return (
    <>
      <nav aria-label={say("You are here", "অবস্থান")} className="text-[13px] text-muted">
        <Link href="/students" className="hover:text-ink">
          {say("Students", "স্টুডেন্ট")}
        </Link>{" "}
        › {s.full_name}
      </nav>
      {done ? <SuccessNotice>{done}</SuccessNotice> : null}

      <Hero
        name={s.full_name}
        code={s.student_code}
        status={s.status}
        statusLabel={STUDENT_STATUS_NAMES[s.status]}
        photoUrl={photoUrl}
        photoHref={can(staff.role, "editStudents") && live ? `${tabHref(s.id, "card")}#photo` : null}
        chips={chips}
        money={money}
        actions={
          <>
            {canPay ? (
              <Link href={`/counter?id=${s.id}`} className={heroBtn.primary}>
                {say("৳ Take payment", "৳ টাকা নিন")}
              </Link>
            ) : null}
            {can(staff.role, "approve") && live ? (
              <Link href={`/students/${s.id}/discount`} className={heroBtn.secondary}>
                {say("Give a discount", "ডিসকাউন্ট দিন")}
              </Link>
            ) : null}
            <MoreMenu links={more} />
          </>
        }
      />

      {overdue.length > 0 ? (
        <OverdueAlert
          title={say(`${overdue[0].label} was due ${bnNumber(Math.max(0, daysBetween(overdue[0].due_on ?? today, today)))} ${plural(bnNumber(Math.max(0, daysBetween(overdue[0].due_on ?? today, today))), "day", "days")} ago${overdue.length > 1 ? ` (${bnNumber(overdue.length - 1)} more)` : ""}`, `${overdue[0].label}-এর মেয়াদ ${bnNumber(Math.max(0, daysBetween(overdue[0].due_on ?? today, today)))} দিন আগে পেরিয়েছে${
            overdue.length > 1 ? ` (আরও ${bnNumber(overdue.length - 1)}টি)` : ""
          }`)}
          detail={[
            say(`Overdue ${taka(overdue.reduce((t, i) => t + Number(i.balance), 0))}`, `মেয়াদ পেরোনো বাকি ${taka(overdue.reduce((t, i) => t + Number(i.balance), 0))}`),
            overdue[0].installment_id && lateFee.has(overdue[0].installment_id)
              ? say(`A late fee of ${taka(lateFee.get(overdue[0].installment_id))} has been added`, `বিলম্ব ফি ${taka(lateFee.get(overdue[0].installment_id))} যোগ হয়েছে`)
              : "",
            lastPayment ? say(`Last paid ${shortDate(lastPayment.received_at)}`, `শেষ জমা ${shortDate(lastPayment.received_at)}`) : say("Nothing paid yet", "এখনো কোনো জমা নেই"),
          ]
            .filter(Boolean)
            .join(" · ")}
          action={
            canPay ? (
              <Link
                href={`/counter?id=${s.id}`}
                className="inline-flex h-10 items-center rounded-xl bg-bad px-4 text-[14px] font-bold text-white hover:opacity-90"
              >
                {say("Take it now", "এখনই নিন")}
              </Link>
            ) : null
          }
        />
      ) : null}

      <Tabs studentId={s.id} current={tab} counts={counts} />

      {tab === "summary" ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="grid content-start gap-4">
            <Panel
              title={say("The path of instalments", "কিস্তির পথ")}
              aside={
                rail.length > 0 ? (
                  <Link href={tabHref(s.id, "installments")} className={`${btn.link} text-[13px]`}>
                    {say("All instalments →", "সব কিস্তি →")}
                  </Link>
                ) : null
              }
            >
              {rail.length > 0 ? (
                <InstallmentRail steps={rail} />
              ) : (
                <p className="text-muted">
                  {say("No fee plan has been given yet.", "এখনো কোনো ফি প্ল্যান বসানো হয়নি।")}
                  {can(staff.role, "editFees") && live ? (
                    <>
                      {" "}
                      <Link href={`/students/${s.id}/plan`} className={btn.link}>
                        {say("Give a plan →", "প্ল্যান দিন →")}
                      </Link>
                    </>
                  ) : null}
                </p>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Stat
                  label={say("Next instalment", "পরের কিস্তি")}
                  value={next ? taka(next.balance) : "—"}
                  sub={
                    next
                      ? say(`${shortDate(next.due_on ?? "")} · ${bnNumber(daysBetween(today, next.due_on ?? today))} ${plural(bnNumber(daysBetween(today, next.due_on ?? today)), "day", "days")} to go`, `${shortDate(next.due_on ?? "")} · ${bnNumber(daysBetween(today, next.due_on ?? today))} দিন বাকি`)
                      : say("Nothing more is due", "সামনে কিছু বাকি নেই")
                  }
                />
                <Stat
                  label={say("Last paid", "শেষ জমা")}
                  value={lastPayment ? taka(lastPayment.amount) : "—"}
                  sub={lastPayment ? `${shortDate(lastPayment.received_at)} · ${METHOD_NAMES[lastPayment.method]}` : say("Nothing paid yet", "এখনো জমা নেই")}
                />
                <Stat
                  label={say("Overdue", "মেয়াদ পেরোনো")}
                  value={overdue.length > 0 ? taka(overdue.reduce((t, i) => t + Number(i.balance), 0)) : say("None", "নেই")}
                  sub={overdue.length > 0 ? say(`${bnNumber(overdue.length)} ${plural(bnNumber(overdue.length), "instalment", "instalments")}`, `${bnNumber(overdue.length)}টি কিস্তি`) : say("All on time", "সব সময়মতো")}
                  tone={overdue.length > 0 ? "bad" : "ok"}
                />
              </div>
            </Panel>
            <Panel
              title={say("Last receipt", "শেষ রিসিট")}
              aside={
                receiptItems.length > 3 ? (
                  <Link href={tabHref(s.id, "receipts")} className={`${btn.link} text-[13px]`}>
                    {say(`See all (${bnNumber(receiptItems.length)}) →`, `সব দেখুন (${bnNumber(receiptItems.length)}) →`)}
                  </Link>
                ) : null
              }
            >
              {receiptItems.length > 0 ? (
                <ReceiptList items={receiptItems.slice(0, 3)} />
              ) : (
                <p className="text-muted">{say("No receipts yet.", "এখনো কোনো রিসিট নেই।")}</p>
              )}
            </Panel>
          </div>
          <div className="grid content-start gap-4">
            {pending.length > 0 ? (
              <section className="flex flex-col gap-2.5">
                <h2 className="text-[16.5px] font-bold">
                  {say("Requests waiting ", "অপেক্ষমাণ অনুরোধ ")}<Badge tone="warn">{say(`${bnNumber(pending.length)}`, `${bnNumber(pending.length)}টি`)}</Badge>
                </h2>
                {pending.map((item) => (
                  <ApprovalCard key={item.id} item={item} userId={staff.id} canDecide={can(staff.role, "approve")} showStudent={false} />
                ))}
              </section>
            ) : null}
            <Panel title={say("ID card", "আইডি কার্ড")}>
              <div className="flex flex-wrap items-center gap-4">
                <div className="relative h-23.5 w-37.5 shrink-0 rounded-xl bg-linear-135 from-[#0f4c81] to-[#1d74b8] p-2.5 text-[10px] text-white">
                  <b className="text-[11px]">ITTC</b>
                  <div className="truncate">{s.full_name}</div>
                  <div className="font-mono opacity-80">{s.student_code}</div>
                  <span className="absolute right-2 bottom-2 grid size-7.5 place-items-center rounded-md bg-white text-ink">
                    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
                      <path
                        fill="currentColor"
                        d="M3 3h7v7H3zm2 2v3h3V5zm9-2h7v7h-7zm2 2v3h3V5zM3 14h7v7H3zm2 2v3h3v-3zm9-2h3v3h-3zm4 0h3v3h-3zm-4 4h3v3h-3zm4 0h3v3h-3z"
                      />
                    </svg>
                  </span>
                </div>
                <div className="min-w-0 text-[13.5px]">
                  {liveCard ? (
                    <>
                      <b className="text-[15px]">{say(`Card no. ${bnNumber(liveCard.serial)}`, `কার্ড নং ${bnNumber(liveCard.serial)}`)}</b>
                      <div className="text-muted">
                        {say(`Printed ${bnDate(liveCard.issuedAt)} · `, `প্রিন্ট ${bnDate(liveCard.issuedAt)} · `)}<span className="text-ok">{say("Valid", "বৈধ")}</span>
                      </div>
                    </>
                  ) : (
                    <b className="text-[15px]">{say("No QR card printed yet", "QR কার্ড এখনো প্রিন্ট হয়নি")}</b>
                  )}
                  {cards.filter((c) => c.revokedAt).length > 0 ? (
                    <div className="text-bad">{say(`${bnNumber(cards.filter((c) => c.revokedAt).length)} old ${plural(bnNumber(cards.filter((c) => c.revokedAt).length), "card", "cards")} cancelled`, `${bnNumber(cards.filter((c) => c.revokedAt).length)}টি পুরোনো কার্ড বাতিল`)}</div>
                  ) : null}
                  <Link href={tabHref(s.id, "card")} className={`${btn.link} text-[13px]`}>
                    {say("Details →", "বিস্তারিত →")}
                  </Link>
                </div>
              </div>
            </Panel>
            <Panel title={say("Contact", "যোগাযোগ")}>
              <dl className="grid gap-2.5 text-[14.5px]">
                <div>
                  <dt className="text-[12.5px] text-muted">{say("Mobile", "মোবাইল")}</dt>
                  <dd>{s.phone ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-[12.5px] text-muted">{say("Guardian", "অভিভাবক")}</dt>
                  <dd>
                    {s.guardian_name ?? "—"}
                    {s.guardian_phone ? ` · ${s.guardian_phone}` : ""}
                  </dd>
                </div>
              </dl>
            </Panel>
          </div>
        </div>
      ) : null}

      {tab === "installments" ? (
        steps.length > 0 ? (
          <InstallmentCards items={steps} />
        ) : (
          <EmptyState
            art="calendar"
            title={say("No fee plan has been given yet", "এখনো কোনো ফি প্ল্যান বসানো হয়নি")}
            action={
              can(staff.role, "editFees") && live ? (
                <Link href={`/students/${s.id}/plan`} className={btn.primary}>
                  {say("Give a fee plan", "ফি প্ল্যান দিন")}
                </Link>
              ) : null
            }
          >
            {say("With a plan, the instalments and due dates show here.", "প্ল্যান দিলে কিস্তি আর শেষ তারিখ এখানে দেখাবে।")}
          </EmptyState>
        )
      ) : null}

      {tab === "receipts" ? (
        <div className="grid grid-cols-1 gap-4">
          <Panel
            title={say("Receipts", "রিসিট")}
            aside={
              receiptItems.length > 0 ? (
                <span className="text-[13px] text-muted">
                  {say(`Course fee ${taka(netOf(true))}`, `কোর্স ফি ${taka(netOf(true))}`)}
                  {paidOther ? say(` · other ${taka(paidOther)}`, ` · অন্যান্য ${taka(paidOther)}`) : null}
                </span>
              ) : null
            }
          >
            {receiptItems.length > 0 ? <ReceiptList items={receiptItems} /> : <p className="text-muted">{say("No receipts yet.", "এখনো কোনো রিসিট নেই।")}</p>}
          </Panel>
          {canPay || (online.data ?? []).length > 0 ? (
            <section id="online" className="flex scroll-mt-4 flex-col gap-2.5">
              <h2 className="text-[16.5px] font-bold">{say("Paying online", "অনলাইনে টাকা দেওয়া")}</h2>
              {canPay ? (
                <Card className="p-4">
                  <PayLink studentId={s.id} enabled={settings.data?.online_payment_enabled ?? false} />
                </Card>
              ) : null}
              {live ? (
                <Card className="p-4">
                  <OtherAmount
                    studentId={s.id}
                    editable={can(staff.role, "editFees")}
                    now={
                      otherAmount.data
                        ? {
                            once: otherAmount.data.once,
                            note: otherAmount.data.note,
                            by: otherAmount.data.created_by ? (who.get(otherAmount.data.created_by) ?? null) : null,
                            at: bnDateTime(otherAmount.data.created_at),
                          }
                        : null
                    }
                  />
                </Card>
              ) : null}
              {(online.data ?? []).length > 0 ? (
                <Table>
                  <thead>
                    <tr>
                      <th scope="col">{say("Time", "সময়")}</th>
                      <th scope="col" className="text-right!">
                        {say("Amount", "টাকা")}
                      </th>
                      <th scope="col">{say("Status", "অবস্থা")}</th>
                      <th scope="col">{say("Details", "বিবরণ")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(online.data ?? []).map((o) => (
                      <tr key={o.id}>
                        <td className="whitespace-nowrap">{bnDateTime(o.created_at)}</td>
                        <td className="text-right whitespace-nowrap">{taka(o.amount)}</td>
                        <td>
                          <Badge tone={standing(o).tone}>{standing(o).label}</Badge>
                        </td>
                        <td className="text-sm">
                          {o.receipt_id && o.receipts ? (
                            <Link href={`/receipts/${o.receipt_id}`} className={btn.link}>
                              {o.receipts.receipt_no}
                            </Link>
                          ) : null}
                          {o.card_type ? <span className="text-muted"> · {o.card_type}</span> : null}
                          {o.risk_level === 1 ? <Badge tone="warn">{say("Risky", "ঝুঁকিপূর্ণ")}</Badge> : null}
                          {o.note ? <div className="text-[13px] text-muted">{o.note}</div> : null}
                          <span className="text-[12px] text-muted"> {gatewayName(o.gateway)}</span>
                          {o.mismatch_at ? (
                            <div className="text-[13px]">
                              <Link href={`/online-payments?q=${o.tran_id}`} className={btn.link}>
                                {say("What came in →", "কত এসেছে দেখুন →")}
                              </Link>
                            </div>
                          ) : null}
                          {o.status !== "paid" && !o.mismatch_at && canPay ? <OnlineRecheck tranId={o.tran_id} gateway={o.gateway as Gateway} studentId={s.id} /> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}

      {tab === "ledger" ? (
        entryRows.length > 0 ? (
          <>
            <Table>
              <thead>
                <tr>
                  <th scope="col">{say("Date", "তারিখ")}</th>
                  <th scope="col">{say("Type", "ধরন")}</th>
                  <th scope="col">{say("Head · instalment", "খাত · কিস্তি")}</th>
                  <th scope="col" className="text-right!">
                    {say("To the dues", "বাকিতে")}
                  </th>
                  <th scope="col" className="text-right!">
                    {say("Due after this", "এরপর বাকি")}
                  </th>
                  <th scope="col">{say("Note", "নোট")}</th>
                  {canCancelEntries ? <th scope="col" aria-label={say("Cancel", "বাতিল")} /> : null}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const after = runningBalances(entryRows, money.balance);
                  return entryRows.map((e, i) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap">{bnDate(e.entry_date)}</td>
                      <td className="whitespace-nowrap">
                        {lateEntry.has(e.id) ? say("Late fee", "বিলম্ব ফি") : ENTRY_KIND_NAMES[e.kind]}
                        {e.is_reversal ? (
                          <>
                            {" "}
                            <Badge tone="warn">{say("Reversed entry", "উল্টো এন্ট্রি")}</Badge>
                          </>
                        ) : reversedIds.has(e.id) ? (
                          <>
                            {" "}
                            <Badge>{say("Cancelled", "বাতিল")}</Badge>
                          </>
                        ) : waitingIds.has(e.id) ? (
                          <>
                            {" "}
                            <Badge tone="warn">{say("Waiting for approval", "অনুমোদনের অপেক্ষায়")}</Badge>
                          </>
                        ) : null}
                      </td>
                      <td>
                        {headName.get(e.fee_head_id) ?? "—"} · {installmentLabel.get(e.installment_id) ?? "—"}
                      </td>
                      <td className={`text-right whitespace-nowrap ${Number(e.signed_amount) < 0 ? "text-ok" : "text-bad"}`}>
                        {Number(e.signed_amount) > 0 ? "+ " : ""}
                        {taka(e.signed_amount)}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap">{taka(after[i])}</td>
                      <td className="text-muted">{e.note ?? ""}</td>
                      {canCancelEntries ? (
                        <td className="text-right">
                          {isCancellable(e) && !reversedIds.has(e.id) && !waitingIds.has(e.id) ? (
                            <Link href={`/students/${s.id}/cancel-entry/${e.id}`} className={`${btn.link} text-sm`}>
                              {say("Cancel", "বাতিল করুন")}
                            </Link>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ));
                })()}
              </tbody>
            </Table>
            <p className="text-[13px] text-muted">
              {say(`Charges and refunds raise the dues (red); payments and discounts lower them (green).${entryRows.length >= ENTRY_LIMIT ? ` Only the last ${bnNumber(ENTRY_LIMIT)} entries are shown.` : ""}`, `চার্জ আর রিফান্ড বাকি বাড়ায় (লাল), পেমেন্ট আর ডিসকাউন্ট কমায় (সবুজ)।${entryRows.length >= ENTRY_LIMIT ? ` শুধু শেষ ${bnNumber(ENTRY_LIMIT)}টি এন্ট্রি দেখানো হয়েছে।` : ""}`)}
            </p>
          </>
        ) : (
          <Card className="p-4 text-muted">{say("Nothing in the ledger yet.", "খাতায় এখনো কিছু নেই।")}</Card>
        )
      ) : null}

      {tab === "card" ? (
        <div className="grid gap-4">
          <section className="flex flex-col gap-2.5">
            <h2 className="text-[16.5px] font-bold">{say("ID card", "আইডি কার্ড")}</h2>
            <CardPanel studentId={s.id} cards={cards} action={can(staff.role, "idCards") ? revokeCard.bind(null, s.id) : null} />
          </section>
          {live || appLogin.data ? (
            <section id="app-login" className="flex scroll-mt-4 flex-col gap-2.5">
              <h2 className="text-[16.5px] font-bold">{say("App sign-in", "অ্যাপ লগইন")}</h2>
              <Card className="p-4">
                <AppLoginCard
                  studentId={s.id}
                  studentCode={s.student_code}
                  studentName={s.full_name}
                  phone={s.phone}
                  login={(appLogin.data as AppLogin | null) ?? null}
                  passwordOn={settings.data?.app_password_login ?? false}
                  canEdit={can(staff.role, "editStudents") && live}
                />
              </Card>
            </section>
          ) : null}
          <section id="photo" className="flex scroll-mt-4 flex-col gap-2.5">
            <h2 className="text-[16.5px] font-bold">{say("Photo", "ছবি")}</h2>
            <Card className="p-5">
              <StudentPhoto studentId={s.id} url={photoUrl} canEdit={can(staff.role, "editStudents") && live} />
            </Card>
          </section>
        </div>
      ) : null}

      {tab === "history" ? (
        <Panel
          title={say("History", "ইতিহাস")}
          aside={
            can(staff.role, "viewAudit") ? (
              <Link href={`/audit?student=${s.id}`} className={`${btn.link} text-[13px]`}>
                {say("Full log of changes →", "পরিবর্তনের পুরো লগ →")}
              </Link>
            ) : null
          }
        >
          <Timeline
            events={buildTimeline({
              admittedOn: s.admitted_on,
              receipts: receiptRows,
              entries: entryRows,
              lateEntry,
              headName,
              installmentLabel,
              cards,
              approvals: approvals.data ?? [],
              online: online.data ?? [],
              who,
            })}
          />
        </Panel>
      ) : null}
    </>
  );
}

function buildTimeline(x: {
  admittedOn: string | null;
  receipts: {
    id: string;
    receipt_no: string;
    kind: string;
    amount: number;
    method: keyof typeof METHOD_NAMES;
    received_at: string;
    received_by: string | null;
    cancelled_at: string | null;
    cancelled_by: string | null;
  }[];
  entries: {
    id: string;
    kind: keyof typeof ENTRY_KIND_NAMES;
    amount: number;
    is_reversal: boolean;
    created_at: string;
    created_by: string | null;
    fee_head_id: string;
    installment_id: string;
  }[];
  lateEntry: Set<string>;
  headName: Map<string, string>;
  installmentLabel: Map<string | null, string | null>;
  cards: CardRow[];
  approvals: {
    id: string;
    kind: keyof typeof APPROVAL_KIND_NAMES;
    status: string;
    amount: number | null;
    approved_amount: number | null;
    requested_at: string;
    requested_by: string;
    decided_at: string | null;
    decided_by: string | null;
  }[];
  online: { id: string; created_at: string; amount: number; status: keyof typeof ONLINE_STATUS }[];
  who: Map<string, string>;
}): TimelineEvent[] {
  const name = (id: string | null) => (id ? x.who.get(id) : undefined);
  const by = (id: string | null) => {
    const n = name(id);
    return n ? say(`By ${n}`, `করেছেন ${n}`) : undefined;
  };
  const ev: TimelineEvent[] = x.admittedOn ? [{ at: x.admittedOn, tone: "accent", title: say("Admitted", "ভর্তি হয়েছে") }] : [];

  for (const r of x.receipts) {
    const refund = r.kind === "refund";
    ev.push({
      at: r.received_at,
      tone: refund ? "warn" : "ok",
      title: `${refund ? say("Refund", "রিফান্ড") : say("Payment", "টাকা জমা")} ${taka(r.amount)} · ${r.receipt_no}`,
      detail: [METHOD_NAMES[r.method], name(r.received_by) ? say(`Taken by ${name(r.received_by)}`, `নিয়েছেন ${name(r.received_by)}`) : ""].filter(Boolean).join(" · "),
      href: `/receipts/${r.id}`,
    });
    if (r.cancelled_at) {
      ev.push({
        at: r.cancelled_at,
        tone: "bad",
        title: say(`Receipt ${r.receipt_no} cancelled`, `রিসিট ${r.receipt_no} বাতিল`),
        detail: by(r.cancelled_by),
        href: `/receipts/${r.id}`,
      });
    }
  }

  // Payments and refunds are told by their receipts; charges and discounts come from the ledger.
  const own = x.entries.filter((e) => (e.kind === "charge" || e.kind === "discount") && !e.is_reversal);
  for (const g of groupEntries(own)) {
    const late = g.items.every((e) => x.lateEntry.has(e.id));
    const where = [...new Set(g.items.map((e) => x.installmentLabel.get(e.installment_id) ?? "—"))];
    const what = [...new Set(g.items.map((e) => x.headName.get(e.fee_head_id) ?? "—"))];
    const kind = late ? say("Late fee", "বিলম্ব ফি") : g.kind === "charge" ? (g.items.length > 2 ? say("Fee plan given", "ফি প্ল্যান বসানো") : say("Add a charge", "চার্জ যোগ")) : say("Discount", "ডিসকাউন্ট");
    ev.push({
      at: g.at,
      tone: g.kind === "discount" ? "accent" : late ? "bad" : "warn",
      title: `${kind} ${taka(g.total)}`,
      detail: [
        where.length > 3 ? say(`${bnNumber(where.length)} ${plural(bnNumber(where.length), "instalment", "instalments")}`, `${bnNumber(where.length)}টি কিস্তি`) : where.join(", "),
        what.length > 3 ? say(`${bnNumber(what.length)} ${plural(bnNumber(what.length), "head", "heads")}`, `${bnNumber(what.length)}টি খাত`) : what.join(", "),
        by(g.items[0].created_by),
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  const reversed = x.entries.filter((e) => (e.kind === "charge" || e.kind === "discount") && e.is_reversal);
  for (const g of groupEntries(reversed)) {
    ev.push({
      at: g.at,
      tone: "bad",
      title: say(`${ENTRY_KIND_NAMES[g.kind as keyof typeof ENTRY_KIND_NAMES]} cancelled ${taka(g.total)}`, `${ENTRY_KIND_NAMES[g.kind as keyof typeof ENTRY_KIND_NAMES]} বাতিল ${taka(g.total)}`),
      detail: by(g.items[0].created_by),
    });
  }

  for (const c of x.cards) {
    ev.push({ at: c.issuedAt, tone: "accent", title: say(`ID card no. ${bnNumber(c.serial)} printed`, `আইডি কার্ড নং ${bnNumber(c.serial)} প্রিন্ট`), detail: c.issuedBy ?? undefined });
    if (c.revokedAt) {
      ev.push({
        at: c.revokedAt,
        tone: "bad",
        title: say(`Card no. ${bnNumber(c.serial)} cancelled`, `কার্ড নং ${bnNumber(c.serial)} বাতিল`),
        detail: [c.reason ? CARD_REVOKE_REASONS[c.reason] : "", c.revokedBy ?? ""].filter(Boolean).join(" · "),
      });
    }
  }

  for (const a of x.approvals) {
    const label = `${APPROVAL_KIND_NAMES[a.kind]}${a.amount !== null ? ` ${taka(a.amount)}` : ""}`;
    ev.push({
      at: a.requested_at,
      tone: "warn",
      title: say(`Request: ${label}`, `${label}-এর অনুরোধ`),
      detail: name(a.requested_by) ? say(`Asked by ${name(a.requested_by)}`, `চেয়েছেন ${name(a.requested_by)}`) : undefined,
    });
    if (a.decided_at && a.status !== "pending") {
      const st = APPROVAL_STATUS[a.status];
      ev.push({
        at: a.decided_at,
        tone: a.status === "approved" ? "ok" : a.status === "rejected" ? "bad" : "accent",
        title:
          a.status === "approved" && a.approved_amount !== null && Number(a.approved_amount) !== Number(a.amount)
            ? say(`${APPROVAL_KIND_NAMES[a.kind]} ${taka(a.amount)}: ${taka(a.approved_amount)} approved`, `${APPROVAL_KIND_NAMES[a.kind]} ${taka(a.amount)}: ${taka(a.approved_amount)} অনুমোদিত`)
            : `${label}: ${st?.label ?? a.status}`,
        detail: a.status === "withdrawn" ? undefined : name(a.decided_by),
      });
    }
  }

  for (const o of x.online) {
    if (o.status === "paid") continue; // its receipt is already in the list
    ev.push({
      at: o.created_at,
      tone: o.status === "failed" ? "bad" : "accent",
      title: say(`Online payment ${taka(o.amount)}: ${ONLINE_STATUS[o.status].label}`, `অনলাইন পেমেন্ট ${taka(o.amount)}: ${ONLINE_STATUS[o.status].label}`),
    });
  }
  return ev;
}
