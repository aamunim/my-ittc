import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormAutoSubmit, SlashToSearch } from "@/components/form-autosubmit";
import { Icon } from "@/components/icons";
import { Badge, EmptyState, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDateTime, bnNumber, taka } from "@/lib/format";
import { METHOD_NAMES, PURPOSE_NAMES, purposeName } from "@/lib/labels";
import {
  RECEIPT_KINDS,
  RECEIPT_STATES,
  hasReceiptFilters,
  isBareNumber,
  looksLikeWholeReceiptNo,
  readReceiptParams,
  receiptListHref,
  receiptNoSearch,
  receiptRange,
  receiptSearchFilter,
} from "@/lib/receipt-list";
import { exactLike } from "@/lib/scan";
import { studentSearchFilter } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Receipts", "রসিদ") };
}

const PAGE_SIZE = 50;

type Row = {
  id: string;
  receipt_no: string;
  external_receipt_no: string | null;
  kind: "payment" | "refund";
  purpose: string;
  amount: number;
  method: keyof typeof METHOD_NAMES;
  received_at: string;
  received_by: string | null;
  cancelled_at: string | null;
  students: { student_code: string; full_name: string } | null;
  import_batch_id: string | null;
  receipt_paper_checks: { receipt_id: string } | null;
};

// Every receipt, newest first: find one by its number (the paper in a parent's hand), a
// student, a day or who took it.
export default async function ReceiptsPage({ searchParams }: PageProps<"/receipts">) {
  await requireStaff();
  const p = readReceiptParams(await searchParams);
  const supabase = await createClient();

  // Students the search text matches, by ID, name or phone.
  let studentIds: string[] = [];
  const studentFilter = studentSearchFilter(p.q);
  if (studentFilter) {
    const { data, error } = await supabase.from("students").select("id").or(studentFilter).limit(200);
    if (error) throw new Error(error.message);
    studentIds = (data ?? []).map((s) => s.id);
  }

  // A whole receipt number names one receipt: open it straight away. A bare number that also
  // matches a student (an ID or a phone) stays a list, so the student's receipts can be found.
  if (p.q && looksLikeWholeReceiptNo(p.q) && !(isBareNumber(p.q) && studentIds.length)) {
    const { data, error } = await supabase.from("receipts").select("id").ilike("receipt_no", exactLike(receiptNoSearch(p.q))).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) redirect(`/receipts/${data.id}`);
  }
  const search = p.q ? receiptSearchFilter(p.q, studentIds) : null;
  const nothingMatches = Boolean(p.q) && !search;

  const { start, end } = receiptRange(p);
  let q = supabase
    .from("receipts")
    .select(
      "id, receipt_no, external_receipt_no, kind, purpose, amount, method, received_at, received_by, cancelled_at, import_batch_id, students(student_code, full_name), receipt_paper_checks!left(receipt_id)",
      { count: "exact" },
    );
  if (search) q = q.or(search);
  if (start) q = q.gte("received_at", start);
  if (end) q = q.lt("received_at", end);
  if (p.kind) q = q.eq("kind", p.kind);
  if (p.purpose) q = q.eq("purpose", p.purpose);
  if (p.method) q = q.eq("method", p.method);
  if (p.staff === "online") q = q.is("received_by", null);
  else if (p.staff) q = q.eq("received_by", p.staff);
  if (p.state === "live") q = q.is("cancelled_at", null);
  if (p.state === "cancelled") q = q.not("cancelled_at", "is", null);
  if (p.state === "unchecked") {
    // Taken at the counter, still standing, and its office copy not yet matched.
    q = q.eq("kind", "payment").is("cancelled_at", null).not("received_by", "is", null).is("import_batch_id", null).is("receipt_paper_checks", null);
  }

  const [list, people] = await Promise.all([
    nothingMatches
      ? Promise.resolve({ data: [] as Row[], count: 0, error: null, status: 200 })
      : q.order("received_at", { ascending: false }).order("receipt_no", { ascending: false }).range((p.page - 1) * PAGE_SIZE, p.page * PAGE_SIZE - 1),
    supabase.from("staff").select("user_id, full_name").order("full_name"),
  ]);
  if (list.status === 416 && p.page > 1) redirect(receiptListHref(p, { page: 1 }));
  if (list.error) throw new Error(list.error.message);
  if (people.error) throw new Error(people.error.message);

  const rows = (list.data ?? []) as unknown as Row[];
  const total = list.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const names = new Map((people.data ?? []).map((s) => [s.user_id, s.full_name]));
  const shown = rows.filter((r) => !r.cancelled_at).reduce((s, r) => s + (r.kind === "refund" ? -1 : 1) * Number(r.amount), 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={say("Receipts", "রসিদ")}
        subtitle={say("Search by receipt number, student ID, name or phone. A whole number opens the receipt at once.", "রসিদ নম্বর, স্টুডেন্টের ID, নাম বা ফোন দিয়ে খুঁজুন। পুরো নম্বর লিখলে রসিদটি সরাসরি খুলবে।")}
        actions={
          <>
            <Link href="/receipts/register" className={btn.secondary}>
              {say("Receipt register", "রসিদ রেজিস্টার")}
            </Link>
            <Link href="/scan" className={btn.secondary}>
              <Icon name="scan" className="size-4.5" />
              {say("Scan a QR", "QR স্ক্যান")}
            </Link>
          </>
        }
      />

      <form id="receipt-filters" action="/receipts" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 print:hidden">
        <FormAutoSubmit formId="receipt-filters" />
        <SlashToSearch inputId="receipt-q" />
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-60 flex-1">
            <span className="sr-only">{say("Search", "খুঁজুন")}</span>
            <Icon name="search" className="pointer-events-none absolute top-3 left-3 size-5 text-muted" />
            <input id="receipt-q" name="q" defaultValue={p.q} placeholder={say("For example 50001, ITTC-2026-000123, a name or phone", "যেমন 50001, ITTC-2026-000123, নাম বা ফোন")} className={`${inputClass} pl-10`} />
          </label>
          <button type="submit" className={btn.primary}>
            {say("Search", "খুঁজুন")}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("From the date", "যে তারিখ থেকে")}
            <input type="date" name="from" defaultValue={p.from} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("To the date", "যে তারিখ পর্যন্ত")}
            <input type="date" name="to" defaultValue={p.to} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("Type", "ধরন")}
            <select name="kind" defaultValue={p.kind} className={inputClass}>
              <option value="">{say("All", "সব")}</option>
              {Object.entries(RECEIPT_KINDS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("For what", "কিসের টাকা")}
            <select name="purpose" defaultValue={p.purpose} className={inputClass}>
              <option value="">{say("All", "সব")}</option>
              {Object.entries(PURPOSE_NAMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("Method", "পদ্ধতি")}
            <select name="method" defaultValue={p.method} className={inputClass}>
              <option value="">{say("All", "সব")}</option>
              {Object.entries(METHOD_NAMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("Who took it", "কে নিয়েছেন")}
            <select name="staff" defaultValue={p.staff} className={inputClass}>
              <option value="">{say("Everyone", "সবাই")}</option>
              <option value="online">{say("Online (by itself)", "অনলাইন (নিজে থেকে)")}</option>
              {(people.data ?? []).map((s) => (
                <option key={s.user_id} value={s.user_id}>
                  {s.full_name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("Status", "অবস্থা")}
            <select name="state" defaultValue={p.state} className={inputClass}>
              <option value="">{say("All", "সব")}</option>
              {Object.entries(RECEIPT_STATES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        {hasReceiptFilters(p) ? (
          <div className="text-sm">
            <Link href="/receipts" className={btn.link}>
              {say("Clear all filters", "সব ফিল্টার মুছুন")}
            </Link>
          </div>
        ) : null}
      </form>

      {rows.length === 0 ? (
        <EmptyState art="search" title={hasReceiptFilters(p) ? say("No receipt fits this search", "এই খোঁজে কোনো রসিদ নেই") : say("No receipts yet", "এখনো কোনো রসিদ নেই")}>
          {p.q ? say("Check the number again, or search without the dates.", "নম্বরটা আবার দেখুন, অথবা তারিখের ফিল্টার সরিয়ে খুঁজুন।") : say("Receipts show here when money is taken at the counter.", "কাউন্টারে টাকা নিলে রসিদ এখানে দেখা যাবে।")}
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted">
            <span>
              {say(`${bnNumber(total)} ${plural(bnNumber(total), "receipt", "receipts")} in all${pages > 1 ? ` · page ${bnNumber(p.page)} / ${bnNumber(pages)}` : ""}`, `মোট ${bnNumber(total)}টি রসিদ${pages > 1 ? ` · পাতা ${bnNumber(p.page)} / ${bnNumber(pages)}` : ""}`)}
            </span>
            <span>
              {say("Net on this page (without cancelled): ", "এই পাতায় নিট (বাতিল বাদে): ")}<b className="text-ink">{taka(shown)}</b>
            </span>
          </div>
          <Table>
            <thead>
              <tr>
                <th>{say("Receipt no.", "রসিদ নং")}</th>
                <th>{say("Date and time", "তারিখ ও সময়")}</th>
                <th>{say("Student", "স্টুডেন্ট")}</th>
                <th>{say("Method", "পদ্ধতি")}</th>
                <th className="text-right!">{say("Amount", "টাকা")}</th>
                <th>{say("Who took it", "কে নিয়েছেন")}</th>
                <th>{say("Status", "অবস্থা")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.cancelled_at ? "text-muted" : ""}>
                  <td>
                    <Link href={`/receipts/${r.id}`} className={`${btn.link} font-mono font-semibold`}>
                      {r.receipt_no}
                    </Link>
                    {r.external_receipt_no ? <div className="text-xs text-muted">{say(`Old no. ${r.external_receipt_no}`, `পুরনো নং ${r.external_receipt_no}`)}</div> : null}
                  </td>
                  <td className="whitespace-nowrap">{bnDateTime(r.received_at)}</td>
                  <td>
                    {r.students ? (
                      <>
                        <div className="font-medium text-ink">{r.students.full_name}</div>
                        <div className="text-xs text-muted">{r.students.student_code}</div>
                      </>
                    ) : null}
                  </td>
                  <td>{METHOD_NAMES[r.method]}</td>
                  <td className={`text-right font-semibold whitespace-nowrap ${r.cancelled_at ? "line-through" : r.kind === "refund" ? "text-bad" : ""}`}>
                    {r.kind === "refund" ? "−" : ""}
                    {taka(r.amount)}
                  </td>
                  <td>{r.received_by ? (names.get(r.received_by) ?? say("Unknown", "অজানা")) : say("Online", "অনলাইন")}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {r.purpose === "fee" ? null : <Badge tone="accent">{purposeName(r.purpose)}</Badge>}
                      {r.kind === "refund" ? <Badge tone="warn">{say("Refund", "ফেরত")}</Badge> : null}
                      {r.cancelled_at ? (
                        <Badge tone="bad">{say("Cancelled", "বাতিল")}</Badge>
                      ) : r.kind === "payment" && r.received_by && !r.import_batch_id && !r.receipt_paper_checks ? (
                        <Badge>{say("Office copy to match", "অফিস কপি বাকি")}</Badge>
                      ) : (
                        <Badge tone="ok">{say("Valid", "চালু")}</Badge>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          {pages > 1 ? (
            <nav aria-label={say("Page", "পাতা")} className="flex items-center justify-center gap-2 print:hidden">
              {p.page > 1 ? (
                <Link href={receiptListHref(p, { page: p.page - 1 })} className={btn.secondary}>
                  {say("Previous page", "আগের পাতা")}
                </Link>
              ) : null}
              <span className="px-2 text-sm text-muted">
                {bnNumber(p.page)} / {bnNumber(pages)}
              </span>
              {p.page < pages ? (
                <Link href={receiptListHref(p, { page: p.page + 1 })} className={btn.secondary}>
                  {say("Next page", "পরের পাতা")}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
