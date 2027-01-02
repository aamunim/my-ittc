import type { Metadata } from "next";
import Link from "next/link";
import { Progress } from "@/app/(admin)/reports/report-parts";
import { Badge, Card, EmptyState, PageHeader, Table, btn } from "@/components/ui";
import { allRows } from "@/lib/all-rows";
import { requireStaff } from "@/lib/auth";
import { addUp, batchTone, chunks, paidPct, type OverviewRow } from "@/lib/course-overview";
import { bnDateTime, bnNumber, taka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { loadBatch } from "../load-batch";
import { loginState } from "@/lib/app-login";
import { plural, say } from "@/lib/say";
import { BatchAppLogins } from "./app-logins";

export function generateMetadata(): Metadata {
  return { title: say("Batch", "ব্যাচ") };
}
// Making a batch's app passwords (a server action on this page) can take a while.
export const maxDuration = 60;

type Money = { fee: number; paid: number; due: number; overdue: number };
type PlanTag = { id: string; name: string; own: boolean };

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "bad" }) {
  const color = tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <Card className="min-w-0 p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`truncate text-xl font-semibold tabular-nums ${color}`}>{value}</div>
      {sub ? <div className="truncate text-xs text-muted">{sub}</div> : null}
    </Card>
  );
}

export default async function BatchPage({ params }: PageProps<"/courses/batches/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  const supabase = await createClient();
  const b = await loadBatch(supabase, id);
  const fees = can(staff.role, "editFees");

  const [students, overview, recent, logins, appSettings, planRows] = await Promise.all([
    supabase
      .from("students")
      .select("id, student_code, full_name, status, phone")
      .eq("batch_id", b.id)
      .neq("status", "archived")
      .order("student_code"),
    supabase.rpc("course_overview"),
    supabase
      .from("receipts")
      .select("id, receipt_no, amount, kind, received_at, cancelled_at, student_id, students!inner(full_name, batch_id)")
      .eq("students.batch_id", b.id)
      .order("received_at", { ascending: false })
      .limit(8),
    supabase.rpc("staff_batch_app_logins", { p_batch_id: b.id }),
    supabase.from("app_settings").select("app_password_login").maybeSingle(),
    supabase.from("student_list").select("id, plans").eq("batch_id", b.id).neq("status", "archived"),
  ]);
  if (planRows.error) throw new Error(planRows.error.message);
  if (logins.error) throw new Error(logins.error.message);
  if (students.error) throw new Error(students.error.message);
  if (overview.error) throw new Error(overview.error.message);
  if (recent.error) throw new Error(recent.error.message);

  // Money per student: balances and overdue installments, read in chunks to keep URLs short.
  const list = students.data ?? [];
  const phoneOf = new Map(list.map((s) => [s.id, s.phone]));
  const money = new Map<string, Money>();
  for (const ids of chunks(list.map((s) => s.id))) {
    const [bal, late] = await Promise.all([
      supabase.from("student_balances").select("student_id, charged, discounted, paid, refunded, balance").in("student_id", ids),
      // Many overdue instalments each: more than a thousand for a hundred students.
      allRows((from, to) =>
        supabase
          .from("installment_balances")
          .select("student_id, balance")
          .in("student_id", ids)
          .eq("status", "overdue")
          .gt("balance", 0)
          .order("installment_id")
          .range(from, to),
      ),
    ]);
    if (bal.error) throw new Error(bal.error.message);
    const lateOf = new Map<string, number>();
    for (const l of late) lateOf.set(l.student_id, (lateOf.get(l.student_id) ?? 0) + Number(l.balance ?? 0));
    for (const r of bal.data ?? []) {
      const due = Math.max(0, Number(r.balance ?? 0));
      money.set(r.student_id, {
        fee: Number(r.charged ?? 0) - Number(r.discounted ?? 0),
        paid: Number(r.paid ?? 0) - Number(r.refunded ?? 0),
        due,
        overdue: Math.min(lateOf.get(r.student_id) ?? 0, due),
      });
    }
  }

  // Who is on which plan: one chip per shared plan, one for all own plans, one for none.
  const plansOf = new Map((planRows.data ?? []).map((r) => [r.id, (Array.isArray(r.plans) ? r.plans : []) as PlanTag[]]));
  const chipsBy = new Map<string, { name: string; count: number }>();
  let ownCount = 0;
  let noneCount = 0;
  for (const s of list) {
    const ps = plansOf.get(s.id) ?? [];
    if (ps.length === 0) noneCount++;
    if (ps.some((x) => x.own)) ownCount++;
    for (const x of ps.filter((y) => !y.own)) {
      const c = chipsBy.get(x.id) ?? { name: x.name, count: 0 };
      c.count++;
      chipsBy.set(x.id, c);
    }
  }
  const planChips = [...chipsBy.values()].sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));

  const t = addUp(((overview.data ?? []) as OverviewRow[]).filter((r) => r.batch_id === b.id));
  const rows = list
    .map((s) => ({ ...s, m: money.get(s.id) ?? { fee: 0, paid: 0, due: 0, overdue: 0 } }))
    .sort((x, y) => y.m.overdue - x.m.overdue || y.m.due - x.m.due || x.student_code.localeCompare(y.student_code));
  const owing = rows.filter((r) => r.m.due > 0).length;
  const pct = paidPct(t);

  return (
    <>
      <PageHeader
        title={b.name}
        subtitle={
          <>
            <Link href="/courses" className={btn.link}>
              {say("Courses and batches", "কোর্স ও ব্যাচ")}
            </Link>{" "}
            › {b.courses?.name ?? ""}
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/students?batch=${b.id}`} className={btn.secondary}>
              {say("Open in the student list", "স্টুডেন্ট তালিকায় খুলুন")}
            </Link>
            {fees ? (
              <>
                <Link href={`/courses/batches/${b.id}/plan`} className={btn.secondary}>
                  {say("Give a plan", "প্ল্যান দিন")}
                </Link>
                <Link href={`/courses/batches/${b.id}/charge`} className={btn.secondary}>
                  {say("Charge", "চার্জ")}
                </Link>
              </>
            ) : null}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={say("Students", "স্টুডেন্ট")} value={bnNumber(t.students)} sub={say(`${bnNumber(t.active)} active`, `সক্রিয় ${bnNumber(t.active)} জন`)} />
        <Tile label={say("Collected this month", "এ মাসে আদায়")} value={taka(t.collected_month)} tone="ok" />
        <Tile label={say("Due", "বাকি")} value={taka(t.due)} sub={say(`from ${bnNumber(owing)} ${plural(bnNumber(owing), "student", "students")}`, `${bnNumber(owing)} জনের কাছে`)} />
        <Tile
          label={say("Overdue", "মেয়াদোত্তীর্ণ")}
          value={taka(t.overdue)}
          sub={t.overdue > 0 ? say("past the instalment date", "কিস্তির তারিখ পার হয়েছে") : say("Nobody is late", "কারো দেরি নেই")}
          tone={t.overdue > 0 ? "bad" : undefined}
        />
      </div>

      <Card className="flex flex-col gap-2 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{say("Fees collected", "ফি আদায়")}</h2>
          <span className="text-sm text-muted tabular-nums">
            {taka(t.paid)} / {taka(t.fee)} · {bnNumber(Math.round(pct))}%
          </span>
        </div>
        <Progress pct={pct} tone={batchTone(t)} />
      </Card>

      {list.length > 0 ? (
        <Card className="flex flex-col gap-2 p-5">
          <h2 className="font-semibold">{say("Fee plan", "ফি প্ল্যান")}</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            {planChips.map((c) => (
              <span key={c.name} className="rounded-full border border-line bg-page px-3 py-1">
                {c.name} <b className="tabular-nums">{bnNumber(c.count)}</b>
              </span>
            ))}
            {ownCount > 0 ? (
              <span className="rounded-full bg-accent-soft px-3 py-1 text-accent">
                {say("Own plan ", "নিজস্ব প্ল্যান ")}<b className="tabular-nums">{bnNumber(ownCount)}</b>
              </span>
            ) : null}
            {noneCount > 0 ? (
              <Link href={`/students?batch=${b.id}&plan=none`} className="rounded-full bg-warn-soft px-3 py-1 text-warn hover:underline">
                {say("No plan ", "প্ল্যান নেই ")}<b className="tabular-nums">{bnNumber(noneCount)}</b> →
              </Link>
            ) : (
              <span className="rounded-full bg-ok-soft px-3 py-1 text-ok">{say("✓ Everyone has a plan", "✓ সবার প্ল্যান আছে")}</span>
            )}
          </div>
        </Card>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{say(`Students (${bnNumber(rows.length)})`, `স্টুডেন্ট (${bnNumber(rows.length)})`)}</h2>
        {rows.length === 0 ? (
          <EmptyState
            art="people"
            title={say("Nobody is in this batch yet", "এই ব্যাচে এখনো কেউ নেই")}
            action={
              can(staff.role, "editStudents") ? (
                <Link href="/students/new" className={btn.primary}>
                  {say("Admit a new student", "নতুন স্টুডেন্ট ভর্তি করুন")}
                </Link>
              ) : null
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{say("Student", "স্টুডেন্ট")}</th>
                <th className="hidden sm:table-cell">{say("Status", "অবস্থা")}</th>
                <th className="hidden lg:table-cell">{say("Plan", "প্ল্যান")}</th>
                <th className="hidden text-right! md:table-cell">{say("Fee", "ফি")}</th>
                <th className="min-w-24">{say("Collection", "আদায়")}</th>
                <th className="text-right!">{say("Due", "বাকি")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">
                    <Link href={`/students/${r.id}`} className={`${btn.link} font-medium`}>
                      {r.full_name}
                    </Link>
                    <div className="text-xs text-muted">{r.student_code}</div>
                  </td>
                  <td className="hidden whitespace-nowrap sm:table-cell">
                    <Badge tone={r.status === "active" ? "ok" : r.status === "dropped" ? "warn" : "accent"}>
                      {STUDENT_STATUS_NAMES[r.status]}
                    </Badge>
                  </td>
                  <td className="hidden lg:table-cell">
                    {(plansOf.get(r.id) ?? []).length === 0 ? (
                      fees ? (
                        <Link href={`/students/${r.id}/plan`} className="text-xs text-warn hover:underline">
                          {say("No plan · give one", "প্ল্যান নেই · দিন")}
                        </Link>
                      ) : (
                        <span className="text-xs text-warn">{say("No plan", "প্ল্যান নেই")}</span>
                      )
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {(plansOf.get(r.id) ?? []).map((x) => (
                          <span
                            key={x.id}
                            className={`rounded-full px-2 py-0.5 text-xs ${x.own ? "bg-accent-soft text-accent" : "bg-page text-ink"}`}
                          >
                            {x.own ? say("Own", "নিজস্ব") : x.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="hidden text-right whitespace-nowrap tabular-nums md:table-cell">{taka(r.m.fee)}</td>
                  <td>
                    <Progress pct={paidPct(r.m)} tone={batchTone(r.m)} />
                    <div className="mt-1 text-xs text-muted">{bnNumber(Math.round(paidPct(r.m)))}%</div>
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    {r.m.due > 0 ? taka(r.m.due) : <span className="text-ok">—</span>}
                    {r.m.overdue > 0 ? <div className="text-xs text-bad">{say(`Late ${taka(r.m.overdue)}`, `দেরি ${taka(r.m.overdue)}`)}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      {(logins.data ?? []).length > 0 ? (
        <section id="app-login" className="flex scroll-mt-4 flex-col gap-2">
          <h2 className="font-semibold">{say("App passwords", "অ্যাপের পাসওয়ার্ড")}</h2>
          <Card className="p-4">
            <BatchAppLogins
              batchId={b.id}
              batchName={[b.courses?.name, b.name].filter(Boolean).join(" · ")}
              canEdit={can(staff.role, "editStudents")}
              passwordOn={appSettings.data?.app_password_login ?? false}
              rows={(logins.data ?? []).map((r) => ({
                id: r.student_id,
                code: r.student_code,
                name: r.full_name,
                phone: phoneOf.get(r.student_id) ?? null,
                state: loginState(r.has_login ? r : null),
                entered: r.has_login && !r.must_change,
              }))}
            />
          </Card>
        </section>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{say("Latest receipts", "সাম্প্রতিক রসিদ")}</h2>
        {(recent.data ?? []).length === 0 ? (
          <Card className="p-4 text-sm text-muted">{say("This batch has no receipts yet.", "এই ব্যাচে এখনো কোনো রসিদ নেই।")}</Card>
        ) : (
          <Card className="divide-y divide-line">
            {(recent.data ?? []).map((r) => (
              <Link
                key={r.id}
                href={`/receipts/${r.id}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-page"
              >
                <span className="min-w-0">
                  <span className="font-medium">{r.students?.full_name}</span>
                  <span className="block text-xs text-muted">
                    {r.receipt_no} · {bnDateTime(r.received_at)}
                  </span>
                </span>
                <span className="flex items-center gap-2 tabular-nums">
                  {r.cancelled_at ? <Badge tone="bad">{say("Cancelled", "বাতিল")}</Badge> : null}
                  <span className={r.kind === "refund" ? "text-bad" : r.cancelled_at ? "text-muted line-through" : "text-ok"}>
                    {r.kind === "refund" ? "−" : "+"}
                    {taka(r.amount)}
                  </span>
                </span>
              </Link>
            ))}
          </Card>
        )}
      </section>
    </>
  );
}
