import Link from "next/link";
import { Card, Table, btn, inputClass } from "@/components/ui";
import { bnDate, bnNumber, taka, todayDhaka } from "@/lib/format";
import { daysBetween } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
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

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-line bg-card p-3">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`text-xl font-bold ${tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      <div className="text-[12px] text-muted">{sub}</div>
    </div>
  );
}

export async function DuesReport({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const today = todayDhaka();
  // One select for both: "c:<course id>" or "b:<batch id>".
  const g = typeof sp.g === "string" ? sp.g : "";
  const courseId = g.startsWith("c:") && UUID.test(g.slice(2)) ? g.slice(2) : undefined;
  const batchId = g.startsWith("b:") && UUID.test(g.slice(2)) ? g.slice(2) : undefined;
  const overdueOnly = sp.overdue === "1";

  const supabase = await createClient();
  const [report, courses, batches] = await Promise.all([
    supabase.rpc("report_dues", {
      ...(courseId ? { p_course_id: courseId } : {}),
      ...(batchId ? { p_batch_id: batchId } : {}),
      p_overdue_only: overdueOnly,
    }),
    supabase.from("courses").select("id, name").order("name"),
    supabase.from("batches").select("id, name, course_id").order("name"),
  ]);
  if (report.error) throw new Error(report.error.message);
  if (courses.error) throw new Error(courses.error.message);
  if (batches.error) throw new Error(batches.error.message);
  const d = report.data as unknown as Dues;
  const t = d.totals;
  const n = (x: number) => Number(x);

  return (
    <section className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-2 p-3 print:hidden">
        <form action="/reports" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="tab" value="dues" />
          <select name="g" defaultValue={g} aria-label="কোর্স বা ব্যাচ" className={`${inputClass} h-9 w-auto`}>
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
      </Card>

      <h2 className="text-lg font-semibold">বকেয়া: {bnDate(today)} পর্যন্ত</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="মোট বকেয়া" value={taka(t.due)} sub={`${bnNumber(t.students)} জন`} />
        <Tile label="মেয়াদ পার" value={taka(t.overdue)} sub={`${bnNumber(t.overdue_students)} জন`} tone="bad" />
        <Tile label="৩০ দিনের বেশি পার" value={taka(t.overdue30)} sub={`${bnNumber(t.overdue30_students)} জন`} tone="bad" />
        <Tile label="আগামী ৭ দিনে শেষ তারিখ" value={taka(t.due_soon)} sub={`${bnNumber(t.due_soon_students)} জন`} />
      </div>

      {d.rows.length === 0 ? (
        <Card className="p-4 text-muted">{overdueOnly ? "কারও মেয়াদ পার হওয়া বাকি নেই।" : "কারও কোনো বাকি নেই।"}</Card>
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
