import type { Metadata } from "next";
import Link from "next/link";
import { FormAutoSubmit } from "@/components/form-autosubmit";
import { PrintButton } from "@/app/(admin)/receipts/[id]/print-button";
import { Badge, EmptyState, PageHeader, Table, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDateTime, bnNumber, taka } from "@/lib/format";
import { METHOD_NAMES, purposeName } from "@/lib/labels";
import {
  type SeriesRow,
  type SeriesYear,
  formatReceiptNo,
  groupSeries,
  registerRange,
  seriesLabel,
  withGaps,
} from "@/lib/receipt-series";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Receipt register", "রসিদ রেজিস্টার") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = {
  id: string;
  receipt_no: string;
  serial_no: number;
  kind: "payment" | "refund";
  purpose: string;
  amount: number;
  method: keyof typeof METHOD_NAMES;
  received_at: string;
  received_by: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  replaces_id: string | null;
  students: { student_code: string; full_name: string } | null;
};

// Every receipt number of a series in order, cancelled ones in their place, and any number that
// was given without a receipt (there should be none). The accountant's receipt book.
export default async function RegisterPage({ searchParams }: PageProps<"/receipts/register">) {
  await requireStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [seriesRows, overview, people] = await Promise.all([
    supabase.from("receipt_series").select("id, prefix, yearly_reset, start_no, start_year, note, started_at, started_by, closed_at, closed_by"),
    supabase.rpc("receipt_series_overview"),
    supabase.from("staff").select("user_id, full_name"),
  ]);
  for (const x of [seriesRows, overview, people]) if (x.error) throw new Error(x.error.message);
  const all = groupSeries((seriesRows.data ?? []) as SeriesRow[], (overview.data ?? []) as SeriesYear[]);
  const books = all.flatMap((s) => s.years.map((y) => ({ s, y })));
  const names = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));

  // The picker sends "series:year"; links send series and year.
  const [bookSeries, bookYear] = typeof sp.book === "string" ? sp.book.split(":") : [];
  const rawSeries = bookSeries ?? (typeof sp.series === "string" ? sp.series : "");
  const wantSeries = UUID.test(rawSeries) ? rawSeries : null;
  const wantYear = Number.parseInt(bookYear ?? (typeof sp.year === "string" ? sp.year : ""), 10);
  const book =
    books.find((b) => b.s.id === wantSeries && b.y.year === wantYear) ??
    books.find((b) => b.s.id === wantSeries) ??
    books[0] ??
    null;

  if (!book) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={say("Receipt register", "রসিদ রেজিস্টার")} subtitle={say("All receipts in the order of their numbers.", "নম্বরের ক্রমে সব রসিদ।")} />
        <EmptyState art="search" title={say("No receipts yet", "এখনো কোনো রসিদ নেই")}>{say("Receipts show here in number order when money is taken at the counter.", "কাউন্টারে টাকা নিলে রসিদ এখানে নম্বরের ক্রমে দেখা যাবে।")}</EmptyState>
      </div>
    );
  }

  const { s, y } = book;
  const page = Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1;
  const range = registerRange(y.first_no, y.last_no, page);
  const [list, gaps] = await Promise.all([
    supabase
      .from("receipts")
      .select("id, receipt_no, serial_no, kind, purpose, amount, method, received_at, received_by, cancelled_at, cancel_reason, replaces_id, students(student_code, full_name)")
      .eq("series_id", s.id)
      .eq("serial_year", y.year)
      .gte("serial_no", range.from)
      .lte("serial_no", range.to)
      .order("serial_no"),
    supabase.rpc("receipt_gaps", { p_series_id: s.id, p_year: y.year }),
  ]);
  if (list.error) throw new Error(list.error.message);
  if (gaps.error) throw new Error(gaps.error.message);
  const rows = (list.data ?? []) as unknown as Row[];

  // Which receipts on this page were corrected, and by which receipt.
  const ids = rows.map((r) => r.id);
  const fixes = ids.length
    ? await supabase.from("receipts").select("id, receipt_no, replaces_id").in("replaces_id", ids)
    : { data: [], error: null };
  if (fixes.error) throw new Error(fixes.error.message);
  const fixedBy = new Map((fixes.data ?? []).map((f) => [f.replaces_id!, f]));
  const replacedNo = new Map<string, string>();
  const replacedIds = rows.map((r) => r.replaces_id).filter((x): x is string => Boolean(x));
  if (replacedIds.length) {
    const { data, error } = await supabase.from("receipts").select("id, receipt_no").in("id", replacedIds);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) replacedNo.set(r.id, r.receipt_no);
  }

  const items = withGaps(rows, gaps.data ?? [], range);
  const fmt = (n: number) => formatReceiptNo(s.prefix, s.yearly_reset, y.year, n);
  const href = (over: { series?: string; year?: number; page?: number }) =>
    `/receipts/register?series=${over.series ?? s.id}&year=${over.year ?? y.year}${over.page && over.page > 1 ? `&page=${over.page}` : ""}`;
  const live = Number(y.issued) - Number(y.cancelled);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={say("Receipt register", "রসিদ রেজিস্টার")}
        subtitle={say("All receipts in the order of their numbers. A cancelled one stays in its place, crossed out; a missing number shows in red.", "নম্বরের ক্রমে সব রসিদ। বাতিল রসিদ নিজের জায়গায় কাটা দাগসহ থাকে; কোনো নম্বর বাদ পড়লে লাল দাগে দেখাবে।")}
        actions={
          <div className="flex gap-2 print:hidden">
            <a href={`/receipts/register/export?series=${s.id}&year=${y.year}`} className={btn.secondary}>
              Excel
            </a>
            <PrintButton />
          </div>
        }
      />

      <form id="register-book" action="/receipts/register" className="flex flex-wrap items-end gap-2 print:hidden">
        <FormAutoSubmit formId="register-book" />
        <label className="flex max-w-full min-w-0 flex-col gap-1 text-[13px] text-muted">
          {say("Series and year", "সিরিজ ও সাল")}
          <select
            name="book"
            defaultValue={`${s.id}:${y.year}`}
            className="h-10 max-w-full rounded-lg border border-line bg-card px-2 text-[15px] text-ink"
          >
            {books.map((b) => (
              <option key={`${b.s.id}:${b.y.year}`} value={`${b.s.id}:${b.y.year}`}>
                {seriesLabel(b.s.prefix, b.s.yearly_reset)}
                {b.s.yearly_reset ? ` · ${b.y.year}` : ""} · {b.y.first_text} – {b.y.last_text}
                {b.s.closed_at ? say(" (closed)", " (বন্ধ)") : ""}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={btn.secondary}>
          {say("Show", "দেখুন")}
        </button>
      </form>

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label={say("Numbers used", "দেওয়া নম্বর")} value={say(`${bnNumber(y.issued)}`, `${bnNumber(y.issued)}টি`)} sub={`${y.first_text} – ${y.last_text}`} />
        <Stat label={say("Valid receipts", "বৈধ রসিদ")} value={say(`${bnNumber(live)}`, `${bnNumber(live)}টি`)} sub={say(`Net ${taka(y.live_amount)}`, `নিট ${taka(y.live_amount)}`)} />
        <Stat label={say("Cancelled", "বাতিল")} value={say(`${bnNumber(y.cancelled)}`, `${bnNumber(y.cancelled)}টি`)} sub={taka(y.cancelled_amount)} tone={Number(y.cancelled) ? "warn" : undefined} />
        <Stat
          label={say("Check for gaps", "ফাঁক যাচাই")}
          value={Number(y.missing) ? say(`${bnNumber(y.missing)} ${plural(bnNumber(y.missing), "number is", "numbers are")} missing`, `${bnNumber(y.missing)}টি নম্বর নেই`) : say("✓ No number is missing", "✓ কোনো নম্বর বাদ নেই")}
          sub={Number(y.missing) ? say("See the red marks below", "নিচে লাল দাগে দেখুন") : say("Every number has a receipt", "সব নম্বরের রসিদ আছে")}
          tone={Number(y.missing) ? "bad" : "ok"}
        />
      </div>
      <p className="hidden text-sm print:block">
        {say(`${seriesLabel(s.prefix, s.yearly_reset)}${s.yearly_reset ? ` · ${y.year}` : ""} · numbers ${fmt(range.from)} – ${fmt(range.to)}`, `${seriesLabel(s.prefix, s.yearly_reset)}${s.yearly_reset ? ` · ${y.year}` : ""} · নম্বর ${fmt(range.from)} – ${fmt(range.to)}`)}
      </p>

      <Table>
        <thead>
          <tr>
            <th>{say("Receipt no.", "রসিদ নং")}</th>
            <th>{say("Date and time", "তারিখ ও সময়")}</th>
            <th>{say("Student", "স্টুডেন্ট")}</th>
            <th>{say("Method", "পদ্ধতি")}</th>
            <th className="text-right!">{say("Amount", "টাকা")}</th>
            <th>{say("Taken by", "নিয়েছেন")}</th>
            <th>{say("Status", "অবস্থা")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) =>
            it.kind === "gap" ? (
              <tr key={`gap-${it.from}`} className="bg-bad-soft text-bad">
                <td colSpan={7} className="font-semibold">
                  {say(`⚠ ${it.from === it.to ? fmt(it.from) : `${fmt(it.from)} – ${fmt(it.to)}`}: there is no receipt with this number. Tell the super admin.`, `⚠ ${it.from === it.to ? fmt(it.from) : `${fmt(it.from)} – ${fmt(it.to)}`}: এই নম্বরের কোনো রসিদ নেই। সুপার অ্যাডমিনকে জানান।`)}
                </td>
              </tr>
            ) : (
              <tr key={it.row.id} className={it.row.cancelled_at ? "text-muted" : ""}>
                <td>
                  <Link href={`/receipts/${it.row.id}`} className={`${btn.link} font-mono font-semibold ${it.row.cancelled_at ? "line-through" : ""}`}>
                    {it.row.receipt_no}
                  </Link>
                </td>
                <td className="whitespace-nowrap">{bnDateTime(it.row.received_at)}</td>
                <td>
                  {it.row.students ? (
                    <>
                      <div className="font-medium text-ink">{it.row.students.full_name}</div>
                      <div className="text-xs text-muted">{it.row.students.student_code}</div>
                    </>
                  ) : null}
                </td>
                <td>{METHOD_NAMES[it.row.method]}</td>
                <td className={`text-right font-semibold whitespace-nowrap ${it.row.cancelled_at ? "line-through" : it.row.kind === "refund" ? "text-bad" : ""}`}>
                  {it.row.kind === "refund" ? "−" : ""}
                  {taka(it.row.amount)}
                </td>
                <td>{it.row.received_by ? (names.get(it.row.received_by) ?? say("Unknown", "অজানা")) : say("Online", "অনলাইন")}</td>
                <td className="text-[13px]">
                  <div className="flex flex-wrap gap-1">
                    {it.row.purpose === "fee" ? null : <Badge tone="accent">{purposeName(it.row.purpose)}</Badge>}
                    {it.row.kind === "refund" ? <Badge tone="warn">{say("Refund", "ফেরত")}</Badge> : null}
                    {it.row.cancelled_at ? <Badge tone="bad">{say("Cancelled", "বাতিল")}</Badge> : <Badge tone="ok">{say("Valid", "বৈধ")}</Badge>}
                  </div>
                  {it.row.cancel_reason ? <div className="mt-0.5">{say(`Reason: ${it.row.cancel_reason}`, `কারণ: ${it.row.cancel_reason}`)}</div> : null}
                  {fixedBy.get(it.row.id) ? (
                    <div className="mt-0.5">
                      {say("Corrected: ", "সংশোধিত: ")}
                      <Link href={`/receipts/${fixedBy.get(it.row.id)!.id}`} className={`${btn.link} font-mono`}>
                        {fixedBy.get(it.row.id)!.receipt_no}
                      </Link>
                    </div>
                  ) : null}
                  {it.row.replaces_id ? (
                    <div className="mt-0.5">
                      {say("In place of ", "")}
                      <Link href={`/receipts/${it.row.replaces_id}`} className={`${btn.link} font-mono`}>
                        {replacedNo.get(it.row.replaces_id) ?? say("The earlier receipt", "আগের রসিদ")}
                      </Link>
                      {say("", "-এর বদলে")}
                    </div>
                  ) : null}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </Table>

      {range.pages > 1 ? (
        <nav aria-label={say("Page", "পাতা")} className="flex items-center justify-center gap-2 print:hidden">
          {range.from > y.first_no ? (
            <Link href={href({ page: page - 1 })} className={btn.secondary}>
              {say("Previous 100", "আগের ১০০")}
            </Link>
          ) : null}
          <span className="px-2 text-sm text-muted">
            {fmt(range.from)} – {fmt(range.to)}
          </span>
          {range.to < y.last_no ? (
            <Link href={href({ page: Math.min(range.pages, page + 1) })} className={btn.secondary}>
              {say("Next 100", "পরের ১০০")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "warn" | "bad" }) {
  const ring = tone === "bad" ? "border-bad/30 bg-bad-soft" : tone === "warn" ? "border-warn-line bg-warn-soft" : tone === "ok" ? "border-ok-line bg-ok-soft" : "border-line bg-card";
  return (
    <div className={`rounded-2xl border p-3 ${ring}`}>
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className="text-[17px] font-bold">{value}</div>
      {sub ? <div className="font-mono text-[12px] text-muted">{sub}</div> : null}
    </div>
  );
}
