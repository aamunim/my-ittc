import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDate, bnNumber, bnTime, taka, todayDhaka } from "@/lib/format";
import { APPROVAL_KIND_NAMES, METHOD_NAMES } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "ড্যাশবোর্ড" };

type Dashboard = {
  today: string;
  collected_today: { amount: number; count: number; cash: number };
  collected_month: { amount: number; count: number; online: number };
  refunded_today: { amount: number; cash: number };
  refunded_month: { amount: number };
  due: { amount: number; students: number };
  overdue: { amount: number; students: number };
  pending_approvals: number;
};

function Stat({ label, value, note, tone = "plain" }: { label: string; value: string; note: string; tone?: "plain" | "warn" }) {
  const box = tone === "warn" ? "border-warn-line bg-warn-soft text-warn" : "border-line bg-card";
  return (
    <div className={`rounded-2xl border px-4.5 py-4 ${box}`}>
      <div className={`text-[13px] ${tone === "warn" ? "" : "text-muted"}`}>{label}</div>
      <div className="text-[26px] font-bold">{value}</div>
      <div className={`text-[13px] ${tone === "warn" ? "" : "text-muted"}`}>{note}</div>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  await requireStaff();
  const denied = (await searchParams).denied === "1";
  const supabase = await createClient();

  const [dash, dues, recent, approvals, lateFees] = await Promise.all([
    supabase.rpc("staff_dashboard"),
    supabase.rpc("staff_batch_dues"),
    supabase
      .from("receipts")
      .select("id, receipt_no, amount, method, received_at, received_by, cancelled_at, students(id, full_name, student_code)")
      .eq("kind", "payment")
      .is("import_batch_id", null)
      .order("received_at", { ascending: false })
      .limit(8),
    supabase
      .from("approvals")
      .select("id, kind, amount, reason, requested_by, requested_at, students(id, full_name, student_code)")
      .eq("status", "pending")
      .order("requested_at")
      .limit(3),
    // The nightly run's charges (it runs at 01:00 Dhaka, so they carry today's date).
    supabase
      .from("late_fee_charges")
      .select("installment_id, amount, students(id, full_name, student_code)")
      .eq("charged_on", todayDhaka())
      .limit(200),
  ]);
  for (const r of [dash, dues, recent, approvals, lateFees]) {
    if (r.error) throw new Error(r.error.message);
  }
  const d = dash.data as unknown as Dashboard;
  const monthOnlineShare = d.collected_month.amount > 0 ? Math.round((d.collected_month.online / d.collected_month.amount) * 100) : 0;

  const requesterIds = [...new Set((approvals.data ?? []).map((a) => a.requested_by))];
  const { data: requesters } = requesterIds.length
    ? await supabase.from("staff").select("user_id, full_name").in("user_id", requesterIds)
    : { data: [] };
  const staffName = new Map((requesters ?? []).map((s) => [s.user_id, s.full_name]));

  return (
    <>
      <PageHeader
        title="ড্যাশবোর্ড"
        subtitle={bnDate(d.today)}
        actions={
          <form action="/students" role="search" className="w-full sm:w-72">
            <label className="sr-only" htmlFor="q">
              স্টুডেন্ট খুঁজুন
            </label>
            <input id="q" name="q" placeholder="স্টুডেন্ট খুঁজুন: ID, নাম বা ফোন" className={inputClass} />
          </form>
        }
      />
      {denied ? <Notice tone="warn">ওই পাতাটি আপনার রোলের জন্য নয়।</Notice> : null}
      {(lateFees.data ?? []).length > 0 ? (
        <details className="rounded-xl border border-line bg-card px-4 py-3 text-[15px]">
          <summary className="cursor-pointer">
            আজ রাতে বিলম্ব ফি যোগ হয়েছে: <b>{bnNumber((lateFees.data ?? []).length)}টা কিস্তিতে</b>, মোট{" "}
            <b>{taka((lateFees.data ?? []).reduce((sum, x) => sum + Number(x.amount), 0))}</b> · তালিকা
          </summary>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {(lateFees.data ?? []).map((x) =>
              x.students ? (
                <li key={x.installment_id}>
                  <Link href={`/students/${x.students.id}`} className={btn.link}>
                    {x.students.student_code} {x.students.full_name}
                  </Link>{" "}
                  {taka(x.amount)}
                </li>
              ) : null,
            )}
          </ul>
        </details>
      ) : null}

      <section aria-label="সারাংশ" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Stat
          label="আজ আদায়"
          value={taka(d.collected_today.amount)}
          note={
            `${bnNumber(d.collected_today.count)}টি লেনদেন · নগদ ${taka(d.collected_today.cash)}` +
            (d.refunded_today.amount > 0 ? ` · ফেরত ${taka(d.refunded_today.amount)}` : "")
          }
        />
        <Stat
          label="এই মাসে"
          value={taka(d.collected_month.amount)}
          note={
            `অনলাইন ${bnNumber(monthOnlineShare)}%` +
            (d.refunded_month.amount > 0 ? ` · ফেরত ${taka(d.refunded_month.amount)}` : "")
          }
        />
        <Stat label="মোট বাকি" value={taka(d.due.amount)} note={`${bnNumber(d.due.students)} জন স্টুডেন্ট`} />
        <Stat
          label="মেয়াদ পার"
          value={taka(d.overdue.amount)}
          note={`${bnNumber(d.overdue.students)} জন`}
          tone={d.overdue.amount > 0 ? "warn" : "plain"}
        />
      </section>

      <div className="flex flex-wrap gap-6">
        <section className="flex min-w-0 flex-[2_1_480px] flex-col gap-2.5">
          <h2 className="text-lg font-semibold">শেষ লেনদেন</h2>
          {recent.data && recent.data.length > 0 ? (
            <Table>
              <thead>
                <tr>
                  <th scope="col">সময়</th>
                  <th scope="col">স্টুডেন্ট</th>
                  <th scope="col">পদ্ধতি</th>
                  <th scope="col" className="text-right!">
                    টাকা
                  </th>
                  <th scope="col">রিসিট</th>
                </tr>
              </thead>
              <tbody>
                {recent.data.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">
                      {bnDate(r.received_at) === bnDate(new Date()) ? bnTime(r.received_at) : bnDate(r.received_at)}
                    </td>
                    <td>
                      {r.students ? (
                        <Link href={`/students/${r.students.id}`} className={btn.link}>
                          {r.students.full_name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      {METHOD_NAMES[r.method]}
                      {r.received_by ? "" : " (অনলাইন)"}
                    </td>
                    <td className="text-right whitespace-nowrap">{taka(r.amount)}</td>
                    <td className="whitespace-nowrap">
                      {r.receipt_no} {r.cancelled_at ? <Badge tone="bad">বাতিল</Badge> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Card className="p-4 text-muted">এখনো কোনো লেনদেন নেই।</Card>
          )}
        </section>

        <section className="flex min-w-0 flex-[1_1_300px] flex-col gap-2.5">
          <h2 className="text-lg font-semibold">
            অনুমোদনের অপেক্ষায় {d.pending_approvals > 0 ? <Badge tone="warn">{bnNumber(d.pending_approvals)}</Badge> : null}
          </h2>
          {approvals.data && approvals.data.length > 0 ? (
            approvals.data.map((a) => (
              <Card key={a.id} className="flex flex-col gap-1.5 px-4 py-3.5">
                <div className="text-sm">
                  <b>
                    {APPROVAL_KIND_NAMES[a.kind]} {a.amount ? taka(a.amount) : ""}
                  </b>{" "}
                  · {a.students?.full_name ?? "—"}
                </div>
                <div className="text-[13px] text-muted">
                  কারণ: {a.reason} · দিয়েছেন {staffName.get(a.requested_by) ?? "—"}
                </div>
              </Card>
            ))
          ) : (
            <Card className="p-4 text-muted">কিছু অপেক্ষায় নেই।</Card>
          )}
          {d.pending_approvals > 0 ? (
            <p className="text-[13px] text-muted">অনুমোদন দেওয়ার পাতা পরের ধাপে আসছে।</p>
          ) : null}
        </section>
      </div>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">ব্যাচ অনুযায়ী বাকি</h2>
        {dues.data && dues.data.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <th scope="col">ব্যাচ</th>
                <th scope="col" className="text-right!">
                  স্টুডেন্ট
                </th>
                <th scope="col" className="text-right!">
                  বাকি
                </th>
                <th scope="col" className="text-right!">
                  মেয়াদ পার
                </th>
              </tr>
            </thead>
            <tbody>
              {dues.data.map((b) => (
                <tr key={`${b.course_id}-${b.batch_id}`}>
                  <th scope="row" className="font-medium">
                    {b.batch_id ? (
                      <Link href={`/students?batch=${b.batch_id}`} className={btn.link}>
                        {b.course_name} · {b.batch_name}
                      </Link>
                    ) : (
                      <>{b.course_name ? `${b.course_name} · ব্যাচ ছাড়া` : "কোর্স ছাড়া"}</>
                    )}
                  </th>
                  <td className="text-right">{bnNumber(b.students_due)}</td>
                  <td className="text-right whitespace-nowrap">{taka(b.due_amount)}</td>
                  <td className={`text-right whitespace-nowrap ${b.overdue_amount > 0 ? "text-warn" : ""}`}>
                    {taka(b.overdue_amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Card className="p-4 text-muted">কারো কিছু বাকি নেই।</Card>
        )}
      </section>
    </>
  );
}
