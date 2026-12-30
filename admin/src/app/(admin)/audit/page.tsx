import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, btn, inputClass } from "@/components/ui";
import {
  AUDIT_ACTIONS,
  AUDIT_GROUPS,
  AUDIT_PAGE_SIZE,
  type AuditFilters,
  type AuditGroup,
  type AuditRow,
  type Names,
  auditGroupOf,
  describe,
  groupAuditDays,
  isAuditAction,
  nextDay,
  readAuditFilters,
  receiptAuditFilter,
} from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { bnDate, bnNumber, bnTime, todayDhaka } from "@/lib/format";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Audit log", "অডিট লগ") };
}

const TONE = { INSERT: "ok", UPDATE: "accent", DELETE: "bad", SECURITY: "warn", APP_LOGIN: "accent" } as const;
const ICON_TONE = {
  ok: "bg-ok-soft text-ok",
  accent: "bg-accent-soft text-accent",
  bad: "bg-bad-soft text-bad",
  warn: "bg-warn-soft text-warn",
} as const;

// One small line icon per filter group (24×24, stroked).
const ICONS: Record<AuditGroup | "other", string> = {
  students: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0",
  installments: "M7 3v3M17 3v3M4 8h16M5 5h14v15H5z",
  receipts: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  approvals: "M9 12l2 2 4-4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  courses: "M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7",
  fees: "M3 12V3h9l9 9-9 9zM7.5 7.5h.01",
  staff: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  exams: "M4 20h4L19 9l-4-4L4 16z",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4",
  import: "M12 16V4M7 9l5-5 5 5M4 20h16",
  cash: "M3 7h18v12H3zM16 13h2M6 4h12",
  other: "M12 8v4l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
};

// "আজ", "গতকাল" or the date.
function dayLabel(day: string, today: string): string {
  if (day === today) return say("Today", "আজ");
  if (nextDay(day) === today) return say("Yesterday", "গতকাল");
  return bnDate(`${day}T12:00:00+06:00`);
}

function href(f: AuditFilters, page: number): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, page: page > 1 ? String(page) : "" })) if (v) q.set(k, String(v));
  const s = q.toString();
  return s ? `/audit?${s}` : "/audit";
}

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  await requireRole(CAN.viewAudit);
  const today = todayDhaka();
  const f = readAuditFilters(await searchParams, today);
  const supabase = await createClient();

  let q = supabase
    .from("audit_entries")
    .select("id, at, actor, action, table_name, row_id, old_data, new_data, logo_changed, signature_changed");
  if (f.from) q = q.gte("at", `${f.from}T00:00:00+06:00`);
  if (f.to) q = q.lt("at", `${nextDay(f.to)}T00:00:00+06:00`);
  if (f.actor === "system") q = q.is("actor", null);
  else if (f.actor) q = q.eq("actor", f.actor);
  if (f.group) q = q.in("table_name", [...AUDIT_GROUPS[f.group].tables]);
  if (f.action) q = q.eq("action", f.action);
  if (f.student) {
    const s = f.student;
    q = q.or(
      [
        `and(table_name.eq.students,row_id.eq.${s})`,
        ...["student_installments", "approvals", "receipts"].flatMap((t) => [
          `and(table_name.eq.${t},new_data->>student_id.eq.${s})`,
          `and(table_name.eq.${t},old_data->>student_id.eq.${s})`,
        ]),
      ].join(","),
    );
  }
  if (f.receipt) q = q.or(receiptAuditFilter(f.receipt));
  const from = (f.page - 1) * AUDIT_PAGE_SIZE;
  const [log, staff, courses, batches, student, receipt] = await Promise.all([
    q
      .order("at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + AUDIT_PAGE_SIZE),
    supabase.from("staff").select("user_id, full_name").order("full_name"),
    supabase.from("courses").select("id, name"),
    supabase.from("batches").select("id, name"),
    f.student ? supabase.from("students").select("id, student_code, full_name").eq("id", f.student).maybeSingle() : null,
    f.receipt ? supabase.from("receipts").select("id, receipt_no").eq("id", f.receipt).maybeSingle() : null,
  ]);
  for (const r of [log, staff, courses, batches]) if (r.error) throw new Error(r.error.message);

  const names: Names = {
    staff: new Map((staff.data ?? []).map((s) => [s.user_id, s.full_name])),
    courses: new Map((courses.data ?? []).map((c) => [c.id, c.name])),
    batches: new Map((batches.data ?? []).map((b) => [b.id, b.name])),
  };
  const rows = (log.data ?? []) as AuditRow[];
  const hasOlder = rows.length > AUDIT_PAGE_SIZE;
  const shown = rows.slice(0, AUDIT_PAGE_SIZE);
  const st = student?.data;
  const rc = receipt?.data;

  return (
    <>
      <PageHeader
        title={say("Audit log", "অডিট লগ")}
        subtitle={say("Who changed what, and when. Nothing here can be deleted or changed. For money, see the ledger on the student's page.", "কে কখন কী বদলেছেন। এখানে কিছু মোছা বা বদলানো যায় না। টাকার লেনদেন দেখতে ছাত্রের পাতার হিসাবের খাতা দেখুন।")}
      />
      {f.student ? (
        <Card className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <span>
            {say("Only the changes to this student: ", "শুধু এই ছাত্রের বদল: ")}
            {st ? (
              <Link href={`/students/${st.id}`} className={btn.link}>
                {st.student_code} ({st.full_name})
              </Link>
            ) : (
              "—"
            )}
          </span>
          <Link href={href({ ...f, student: "" }, 1)} className={btn.link}>
            {say("Show everyone's", "সবার দেখুন")}
          </Link>
        </Card>
      ) : null}
      {f.receipt ? (
        <Card className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <span>
            {say("Only the changes to this receipt: ", "শুধু এই রসিদের বদল: ")}
            {rc ? (
              <Link href={`/receipts/${rc.id}`} className={btn.link}>
                {rc.receipt_no}
              </Link>
            ) : (
              "—"
            )}
          </span>
          <Link href={href({ ...f, receipt: "" }, 1)} className={btn.link}>
            {say("Show everyone's", "সবার দেখুন")}
          </Link>
        </Card>
      ) : null}
      <form className="flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-card p-3 text-sm" action="/audit">
        {f.student ? <input type="hidden" name="student" value={f.student} /> : null}
        {f.receipt ? <input type="hidden" name="receipt" value={f.receipt} /> : null}
        <label className="flex flex-col gap-1 text-muted">
          {say("From when", "কবে থেকে")}
          <input type="date" name="from" defaultValue={f.from} className={`${inputClass} h-9`} />
        </label>
        <label className="flex flex-col gap-1 text-muted">
          {say("Until when", "কবে পর্যন্ত")}
          <input type="date" name="to" defaultValue={f.to} className={`${inputClass} h-9`} />
        </label>
        <label className="flex flex-col gap-1 text-muted">
          {say("Who", "কে")}
          <select name="actor" defaultValue={f.actor} className={`${inputClass} h-9`}>
            <option value="">{say("Everyone", "সবাই")}</option>
            <option value="system">{say("System / online", "সিস্টেম / অনলাইন")}</option>
            {(staff.data ?? []).map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted">
          {say("What", "কী")}
          <select name="group" defaultValue={f.group} className={`${inputClass} h-9`}>
            <option value="">{say("All", "সব")}</option>
            {Object.entries(AUDIT_GROUPS).map(([k, g]) => (
              <option key={k} value={k}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted">
          {say("Action", "কাজ")}
          <select name="action" defaultValue={f.action} className={`${inputClass} h-9`}>
            <option value="">{say("All", "সব")}</option>
            {Object.entries(AUDIT_ACTIONS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={`${btn.primary} h-9`}>
          {say("Show", "দেখুন")}
        </button>
      </form>

      {shown.length === 0 ? (
        <EmptyState
          art="search"
          title={say("Nothing fits this filter", "এই ফিল্টারে কিছু পাওয়া যায়নি")}
          action={
            <Link href="/audit" className={btn.secondary}>
              {say("Clear all filters", "সব ফিল্টার মুছুন")}
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groupAuditDays(shown).map((g) => (
            <section key={g.day} className="flex flex-col gap-2">
              <h2 className="sticky top-0 z-10 -mx-1 bg-page/95 px-1 py-1 text-sm font-semibold text-muted backdrop-blur">
                {dayLabel(g.day, today)} <span className="font-normal">{say(`· ${bnNumber(g.rows.length)}`, `· ${bnNumber(g.rows.length)}টি`)}</span>
              </h2>
              <ol className="relative flex flex-col gap-3 before:absolute before:top-2 before:bottom-2 before:left-4.5 before:w-px before:bg-line">
                {g.rows.map((r) => {
                  const line = describe(r, names);
                  const action = isAuditAction(r.action) ? r.action : null;
                  const tone = action ? TONE[action] : "accent";
                  const who = r.actor ? (names.staff.get(r.actor) ?? say("Someone else", "অন্য কেউ")) : null;
                  return (
                    <li key={r.id} className="relative flex gap-3">
                      <span
                        aria-hidden
                        className={`relative z-1 mt-1 grid size-9 shrink-0 place-items-center rounded-full ring-4 ring-page ${ICON_TONE[tone]}`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="size-4.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d={ICONS[auditGroupOf(r.table_name) || "other"]} />
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1 rounded-2xl border border-line bg-card px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {action ? <Badge tone={tone}>{AUDIT_ACTIONS[action]}</Badge> : null}
                            {line.link ? (
                              <Link href={line.link} className={`${btn.link} font-medium`}>
                                {line.title}
                              </Link>
                            ) : (
                              <span className="font-medium">{line.title}</span>
                            )}
                          </div>
                          <span className="flex items-center gap-2 text-xs whitespace-nowrap text-muted">
                            {who ? (
                              <span className="flex items-center gap-1.5 text-ink">
                                <span className="grid size-5 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent">
                                  {who.slice(0, 1)}
                                </span>
                                {who}
                              </span>
                            ) : (
                              <span>{say("System / online", "সিস্টেম / অনলাইন")}</span>
                            )}
                            <span>· {bnTime(r.at)}</span>
                          </span>
                        </div>
                        {line.changes.length > 0 ? (
                          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-page px-3 py-2 text-[13px]">
                            {line.changes.map((c) => (
                              <div key={c.field} className="contents">
                                <dt className="text-muted">{c.label}</dt>
                                <dd className="break-words">
                                  {r.action === "UPDATE" && !c.bulky && c.old === null ? (
                                    <span className="rounded bg-ok-soft px-1 font-medium text-ok">{c.new ?? "—"}</span>
                                  ) : r.action === "UPDATE" && !c.bulky ? (
                                    <>
                                      <span className="text-bad line-through decoration-1">{c.old ?? "—"}</span>{" "}
                                      <span className="text-muted">→</span>{" "}
                                      <span className="rounded bg-ok-soft px-1 font-medium text-ok">{c.new ?? "—"}</span>
                                    </>
                                  ) : (
                                    <span>{(r.action === "DELETE" ? c.old : c.new) ?? "—"}</span>
                                  )}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
      <div className="flex justify-between text-sm text-muted">
        <span>{say("50 at a time · newest first", "৫০টা করে · নতুন আগে")}</span>
        <span className="flex gap-3">
          {f.page > 1 ? (
            <Link href={href(f, f.page - 1)} className={btn.link}>
              {say("← Newer", "← নতুনগুলো")}
            </Link>
          ) : null}
          {hasOlder ? (
            <Link href={href(f, f.page + 1)} className={btn.link}>
              {say("Older →", "পুরোনোগুলো →")}
            </Link>
          ) : null}
        </span>
      </div>
    </>
  );
}
