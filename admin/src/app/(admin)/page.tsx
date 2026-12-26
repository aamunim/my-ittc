import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { Notice, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { dhakaHour, greeting, shortTaka, tillSummary } from "@/lib/dashboard";
import { loadDailyCollections, loadLateFees } from "@/lib/dashboard-load";
import { bnDate, bnShortDay, bnNumber, bnTime, taka, todayDhaka, locale } from "@/lib/format";
import { APPROVAL_KIND_NAMES, METHOD_NAMES } from "@/lib/labels";
import { suspiciousActivity } from "@/lib/money-safety";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { CollectionChart } from "./collection-chart";
import { RedFlags } from "./red-flags";

export function generateMetadata(): Metadata {
  return { title: say("Dashboard", "ড্যাশবোর্ড") };
}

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

function Kpi({ icon, label, value, note, href, tone = "plain" }: { icon: IconName; label: string; value: string; note: string; href?: string; tone?: "plain" | "warn" }) {
  const warn = tone === "warn";
  const body = (
    <>
      <span className={`absolute top-3.5 right-3.5 hidden sm:grid size-8 place-items-center rounded-[10px] ${warn ? "bg-[#ffe3c7] text-warn dark:bg-warn-soft" : "bg-accent-soft text-accent"}`}>
        <Icon name={icon} className="size-4.5" />
      </span>
      <div className={`text-[13px] ${warn ? "text-warn" : "text-muted"}`}>{label}</div>
      <div className="mt-0.5 text-lg font-bold sm:pr-9 sm:text-2xl">{value}</div>
      <div className={`text-[12.5px] ${warn ? "text-warn" : "text-muted"}`}>{note}</div>
    </>
  );
  const box = `relative block rounded-[18px] border px-3.5 py-3 sm:px-4 sm:py-3.5 ${warn ? "border-warn-line bg-warn-soft" : "border-line bg-card"}`;
  return href ? (
    <Link href={href} className={`${box} transition hover:-translate-y-0.5 hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const w = 170;
  const h = 44;
  const pts = values.map((v, i) => [4 + (i * (w - 8)) / Math.max(values.length - 1, 1), 4 + (h - 8) * (1 - v / max)] as const);
  const last = pts.at(-1);
  return (
    <svg viewBox={`0 0 ${w} ${h + 12}`} className="absolute top-5.5 right-5.5 hidden h-14 w-[170px] sm:block" role="img" aria-label={say("Line of the last 7 days' collection", "গত ৭ দিনের আদায়ের রেখা")}>
      <polyline fill="none" stroke="#ffffffcc" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => p.join(",")).join(" ")} />
      {last ? <circle cx={last[0]} cy={last[1]} r="4" fill="#f2a600" stroke="#4338ca" strokeWidth="2" /> : null}
      <text x="4" y={h + 10} fill="#ffffffaa" fontSize="10">
        {say("Last 7 days", "গত ৭ দিন")}
      </text>
    </svg>
  );
}

const LATE_SHOWN = 200; // names listed; the count and the sum are of all
const card = "rounded-[20px] border border-line bg-card px-5 py-4.5";

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const staff = await requireStaff();
  const denied = (await searchParams).denied === "1";
  const supabase = await createClient();

  const [dash, dues, recent, approvals, late, days, flags, noPlan, mismatches] = await Promise.all([
    supabase.rpc("staff_dashboard"),
    supabase.rpc("staff_batch_dues"),
    supabase
      .from("receipts")
      .select("id, receipt_no, amount, method, received_at, received_by, cancelled_at, students(id, full_name, student_code)")
      .eq("kind", "payment")
      .is("import_batch_id", null)
      .order("received_at", { ascending: false })
      .limit(6),
    supabase
      .from("approvals")
      .select("id, kind, amount, reason, requested_by, requested_at, students(id, full_name, student_code)")
      .eq("status", "pending")
      .order("requested_at")
      .limit(3),
    // The nightly run's charges (it runs at 01:00 Dhaka, so they carry today's date).
    loadLateFees(todayDhaka()),
    loadDailyCollections(),
    can(staff.role, "approve") ? supabase.rpc("suspicious_activity") : null,
    // Active students with no fee plan yet: nothing will be charged to them until they get one.
    can(staff.role, "editFees")
      ? supabase.from("student_list").select("id", { count: "exact", head: true }).eq("status", "active").eq("has_plan", false)
      : null,
    // Online money of another amount than asked for: no receipt until the office looks.
    can(staff.role, "takePayment")
      ? supabase.from("online_payments").select("id", { count: "exact", head: true }).not("mismatch_at", "is", null).is("resolved_at", null)
      : null,
  ]);
  for (const r of [dash, dues, recent, approvals]) {
    if (r.error) throw new Error(r.error.message);
  }
  const d = dash.data as unknown as Dashboard;
  const monthOnlineShare = d.collected_month.amount > 0 ? Math.round((d.collected_month.online / d.collected_month.amount) * 100) : 0;

  // Today's split: cash, online (through the gateway), and the rest (bank, mobile, cheque by hand).
  const todayRow = days?.at(-1);
  const online = Math.min(todayRow?.online ?? 0, d.collected_today.amount);
  const cash = d.collected_today.cash;
  const other = Math.max(d.collected_today.amount - cash - online, 0);
  const split = [
    { label: say("Cash", "নগদ"), value: cash, color: "#ffffff" },
    { label: say("Online", "অনলাইন"), value: online, color: "#f2a600" },
    { label: say("Other", "অন্যান্য"), value: other, color: "#7fd3ee" },
  ].filter((s) => s.value > 0);
  const summary = days ? tillSummary(days) : null;
  const diff = summary ? d.collected_today.amount - summary.yesterday : null;

  const requesterIds = [...new Set((approvals.data ?? []).map((a) => a.requested_by))];
  const { data: requesters } = requesterIds.length
    ? await supabase.from("staff").select("user_id, full_name").in("user_id", requesterIds)
    : { data: [] };
  const staffName = new Map((requesters ?? []).map((s) => [s.user_id, s.full_name]));

  const topDues = [...(dues.data ?? [])].sort((a, b) => Number(b.due_amount) - Number(a.due_amount)).slice(0, 5);
  const maxDue = Math.max(...topDues.map((b) => Number(b.due_amount)), 1);
  // Red flags are a help, not the page: if they cannot be read, the dashboard still opens.
  if (flags?.error) console.error("suspicious_activity:", flags.error.message);
  const redFlags = flags && !flags.error ? suspiciousActivity(flags.data) : null;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold">
            {greeting(dhakaHour())}, {staff.fullName}
          </h1>
          <p className="text-muted">{new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d.today}T00:00:00Z`))}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(staff.role, "editStudents") ? (
            <Link href="/students/new" className={`${btn.secondary} rounded-xl`}>
              <Icon name="plus" className="size-4" />{say(" New student", " নতুন স্টুডেন্ট")}
            </Link>
          ) : null}
          {can(staff.role, "takePayment") ? (
            <Link href="/counter" className={`${btn.primary} rounded-xl shadow-[0_6px_14px_#4f46e533]`}>
              <Icon name="money" className="size-4" />{say(" Take payment", " টাকা নিন")}
            </Link>
          ) : null}
        </div>
      </header>

      {denied ? <Notice tone="warn">{say("That page is not for your role.", "ওই পাতাটি আপনার রোলের জন্য নয়।")}</Notice> : null}
      {noPlan?.count ? (
        <Notice tone="warn">
          {say(`${bnNumber(noPlan.count)} active ${plural(bnNumber(noPlan.count), "student has", "students have")} no fee plan. Without one, their course fee instalments are not set. `, `${bnNumber(noPlan.count)} জন সক্রিয় স্টুডেন্টের কোনো ফি প্ল্যান নেই। প্ল্যান না দিলে তাদের কোর্স ফির কিস্তি বসবে না। `)}
          <Link href="/students?plan=none" className={btn.link}>
            {say("See the list →", "তালিকা দেখুন →")}
          </Link>
        </Notice>
      ) : null}
      {mismatches?.count ? (
        <Notice tone="bad">
          {say(`${bnNumber(mismatches.count)} online ${plural(bnNumber(mismatches.count), "payment", "payments")} came in with another amount than asked for, so there is no receipt. `, `${bnNumber(mismatches.count)}টি অনলাইন পেমেন্টে যত চাওয়া হয়েছিল তত টাকা আসেনি, তাই রসিদ হয়নি। `)}
          <Link href="/online-payments?state=mismatch" className={btn.link}>
            {say("Look at it →", "দেখুন →")}
          </Link>
        </Notice>
      ) : null}
      {redFlags ? <RedFlags s={redFlags} canSeeChecks={staff.role === "super_admin"} /> : null}
      {late.length > 0 ? (
        <details className="rounded-xl border border-line bg-card px-4 py-3 text-[15px]">
          <summary className="cursor-pointer">
            {say("Late fees added tonight: ", "আজ রাতে বিলম্ব ফি যোগ হয়েছে: ")}<b>{say(`on ${bnNumber(late.length)} ${plural(bnNumber(late.length), "instalment", "instalments")}`, `${bnNumber(late.length)}টা কিস্তিতে`)}</b>{say(", in all ", ", মোট ")}<b>{taka(late.reduce((sum, x) => sum + Number(x.amount), 0))}</b>{say(" · List", " · তালিকা")}
          </summary>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {late.slice(0, LATE_SHOWN).map((x) =>
              x.students ? (
                <li key={`${x.installment_id}-${x.tier}`}>
                  <Link href={`/students/${x.students.id}`} className={btn.link}>
                    {x.students.student_code} {x.students.full_name}
                  </Link>{" "}
                  {taka(x.amount)}
                </li>
              ) : null,
            )}
            {late.length > LATE_SHOWN ? <li className="text-muted">{say(`${bnNumber(late.length - LATE_SHOWN)} more`, `আরও ${bnNumber(late.length - LATE_SHOWN)}টা`)}</li> : null}
          </ul>
        </details>
      ) : null}

      <section aria-label={say("Summary", "সারাংশ")} className="grid gap-4.5 lg:grid-cols-[1.35fr_1fr]">
        <div className="relative overflow-hidden rounded-[22px] bg-linear-135 from-accent via-[#4338ca] to-[#312e81] px-6 py-5.5 text-white">
          <span aria-hidden className="pointer-events-none absolute -right-2 -bottom-16 text-[240px] leading-none font-bold text-white/6">
            ৳
          </span>
          {days ? <Sparkline values={days.slice(-7).map((x) => x.amount)} /> : null}
          <div className="text-sm opacity-80">{say("Collected today", "আজ আদায়")}</div>
          <div className="my-1 text-[44px] leading-tight font-bold">{taka(d.collected_today.amount)}</div>
          <div className="text-sm opacity-85">
            {say(`${bnNumber(d.collected_today.count)} ${plural(bnNumber(d.collected_today.count), "payment", "payments")}${diff !== null && diff !== 0 ? ` · ${taka(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than yesterday` : ""}${d.refunded_today.amount > 0 ? ` · refunded ${taka(d.refunded_today.amount)}` : ""}`, `${bnNumber(d.collected_today.count)}টি লেনদেন${diff !== null && diff !== 0 ? ` · গতকালের চেয়ে ${taka(Math.abs(diff))} ${diff > 0 ? "বেশি" : "কম"}` : ""}${d.refunded_today.amount > 0 ? ` · ফেরত ${taka(d.refunded_today.amount)}` : ""}`)}
          </div>
          {split.length > 0 ? (
            <>
              <div className="mt-4 flex h-2.5 max-w-md gap-0.5 overflow-hidden rounded-md" aria-hidden>
                {split.map((s) => (
                  <i key={s.label} className="block" style={{ width: `${(s.value / d.collected_today.amount) * 100}%`, background: s.color }} />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                {split.map((s) => (
                  <span key={s.label} className="inline-flex items-center gap-1.5">
                    <i className="inline-block size-2.5 rounded-[3px]" style={{ background: s.color }} />
                    {s.label} {taka(s.value)}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-4 text-sm opacity-80">{say("No money has come in yet today.", "আজ এখনো কোনো টাকা আসেনি।")}</div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
          <Kpi icon="chart" label={say("This month", "এই মাসে")} value={taka(d.collected_month.amount)} note={say(`${bnNumber(monthOnlineShare)}% online${d.refunded_month.amount > 0 ? ` · refunded ${taka(d.refunded_month.amount)}` : ""}`, `অনলাইন ${bnNumber(monthOnlineShare)}%${d.refunded_month.amount > 0 ? ` · ফেরত ${taka(d.refunded_month.amount)}` : ""}`)} href={`/reports?from=${todayDhaka().slice(0, 8)}01&to=${todayDhaka()}`} />
          <Kpi icon="clock" label={say("Total due", "মোট বাকি")} value={taka(d.due.amount)} note={say(`${bnNumber(d.due.students)} ${plural(bnNumber(d.due.students), "student", "students")}`, `${bnNumber(d.due.students)} জন স্টুডেন্ট`)} href="/reports?tab=dues" />
          <Kpi
            icon="alert"
            label={say("Overdue", "মেয়াদ পার")}
            value={taka(d.overdue.amount)}
            note={say(`${bnNumber(d.overdue.students)} ${plural(bnNumber(d.overdue.students), "student", "students")}${d.overdue.amount > 0 ? " · View →" : ""}`, `${bnNumber(d.overdue.students)} জন${d.overdue.amount > 0 ? " · দেখুন →" : ""}`)}
            href="/reports?tab=dues&overdue=1"
            tone={d.overdue.amount > 0 ? "warn" : "plain"}
          />
          <Kpi icon="check" label={say("Waiting for approval", "অনুমোদনের অপেক্ষায়")} value={say(`${bnNumber(d.pending_approvals)}`, `${bnNumber(d.pending_approvals)}টি`)} note={d.pending_approvals > 0 ? say("View →", "দেখুন →") : say("Nothing is waiting", "কিছু অপেক্ষায় নেই")} href="/approvals" />
        </div>
      </section>

      <section className="grid gap-4.5 lg:grid-cols-[1.6fr_1fr]">
        <div className={card}>
          <h2 className="text-[16.5px] font-semibold">{say("Collected in the last 14 days", "গত ১৪ দিনের আদায়")}</h2>
          <p className="mb-3 text-[13px] text-muted">{say("The orange bar is today · point at a bar to see the amount", "কমলা বারটা আজ · বারের উপর মাউস রাখলে টাকার অঙ্ক দেখাবে")}</p>
          {days ? <CollectionChart days={days.slice(-14)} /> : <p className="text-sm text-muted">{say("The chart cannot be shown right now.", "চার্টটা এখন দেখানো যাচ্ছে না।")}</p>}
        </div>
        <div className={card}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[16.5px] font-semibold">{say("Dues by batch", "ব্যাচ অনুযায়ী বাকি")}</h2>
            <Link href="/reports?tab=dues" className={`${btn.link} text-[13px]`}>
              {say("See all", "সব দেখুন")}
            </Link>
          </div>
          <p className="mb-2 text-[13px] text-muted">{say(`The ${bnNumber(topDues.length || 5)} with the largest dues`, `সবচেয়ে বেশি বাকি থাকা ${bnNumber(topDues.length || 5)}টা`)}</p>
          {topDues.length > 0 ? (
            <ul>
              {topDues.map((b) => {
                const name = b.batch_id ? `${b.course_name} · ${b.batch_name}` : b.course_name ? say(`${b.course_name} · no batch`, `${b.course_name} · ব্যাচ ছাড়া`) : say("No course", "কোর্স ছাড়া");
                const row = (
                  <>
                    <span className="truncate">{name}</span>
                    <span className="h-2.5 overflow-hidden rounded-md bg-page">
                      <i className="block h-full rounded-r-[4px] bg-accent" style={{ width: `${(Number(b.due_amount) / maxDue) * 100}%` }} />
                    </span>
                    <b className="text-right font-semibold whitespace-nowrap">{shortTaka(Number(b.due_amount))}</b>
                  </>
                );
                return (
                  <li key={`${b.course_id}-${b.batch_id}`}>
                    {b.batch_id ? (
                      <Link href={`/students?batch=${b.batch_id}`} className="my-1 grid grid-cols-[minmax(0,7.5rem)_1fr_4.5rem] items-center gap-2.5 rounded-lg py-1 text-[13.5px] hover:bg-page" title={say(`${bnNumber(b.students_due)} ${plural(bnNumber(b.students_due), "student", "students")} · overdue ${taka(b.overdue_amount)}`, `${bnNumber(b.students_due)} জন · মেয়াদ পার ${taka(b.overdue_amount)}`)}>
                        {row}
                      </Link>
                    ) : (
                      <div className="my-1 grid grid-cols-[minmax(0,7.5rem)_1fr_4.5rem] items-center gap-2.5 py-1 text-[13.5px]">{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">{say("Nobody owes anything.", "কারো কিছু বাকি নেই।")}</p>
          )}
        </div>
      </section>

      <section className="grid gap-4.5 lg:grid-cols-[1.6fr_1fr]">
        <div className={card}>
          <h2 className="text-[16.5px] font-semibold">{say("Latest payments", "শেষ লেনদেন")}</h2>
          <p className="mb-3 text-[13px] text-muted">{say("Newest first", "নতুনটা উপরে")}</p>
          {recent.data && recent.data.length > 0 ? (
            <div className="receipt-tape relative rounded-[4px] border border-[#efe7d6] bg-(--tape) dark:border-line px-4 pt-1.5 pb-3.5">
              {recent.data.map((r) => (
                <Link
                  key={r.id}
                  href={`/receipts/${r.id}`}
                  className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-dashed border-[#e8dfcb] py-2.5 text-sm last:border-b-0 hover:bg-[#fbf6ea] dark:border-line dark:hover:bg-page"
                >
                  <time className="text-[12.5px] text-muted">{bnDate(r.received_at) === bnDate(new Date()) ? bnTime(r.received_at) : bnShortDay(r.received_at)}</time>
                  <span className="min-w-0">
                    <span className="block truncate">{r.students?.full_name ?? "—"}</span>
                    <span className="block truncate text-xs text-muted">
                      {say(`${r.students?.student_code ?? ""} · receipt ${r.receipt_no}`, `${r.students?.student_code ?? ""} · রসিদ ${r.receipt_no}`)}
                    </span>
                  </span>
                  <span className="text-right whitespace-nowrap">
                    <b className={`tabular-nums ${r.cancelled_at ? "text-muted line-through" : ""}`}>{taka(r.amount)}</b>
                    <span className={`ml-1.5 rounded-full px-1.75 py-px text-[11px] ${r.received_by ? "bg-accent-soft text-accent" : "bg-[#fff0e6] text-[#a44514] dark:bg-warn-soft dark:text-warn"}`}>
                      {r.cancelled_at ? say("Cancelled", "বাতিল") : r.received_by ? METHOD_NAMES[r.method] : say("Online", "অনলাইন")}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{say("No payments yet.", "এখনো কোনো লেনদেন নেই।")}</p>
          )}
        </div>
        <div className={card}>
          <h2 className="text-[16.5px] font-semibold">{say("Waiting for approval", "অনুমোদনের অপেক্ষায়")}</h2>
          <p className="mb-3 text-[13px] text-muted">{can(staff.role, "approve") ? say("You can approve", "আপনি অনুমোদন দিতে পারেন") : say("Accounts or the super admin approve", "অনুমোদন দেন হিসাব বা সুপার অ্যাডমিন")}</p>
          {approvals.data && approvals.data.length > 0 ? (
            <ul className="flex flex-col gap-2.5">
              {approvals.data.map((a) => (
                <li key={a.id}>
                  <Link href="/approvals" className="flex items-start gap-2.5 rounded-2xl border border-line px-3.25 py-2.75 hover:border-accent">
                    <span className="grid size-7.5 shrink-0 place-items-center rounded-[9px] bg-warn-soft text-warn">
                      <Icon name={a.kind === "discount" ? "money" : a.kind === "refund" ? "undo" : "x"} className="size-4" />
                    </span>
                    <span className="min-w-0 text-sm">
                      <b>
                        {APPROVAL_KIND_NAMES[a.kind]} {a.amount ? taka(a.amount) : ""}
                      </b>{" "}
                      · {a.students?.full_name ?? "—"}
                      <span className="block text-[12.5px] text-muted">
                        {say(`Reason: ${a.reason} · by ${staffName.get(a.requested_by) ?? "—"}`, `কারণ: ${a.reason} · দিয়েছেন ${staffName.get(a.requested_by) ?? "—"}`)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{say("Nothing is waiting.", "কিছু অপেক্ষায় নেই।")}</p>
          )}
        </div>
      </section>
    </>
  );
}
