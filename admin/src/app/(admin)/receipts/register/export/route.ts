import type { NextRequest } from "next/server";
import { requireStaff } from "@/lib/auth";
import { METHOD_NAMES, purposeName } from "@/lib/labels";
import { formatReceiptNo } from "@/lib/receipt-series";
import { csvField } from "@/lib/student-list";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const CHUNK = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One series and year of the register as CSV (Excel keeps the Bangla through the byte-order
// mark): every number in order, cancelled and missing ones included.
export async function GET(request: NextRequest) {
  await requireStaff();
  const series = request.nextUrl.searchParams.get("series") ?? "";
  const year = Number.parseInt(request.nextUrl.searchParams.get("year") ?? "", 10);
  if (!UUID.test(series) || !Number.isInteger(year)) return new Response("bad request", { status: 400 });
  const supabase = await createClient();
  const [s, gaps, people] = await Promise.all([
    supabase.from("receipt_series").select("prefix, yearly_reset").eq("id", series).maybeSingle(),
    supabase.rpc("receipt_gaps", { p_series_id: series, p_year: year }),
    supabase.from("staff").select("user_id, full_name"),
  ]);
  for (const x of [s, gaps, people]) if (x.error) throw new Error(x.error.message);
  if (!s.data) return new Response("not found", { status: 404 });

  // The API answers at most 1,000 rows at a time: read the whole register page by page.
  const rows = [];
  for (let from = 0; ; from += CHUNK) {
    const { data, error } = await supabase
      .from("receipts")
      .select("id, receipt_no, serial_no, kind, purpose, amount, method, received_at, received_by, cancelled_at, cancel_reason, replaces_id, students(student_code, full_name)")
      .eq("series_id", series)
      .eq("serial_year", year)
      .order("serial_no")
      .range(from, from + CHUNK - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < CHUNK) break;
  }
  const names = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));
  const byId = new Map(rows.map((r) => [r.id, r.receipt_no]));
  const fixedBy = new Map(rows.filter((r) => r.replaces_id).map((r) => [r.replaces_id!, r.receipt_no]));
  const dhaka = (at: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", dateStyle: "short", timeStyle: "short", hour12: false }).format(new Date(at));
  const fmt = (n: number) => formatReceiptNo(s.data!.prefix, s.data!.yearly_reset, year, n);

  type Line = { at: number; cells: (string | number | null)[] };
  const lines: Line[] = rows.map((r) => ({
    at: r.serial_no!,
    cells: [
      r.receipt_no,
      dhaka(r.received_at),
      r.students?.student_code ?? "",
      r.students?.full_name ?? "",
      r.kind === "refund" ? say("Refund", "ফেরত") : say("Paid", "জমা"),
      purposeName(r.purpose),
      METHOD_NAMES[r.method],
      Number(r.amount),
      r.received_by ? (names.get(r.received_by) ?? "") : say("Online", "অনলাইন"),
      r.cancelled_at ? say("Cancelled", "বাতিল") : say("Valid", "বৈধ"),
      r.cancel_reason ?? "",
      fixedBy.get(r.id) ? say(`Corrected: ${fixedBy.get(r.id)}`, `সংশোধিত: ${fixedBy.get(r.id)}`) : r.replaces_id ? say(`In place of ${byId.get(r.replaces_id) ?? "The earlier receipt"}`, `${byId.get(r.replaces_id) ?? "আগের রসিদ"}-এর বদলে`) : "",
    ],
  }));
  for (const g of gaps.data ?? [])
    lines.push({ at: g.from_no, cells: [g.from_no === g.to_no ? fmt(g.from_no) : `${fmt(g.from_no)} – ${fmt(g.to_no)}`, "", "", "", "", "", "", null, "", say("No number", "নম্বর নেই"), "", ""] });
  lines.sort((a, b) => a.at - b.at);

  const head = [say("Receipt no.", "রসিদ নং"), say("Date and time", "তারিখ ও সময়"), "Student ID", say("Name", "নাম"), say("Type", "ধরন"), say("For what", "কিসের টাকা"), say("Method", "পদ্ধতি"), say("Amount", "টাকা"), say("Taken by", "নিয়েছেন"), say("Status", "অবস্থা"), say("Reason for cancelling", "বাতিলের কারণ"), say("Correction", "সংশোধন")];
  const body = [head, ...lines.map((l) => l.cells)].map((c) => c.map(csvField).join(","));
  return new Response(`\uFEFF${body.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="receipt-register-${year}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
