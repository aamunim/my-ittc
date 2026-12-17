import Link from "next/link";
import { EmptyState, Table, btn, inputClass } from "@/components/ui";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { shortTaka } from "@/lib/dashboard";
import { HEAT, heatStep } from "@/lib/report-view";
import { daysBetween } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { AGING_LABEL, loadInsights } from "./insights";
import { Kpi, Panel } from "./report-parts";
import { CsvButton, PrintReportButton } from "./report-tools";

type Dues = {
  totals: {
    due: number;
    students: number;
    overdue: number;
    overdue_students: number;
    overdue30: number;
    overdue30_students: number;
    due_soon: number;
    due_soon_students: number;
  };
  rows: {
    id: string;
    student_code: string;
    full_name: string;
    phone: string | null;
    guardian_phone: string | null;
    course: string | null;
    batch: string | null;
    balance: number;
    overdue: number;
    oldest_due_on: string | null;
    last_paid_at: string | null;
  }[];
};

const dhakaDay = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(ts));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Text on the darker heat steps is white.
const heatInk = (step: number) => (step >= 3 ? "text-white" : "text-[#3d1d00]");

export async function DuesReport({ sp, today, canSms }: { sp: Record<string, string | string[] | undefined>; today: string; canSms: boolean }) {
  // One select for both: "c:<course id>" or "b:<batch id>".
  const g = typeof sp.g === "string" ? sp.g : "";
  const courseId = g.startsWith("c:") && UUID.test(g.slice(2)) ? g.slice(2) : undefined;
  const batchId = g.startsWith("b:") && UUID.test(g.slice(2)) ? g.slice(2) : undefined;
  const overdueOnly = sp.overdue === "1";

  const supabase = await createClient();
  const filtered = !!(courseId || batchId);
  const [report, courses, batches, batchDues, ins] = await Promise.all([
    supabase.rpc("report_dues", {
      ...(courseId ? { p_course_id: courseId } : {}),
      ...(batchId ? { p_batch_id: batchId } : {}),
      p_overdue_only: overdueOnly,
    }),
    supabase.from("courses").select("id, name").order("name"),
    supabase.from("batches").select("id, name, course_id").order("name"),
    supabase.rpc("staff_batch_dues"),
    loadInsights(today, today),
  ]);
  if (batchDues.error) throw new Error(batchDues.error.message);
  if (report.error) throw new Error(report.error.message);
  if (courses.error) throw new Error(courses.error.message);
  if (batches.error) throw new Error(batches.error.message);
  const d = report.data as unknown as Dues;
  const t = d.totals;
  const n = (x: number) => Number(x);

  // Overdue money by course, each batch a cell shaded by how much is overdue there.
  const heat = new Map<string, { name: string; cells: { id: string | null; name: string; overdue: number; students: number }[] }>();
  for (const b of batchDues.data ?? []) {
    const key = b.course_id ?? "none";
    const row = heat.get(key) ?? { name: b.course_name ?? "কোর্স ছাড়া", cells: [] };
    row.cells.push({ id: b.batch_id, name: b.batch_name ?? "ব্যাচ ছাড়া", overdue: Number(b.overdue_amount), students: Number(b.students_due) });
    heat.set(key, row);
  }
  const heatMax = Math.max(0, ...[...heat.values()].flatMap((r) => r.cells.map((c) => c.overdue)));
  const worst = d.rows.filter((r) => n(r.overdue) > 0).slice(0, 5);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <form action="/reports" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="tab" value="dues" />
          <select name="g" defaultValue={g} aria-label="কোর্স বা ব্যাচ" className={`${inputClass} h-9 w-auto!`}>
            <option value="">সব কোর্স ও ব্যাচ</option>
            {(courses.data ?? []).map((c) => (
              <optgroup key={c.id} label={c.name}>
                <option value={`c:${c.id}`}>{c.name}: সব ব্যাচ</option>
                {(batches.data ?? [])
                  .filter((b) => b.course_id === c.id)
                  .map((b) => (
                    <option key={b.id} value={`b:${b.id}`}>
                      {c.name} › {b.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="overdue" value="1" defaultChecked={overdueOnly} className="size-4" />
            শুধু মেয়াদ পার
          </label>
          <button type="submit" className={`${btn.secondary} h-9! px-3! text-sm!`}>
            দেখুন
          </button>
        </form>
        <span className="flex-1" />
        {canSms ? (
          <Link
            href={`/sms?${new URLSearchParams({ ...(g ? { g } : {}), ...(overdueOnly ? { overdue: "1" } : {}) }).toString()}`}
            className={`${btn.secondary} h-9! px-3! text-sm!`}
          >
            SMS পাঠান
          </Link>
        ) : null}
        <CsvButton
          fileName={`bokeya-${today}.csv`}
          rows={[
            ["স্টুডেন্ট ID", "নাম", "মোবাইল", "অভিভাবকের ফোন", "কোর্স", "ব্যাচ", "মোট বাকি", "মেয়াদ পার", "সবচেয়ে পুরনো শেষ তারিখ", "শেষ জমা"],
            ...d.rows.map((r) => [
              r.student_code,
              r.full_name,
              r.phone ?? "",
              r.guardian_phone ?? "",
              r.course ?? "",
              r.batch ?? "",
              n(r.balance),
              n(r.overdue),
              r.oldest_due_on ?? "",
              r.last_paid_at ? dhakaDay(r.last_paid_at) : "",
            ]),
          ]}
        />
        <PrintReportButton />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          dark
          label={`মোট বকেয়া · ${bnDate(today)} পর্যন্ত`}
          value={taka(t.due)}
          sub={<span className="text-[12.5px] text-white/75">{bnNumber(t.students)} জনের কাছে</span>}
        />
        <Kpi label="মেয়াদ পার" value={taka(t.overdue)} tone="bad" sub={<span className="text-[12.5px] text-muted">{bnNumber(t.overdue_students)} জন</span>} />
        <Kpi
          label="৩০ দিনের বেশি পার"
          value={taka(t.overdue30)}
          tone="bad"
          sub={<span className="text-[12.5px] text-muted">{bnNumber(t.overdue30_students)} জন</span>}
        />
        <Kpi label="আগামী ৭ দিনে শেষ তারিখ" value={taka(t.due_soon)} sub={<span className="text-[12.5px] text-muted">{bnNumber(t.due_soon_students)} জন</span>} />
      </div>

      {!filtered ? (
        <>
          <p className="-mb-1 text-[12.5px] text-muted">মেয়াদ পেরোনো টাকা, প্রত্যেকের সবচেয়ে পুরোনো কিস্তি কত দিন আগে পেরিয়েছে সেই অনুযায়ী</p>
          <section aria-label="মেয়াদ পেরোনোর বয়স" className="grid gap-3 sm:grid-cols-3">
            {ins.aging.map((a, i) => (
              <div key={a.bucket} className={`rounded-[20px] p-4 ${["bg-[#fdecd9]", "bg-[#f9cf9f]", "bg-[#e3843a] text-white"][i]}`}>
                <div className={`text-[13px] ${i === 2 ? "text-white/85" : "text-[#6b3a10]"}`}>{AGING_LABEL[a.bucket]}</div>
                <div className={`text-[22px] font-bold ${i === 2 ? "" : "text-[#3d1d00]"}`}>{taka(a.amount)}</div>
                <div className={`text-[12.5px] ${i === 2 ? "text-white/85" : "text-[#6b3a10]"}`}>{bnNumber(a.students)} জন</div>
              </div>
            ))}
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title="কোথায় বকেয়া বেশি" aside={<span className="text-[12.5px] text-muted">মেয়াদ পেরোনো বকেয়া, ব্যাচ অনুযায়ী</span>}>
              {heat.size > 0 ? (
                <>
                  <ul className="grid gap-2.5">
                    {[...heat.entries()].map(([key, row]) => (
                      <li key={key} className="grid gap-1.5 sm:grid-cols-[10rem_1fr] sm:items-center">
                        <span className="text-[13.5px] font-semibold">{row.name}</span>
                        <span className="flex flex-wrap gap-1.5">
                          {row.cells.map((c) => {
                            const step = heatStep(c.overdue, heatMax);
                            return (
                              <Link
                                key={c.id ?? "none"}
                                href={c.id ? `/reports?tab=dues&g=b:${c.id}` : "/reports?tab=dues"}
                                title={`${row.name} › ${c.name}: মেয়াদ পার ${taka(c.overdue)}, ${bnNumber(c.students)} জনের বাকি`}
                                className={`min-w-22 rounded-lg px-2.5 py-1.5 text-center text-[12.5px] hover:ring-2 hover:ring-ink/20 ${step < 0 ? "bg-page text-muted" : heatInk(step)}`}
                                style={step < 0 ? undefined : { background: HEAT[step] }}
                              >
                                <span className="block truncate">{c.name}</span>
                                <b>{c.overdue > 0 ? shortTaka(c.overdue) : "—"}</b>
                              </Link>
                            );
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center gap-1.5 text-[12px] text-muted" aria-hidden>
                    কম
                    {HEAT.map((h) => (
                      <i key={h} className="inline-block h-2.5 w-6 rounded-sm" style={{ background: h }} />
                    ))}
                    বেশি · ঘরে চাপলে সেই ব্যাচের তালিকা
                  </div>
                </>
              ) : (
                <p className="text-muted">কারও কোনো বাকি নেই।</p>
              )}
            </Panel>
            <Panel title="সবচেয়ে বেশি দিন পেরিয়েছে">
              {worst.length > 0 ? (
                <ul>
                  {worst.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 border-b border-dashed border-line py-2.5 last:border-0">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-bad-soft font-bold text-bad">{[...r.full_name][0]}</span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/students/${r.id}`} className="block truncate font-semibold hover:underline">
                          {r.full_name}
                        </Link>
                        <div className="truncate text-[12.5px] text-muted">
                          {[r.course, r.batch].filter(Boolean).join(" · ") || "—"}
                          {r.oldest_due_on ? ` · ${bnNumber(daysBetween(r.oldest_due_on, today))} দিন` : ""}
                        </div>
                      </div>
                      <b className="whitespace-nowrap text-bad">{taka(r.overdue)}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">কারও মেয়াদ পার হয়নি।</p>
              )}
            </Panel>
          </div>
        </>
      ) : null}

      <h2 className="text-[16.5px] font-bold">{filtered ? "এই কোর্স বা ব্যাচের তালিকা" : "পুরো তালিকা"}</h2>

      {d.rows.length === 0 ? (
        <EmptyState art="done" title={overdueOnly ? "কারও মেয়াদ পার হওয়া বাকি নেই" : "কারও কোনো বাকি নেই"} />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <th scope="col">স্টুডেন্ট</th>
                <th scope="col">মোবাইল</th>
                <th scope="col">কোর্স › ব্যাচ</th>
                <th scope="col" className="text-right!">মোট বাকি</th>
                <th scope="col" className="text-right!">মেয়াদ পার</th>
                <th scope="col">সবচেয়ে পুরনো</th>
                <th scope="col">শেষ জমা</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link href={`/students/${r.id}`} className={btn.link}>
                      {r.full_name}
                    </Link>{" "}
                    <span className="font-mono text-[12px] text-muted">{r.student_code}</span>
                  </td>
                  <td className="whitespace-nowrap">{r.phone ?? r.guardian_phone ?? "—"}</td>
                  <td>
                    {r.course ?? "—"}
                    {r.batch ? ` › ${r.batch}` : ""}
                  </td>
                  <td className="text-right whitespace-nowrap">{taka(r.balance)}</td>
                  <td className={`text-right whitespace-nowrap ${n(r.overdue) > 0 ? "font-semibold text-bad" : ""}`}>
                    {n(r.overdue) > 0 ? taka(r.overdue) : "—"}
                  </td>
                  <td className={`whitespace-nowrap ${r.oldest_due_on ? "text-bad" : ""}`}>
                    {r.oldest_due_on ? `${bnDate(r.oldest_due_on)} (${bnNumber(daysBetween(r.oldest_due_on, today))} দিন)` : "—"}
                  </td>
                  <td className="whitespace-nowrap">{r.last_paid_at ? bnDate(r.last_paid_at) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="text-[13px] text-muted">
            সবচেয়ে বেশি দিন পার হওয়া আগে। মোবাইল না থাকলে অভিভাবকের ফোন দেখায়। আর্কাইভ করা স্টুডেন্ট বাদ (ড্যাশবোর্ডের মতোই)।
          </p>
        </>
      )}
    </section>
  );
}
