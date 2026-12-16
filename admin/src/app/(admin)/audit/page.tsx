import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, Table, btn, inputClass } from "@/components/ui";
import {
  AUDIT_ACTIONS,
  AUDIT_GROUPS,
  AUDIT_PAGE_SIZE,
  type AuditFilters,
  type AuditRow,
  type Names,
  describe,
  isAuditAction,
  nextDay,
  readAuditFilters,
} from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { bnDateTime, todayDhaka } from "@/lib/format";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "অডিট লগ" };

const TONE = { INSERT: "ok", UPDATE: "accent", DELETE: "bad", SECURITY: "warn" } as const;

function href(f: AuditFilters, page: number): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, page: page > 1 ? String(page) : "" })) if (v) q.set(k, String(v));
  const s = q.toString();
  return s ? `/audit?${s}` : "/audit";
}

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  await requireRole(CAN.viewAudit);
  const f = readAuditFilters(await searchParams, todayDhaka());
  const supabase = await createClient();

  let q = supabase.from("audit_entries").select("id, at, actor, action, table_name, row_id, old_data, new_data, logo_changed, signature_changed");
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
  const from = (f.page - 1) * AUDIT_PAGE_SIZE;
  const [log, staff, courses, batches, student] = await Promise.all([
    q.order("at", { ascending: false }).order("id", { ascending: false }).range(from, from + AUDIT_PAGE_SIZE),
    supabase.from("staff").select("user_id, full_name").order("full_name"),
    supabase.from("courses").select("id, name"),
    supabase.from("batches").select("id, name"),
    f.student ? supabase.from("students").select("id, student_code, full_name").eq("id", f.student).maybeSingle() : null,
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

  return (
    <>
      <PageHeader
        title="অডিট লগ"
        subtitle="কে কখন কী বদলেছেন। এখানে কিছু মোছা বা বদলানো যায় না। টাকার লেনদেন দেখতে ছাত্রের পাতার হিসাবের খাতা দেখুন।"
      />
      {f.student ? (
        <Card className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <span>
            শুধু এই ছাত্রের বদল:{" "}
            {st ? (
              <Link href={`/students/${st.id}`} className={btn.link}>
                {st.student_code} ({st.full_name})
              </Link>
            ) : (
              "—"
            )}
          </span>
          <Link href={href({ ...f, student: "" }, 1)} className={btn.link}>
            সবার দেখুন
          </Link>
        </Card>
      ) : null}
      <form className="flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-card p-3 text-sm" action="/audit">
        {f.student ? <input type="hidden" name="student" value={f.student} /> : null}
        <label className="flex flex-col gap-1 text-muted">
          কবে থেকে
          <input type="date" name="from" defaultValue={f.from} className={`${inputClass} h-9`} />
        </label>
        <label className="flex flex-col gap-1 text-muted">
          কবে পর্যন্ত
          <input type="date" name="to" defaultValue={f.to} className={`${inputClass} h-9`} />
        </label>
        <label className="flex flex-col gap-1 text-muted">
          কে
          <select name="actor" defaultValue={f.actor} className={`${inputClass} h-9`}>
            <option value="">সবাই</option>
            <option value="system">সিস্টেম / অনলাইন</option>
            {(staff.data ?? []).map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted">
          কী
          <select name="group" defaultValue={f.group} className={`${inputClass} h-9`}>
            <option value="">সব</option>
            {Object.entries(AUDIT_GROUPS).map(([k, g]) => (
              <option key={k} value={k}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted">
          কাজ
          <select name="action" defaultValue={f.action} className={`${inputClass} h-9`}>
            <option value="">সব</option>
            {Object.entries(AUDIT_ACTIONS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={`${btn.primary} h-9`}>
          দেখুন
        </button>
      </form>

      {shown.length === 0 ? (
        <Card className="p-4 text-muted">এই ফিল্টারে কিছু পাওয়া যায়নি।</Card>
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">সময়</th>
              <th scope="col">কে</th>
              <th scope="col">কী হয়েছে</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const line = describe(r, names);
              const action = isAuditAction(r.action) ? r.action : null;
              return (
                <tr key={r.id}>
                  <td className="align-top whitespace-nowrap">{bnDateTime(r.at)}</td>
                  <td className="align-top">{r.actor ? (names.staff.get(r.actor) ?? "অন্য কেউ") : <span className="text-muted">সিস্টেম / অনলাইন</span>}</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      {action ? <Badge tone={TONE[action]}>{AUDIT_ACTIONS[action]}</Badge> : null}
                      {line.link ? (
                        <Link href={line.link} className={btn.link}>
                          {line.title}
                        </Link>
                      ) : (
                        <span>{line.title}</span>
                      )}
                    </div>
                    {line.changes.length > 0 ? (
                      <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 rounded-lg bg-page px-2.5 py-1.5 text-[13px]">
                        {line.changes.map((c) => (
                          <div key={c.field} className="contents">
                            <dt className="text-muted">{c.label}</dt>
                            <dd className="break-words">
                              {r.action === "UPDATE" && !c.bulky ? (
                                <>
                                  <span className="text-bad line-through">{c.old ?? "—"}</span> → <span className="text-ok">{c.new ?? "—"}</span>
                                </>
                              ) : (
                                <span>{(r.action === "DELETE" ? c.old : c.new) ?? "—"}</span>
                              )}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <div className="flex justify-between text-sm text-muted">
        <span>৫০টা করে · নতুন আগে</span>
        <span className="flex gap-3">
          {f.page > 1 ? (
            <Link href={href(f, f.page - 1)} className={btn.link}>
              ← নতুনগুলো
            </Link>
          ) : null}
          {hasOlder ? (
            <Link href={href(f, f.page + 1)} className={btn.link}>
              পুরোনোগুলো →
            </Link>
          ) : null}
        </span>
      </div>
    </>
  );
}
