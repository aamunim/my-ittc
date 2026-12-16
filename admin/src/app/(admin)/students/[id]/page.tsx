import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApprovalCard } from "@/app/(admin)/approvals/approval-card";
import { loadApprovals } from "@/app/(admin)/approvals/load";
import { Badge, Card, Notice, PageHeader, Table, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDate, bnDateTime, taka } from "@/lib/format";
import { photoLinks } from "@/lib/photo";
import { ENTRY_KIND_NAMES, INSTALLMENT_STATUS, METHOD_NAMES, STUDENT_STATUS_NAMES } from "@/lib/labels";
import { can } from "@/lib/roles";
import { isRevokeReason } from "@/lib/scan-types";
import { createClient } from "@/lib/supabase/server";
import { revokeCard } from "./card-actions";
import { type CardRow, CardPanel } from "./card-panel";
import { PayLink } from "./pay-link";
import { StudentPhoto } from "./student-photo";

export const metadata: Metadata = { title: "স্টুডেন্ট" };

const ONLINE_STATUS = {
  started: { label: "চলছে বা অসম্পূর্ণ", tone: "neutral" },
  paid: { label: "জমা হয়েছে", tone: "ok" },
  failed: { label: "ব্যর্থ", tone: "bad" },
  cancelled: { label: "বাতিল করেছে", tone: "warn" },
} as const;

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-[15px]">{children}</dd>
    </div>
  );
}

const DONE: Record<string, string> = {
  plan: "প্ল্যান দেওয়া হয়েছে। কিস্তিগুলো নিচে দেখুন।",
  charge: "চার্জ যোগ হয়েছে।",
  discount: "ডিসকাউন্ট দেওয়া হয়েছে।",
  discount_pending: "ডিসকাউন্টের অনুরোধ অনুমোদনে গেছে। অন্য একজন অনুমোদন দিলে বাকি কমবে।",
};

export default async function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  const doneParam = (await searchParams).done;
  const done = typeof doneParam === "string" && Object.hasOwn(DONE, doneParam) ? DONE[doneParam] : null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();

  const { data: s, error } = await supabase
    .from("students")
    .select(
      "id, student_code, full_name, phone, guardian_name, guardian_phone, admitted_on, status, photo_path, blood_group, courses(name), batches(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();

  const [pending, balance, installments, receipts, entries, heads, online, settings, lateFees, cardRows] = await Promise.all([
    loadApprovals({ tab: "student", studentId: id }),
    supabase.from("student_balances").select("charged, discounted, paid, refunded, balance").eq("student_id", id).maybeSingle(),
    supabase.from("installment_balances").select("installment_id, seq, label, due_on, charged, discounted, paid, refunded, balance, status").eq("student_id", id).order("seq"),
    supabase.from("receipts").select("id, receipt_no, kind, amount, method, reference, received_at, cancelled_at, external_receipt_no").eq("student_id", id).order("received_at", { ascending: false }),
    supabase.from("ledger_entries").select("id, seq, kind, amount, signed_amount, is_reversal, fee_head_id, installment_id, entry_date, note").eq("student_id", id).order("seq", { ascending: false }).limit(100),
    supabase.from("fee_heads").select("id, name_bn"),
    supabase.from("online_payments").select("id, created_at, amount, status, card_type, note, risk_level, receipt_id, receipts(receipt_no)").eq("student_id", id).order("created_at", { ascending: false }).limit(10),
    supabase.from("app_settings").select("online_payment_enabled").maybeSingle(),
    supabase.from("late_fee_charges").select("installment_id, amount").eq("student_id", id),
    supabase
      .from("student_cards")
      .select("serial, issued_at, revoked_at, revoke_reason, revoke_note, issuer:staff!student_cards_issued_by_fkey(full_name), revoker:staff!student_cards_revoked_by_fkey(full_name)")
      .eq("student_id", id)
      .order("serial", { ascending: false }),
  ]);
  const photoUrl = s.photo_path ? ((await photoLinks(supabase, [s.photo_path])).get(s.photo_path) ?? null) : null;
  // Both steps of a late fee on one installment add up.
  const lateFee = new Map<string, number>();
  for (const x of lateFees.data ?? []) lateFee.set(x.installment_id, (lateFee.get(x.installment_id) ?? 0) + Number(x.amount));
  for (const r of [balance, installments, receipts, entries, heads, online, cardRows]) {
    if (r.error) throw new Error(r.error.message);
  }
  const headName = new Map((heads.data ?? []).map((h) => [h.id, h.name_bn]));
  const installmentLabel = new Map((installments.data ?? []).map((i) => [i.installment_id, i.label]));
  const b = balance.data;
  const cards: CardRow[] = (cardRows.data ?? []).map((c) => ({
    serial: c.serial,
    issuedAt: c.issued_at,
    issuedBy: c.issuer?.full_name ?? null,
    revokedAt: c.revoked_at,
    revokedBy: c.revoker?.full_name ?? null,
    reason: isRevokeReason(c.revoke_reason) ? c.revoke_reason : null,
    note: c.revoke_note,
  }));

  return (
    <>
      <PageHeader
        title={s.full_name}
        subtitle={
          <>
            <span className="font-mono">{s.student_code}</span>
            {s.courses ? ` · ${s.courses.name}` : ""}
            {s.batches ? ` · ${s.batches.name}` : ""} {s.status !== "active" ? <Badge>{STUDENT_STATUS_NAMES[s.status]}</Badge> : null}
          </>
        }
        actions={
          <>
            {can(staff.role, "takePayment") && s.status !== "archived" ? (
              <Link href={`/counter?id=${s.id}`} className={btn.primary}>
                টাকা নিন
              </Link>
            ) : null}
            {can(staff.role, "approve") && s.status !== "archived" ? (
              <Link href={`/students/${s.id}/discount`} className={btn.secondary}>
                ডিসকাউন্ট দিন
              </Link>
            ) : null}
            {can(staff.role, "editFees") && s.status !== "archived" ? (
              <>
                <Link href={`/students/${s.id}/plan`} className={btn.secondary}>
                  প্ল্যান দিন
                </Link>
                <Link href={`/students/${s.id}/charge`} className={btn.secondary}>
                  চার্জ যোগ
                </Link>
              </>
            ) : null}
            {can(staff.role, "idCards") && s.status !== "archived" ? (
              <Link href={`/id-cards?student=${s.id}`} className={btn.secondary}>
                আইডি কার্ড
              </Link>
            ) : null}
            {can(staff.role, "editStudents") ? (
              <Link href={`/students/${s.id}/edit`} className={btn.secondary}>
                তথ্য বদলান
              </Link>
            ) : null}
          </>
        }
      />
      {done ? <Notice tone="ok">{done}</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card className="grid gap-4 p-5">
          <StudentPhoto studentId={s.id} url={photoUrl} canEdit={can(staff.role, "editStudents") && s.status !== "archived"} />
          <dl className="grid gap-3">
            <Info label="মোবাইল">{s.phone ?? "—"}</Info>
            <Info label="অভিভাবক">
              {s.guardian_name ?? "—"}
              {s.guardian_phone ? ` · ${s.guardian_phone}` : ""}
            </Info>
            <Info label="ভর্তি">{bnDate(s.admitted_on)}</Info>
            {s.blood_group ? <Info label="রক্তের গ্রুপ">{s.blood_group}</Info> : null}
          </dl>
        </Card>
        <Card className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
          <Info label="মোট ফি">{taka(b?.charged ?? 0)}</Info>
          <Info label="ডিসকাউন্ট">{taka(b?.discounted ?? 0)}</Info>
          <Info label="দেওয়া হয়েছে">{taka(Number(b?.paid ?? 0) - Number(b?.refunded ?? 0))}</Info>
          <div>
            <dt className="text-[13px] text-muted">বাকি</dt>
            <dd className="text-xl font-bold text-accent">{taka(b?.balance ?? 0)}</dd>
          </div>
        </Card>
      </div>
      {pending.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-lg font-semibold">অপেক্ষমাণ অনুরোধ</h2>
          {pending.map((item) => (
            <ApprovalCard key={item.id} item={item} userId={staff.id} canDecide={can(staff.role, "approve")} showStudent={false} />
          ))}
        </section>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">কিস্তি</h2>
        {installments.data && installments.data.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <th scope="col">কিস্তি</th>
                <th scope="col">শেষ তারিখ</th>
                <th scope="col" className="text-right!">ফি</th>
                <th scope="col" className="text-right!">ডিসকাউন্ট</th>
                <th scope="col" className="text-right!">দেওয়া</th>
                <th scope="col" className="text-right!">বাকি</th>
                <th scope="col">অবস্থা</th>
              </tr>
            </thead>
            <tbody>
              {installments.data.map((i) => {
                const st = INSTALLMENT_STATUS[i.status ?? ""] ?? { label: i.status ?? "—", tone: "neutral" as const };
                return (
                  <tr key={i.installment_id}>
                    <td>
                      {i.label}
                      {i.installment_id && lateFee.has(i.installment_id) ? (
                        <span className="text-[13px] text-bad"> · বিলম্ব ফি {taka(lateFee.get(i.installment_id))}</span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">{bnDate(i.due_on)}</td>
                    <td className="text-right whitespace-nowrap">{taka(i.charged)}</td>
                    <td className="text-right whitespace-nowrap">{taka(i.discounted)}</td>
                    <td className="text-right whitespace-nowrap">{taka(Number(i.paid) - Number(i.refunded))}</td>
                    <td className="text-right whitespace-nowrap font-semibold">{taka(i.balance)}</td>
                    <td>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <Card className="p-4 text-muted">এখনো কোনো ফি প্ল্যান বসানো হয়নি।</Card>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">রিসিট</h2>
        {receipts.data && receipts.data.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <th scope="col">তারিখ</th>
                <th scope="col">রিসিট</th>
                <th scope="col">পদ্ধতি</th>
                <th scope="col" className="text-right!">টাকা</th>
                <th scope="col">অবস্থা</th>
              </tr>
            </thead>
            <tbody>
              {receipts.data.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{bnDate(r.received_at)}</td>
                  <td className="whitespace-nowrap">
                    <Link href={`/receipts/${r.id}`} className={btn.link}>
                      {r.receipt_no}
                    </Link>
                    {r.external_receipt_no ? <span className="text-muted"> (আগের {r.external_receipt_no})</span> : null}
                  </td>
                  <td>
                    {METHOD_NAMES[r.method]}
                    {r.reference ? <span className="text-muted"> · {r.reference}</span> : null}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {r.kind === "refund" ? "− " : ""}
                    {taka(r.amount)}
                  </td>
                  <td>
                    {r.cancelled_at ? <Badge tone="bad">বাতিল</Badge> : r.kind === "refund" ? <Badge tone="warn">রিফান্ড</Badge> : <Badge tone="ok">ঠিক আছে</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Card className="p-4 text-muted">এখনো কোনো রিসিট নেই।</Card>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">আইডি কার্ড</h2>
        <CardPanel studentId={s.id} cards={cards} action={can(staff.role, "idCards") ? revokeCard.bind(null, s.id) : null} />
      </section>

      {(can(staff.role, "takePayment") && s.status !== "archived") || (online.data ?? []).length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-lg font-semibold">অনলাইনে টাকা দেওয়া</h2>
          {can(staff.role, "takePayment") && s.status !== "archived" ? (
            <Card className="p-4">
              <PayLink studentId={s.id} enabled={settings.data?.online_payment_enabled ?? false} />
            </Card>
          ) : null}
          {(online.data ?? []).length > 0 ? (
            <Table>
              <thead>
                <tr>
                  <th scope="col">সময়</th>
                  <th scope="col" className="text-right!">টাকা</th>
                  <th scope="col">অবস্থা</th>
                  <th scope="col">বিবরণ</th>
                </tr>
              </thead>
              <tbody>
                {(online.data ?? []).map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap">{bnDateTime(o.created_at)}</td>
                    <td className="text-right whitespace-nowrap">{taka(o.amount)}</td>
                    <td>
                      <Badge tone={ONLINE_STATUS[o.status].tone}>{ONLINE_STATUS[o.status].label}</Badge>
                    </td>
                    <td className="text-sm">
                      {o.receipt_id && o.receipts ? (
                        <Link href={`/receipts/${o.receipt_id}`} className={btn.link}>
                          {o.receipts.receipt_no}
                        </Link>
                      ) : null}
                      {o.card_type ? <span className="text-muted"> · {o.card_type}</span> : null}
                      {o.risk_level === 1 ? <Badge tone="warn">ঝুঁকিপূর্ণ</Badge> : null}
                      {o.note ? <div className="text-[13px] text-muted">{o.note}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </section>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">হিসাবের খাতা</h2>
        {entries.data && entries.data.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <th scope="col">তারিখ</th>
                <th scope="col">ধরন</th>
                <th scope="col">খাত · কিস্তি</th>
                <th scope="col" className="text-right!">বাকিতে</th>
                <th scope="col">নোট</th>
              </tr>
            </thead>
            <tbody>
              {entries.data.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{bnDate(e.entry_date)}</td>
                  <td className="whitespace-nowrap">
                    {ENTRY_KIND_NAMES[e.kind]}
                    {e.is_reversal ? <Badge tone="warn">উল্টো এন্ট্রি</Badge> : null}
                  </td>
                  <td>
                    {headName.get(e.fee_head_id) ?? "—"} · {installmentLabel.get(e.installment_id) ?? "—"}
                  </td>
                  <td className={`text-right whitespace-nowrap ${Number(e.signed_amount) < 0 ? "text-ok" : ""}`}>
                    {Number(e.signed_amount) > 0 ? "+ " : ""}
                    {taka(e.signed_amount)}
                  </td>
                  <td className="text-muted">{e.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Card className="p-4 text-muted">খাতায় এখনো কিছু নেই।</Card>
        )}
      </section>
      {can(staff.role, "viewAudit") ? (
        <p className="text-sm">
          <Link href={`/audit?student=${s.id}`} className={btn.link}>
            এই ছাত্রের পরিবর্তনের ইতিহাস →
          </Link>
        </p>
      ) : null}
    </>
  );
}
