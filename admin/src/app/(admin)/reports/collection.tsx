import Link from "next/link";
import { Badge, Card, Notice, Table, btn, inputClass } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import { bnDate, bnDateTime, bnNumber, taka, todayDhaka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { PRESETS, type Preset, matchPreset, presetRange, readRange } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { CsvButton, PrintReportButton } from "./report-tools";

type Method = Database["public"]["Enums"]["payment_method"];
type Collection = {
  totals: { paid: number; paid_count: number; refunded: number; refunded_count: number };
  cancelled_count: number;
  by_method: { method: Method; paid: number; refunded: number }[];
  by_staff: { user_id: string | null; name: string | null; paid: number; refunded: number; cash: number }[];
  by_day: { day: string; count: number; paid: number; refunded: number }[];
  receipts: {
    id: string;
    receipt_no: string;
    kind: "payment" | "refund";
    amount: number;
    method: Method;
    received_at: string;
    student_code: string;
    student_name: string;
    staff_name: string | null;
  }[];
  receipt_total: number;
};

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-line bg-card p-3">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`text-xl font-bold ${tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub ? <div className="text-[12px] text-muted">{sub}</div> : null}
    </div>
  );
}

const staffName = (s: { user_id: string | null; name: string | null }) => s.name ?? (s.user_id ? "অজানা" : "অনলাইন");

export async function CollectionReport({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const today = todayDhaka();
  const range = readRange(sp.from, sp.to, today);
  const preset = matchPreset(range, today);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_collection", { p_from: range.from, p_to: range.to });
  if (error) throw new Error(error.message);
  const c = data as unknown as Collection;
  const net = Number(c.totals.paid) - Number(c.totals.refunded);
  const title = range.from === range.to ? bnDate(range.from) : `${bnDate(range.from)} – ${bnDate(range.to)}`;
  const n = (x: number) => Number(x);

  return (
    <section className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-2 p-3 print:hidden">
        {(Object.keys(PRESETS) as Preset[]).map((p) => {
          const r = presetRange(p, today);
          return (
            <Link
              key={p}
              href={p === "today" ? "/reports" : `/reports?from=${r.from}&to=${r.to}`}
              aria-current={preset === p ? "true" : undefined}
              className="rounded-full border border-line px-3 py-1 text-sm hover:bg-page aria-[current=true]:border-accent aria-[current=true]:font-semibold aria-[current=true]:text-accent"
            >
              {PRESETS[p]}
            </Link>
          );
        })}
        <form action="/reports" className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">অথবা</span>
          <input type="date" name="from" defaultValue={range.from} aria-label="শুরুর তারিখ" className={`${inputClass} h-9 w-auto`} />
          <span>–</span>
          <input type="date" name="to" defaultValue={range.to} aria-label="শেষ তারিখ" className={`${inputClass} h-9 w-auto`} />
          <button type="submit" className={`${btn.secondary} h-9! px-3! text-sm!`}>
            দেখুন
          </button>
        </form>
        <span className="flex-1" />
        <CsvButton
          fileName={`jama-${range.from}-${range.to}.csv`}
          rows={[
            ["সময়", "রসিদ", "ধরন", "স্টুডেন্ট ID", "স্টুডেন্ট", "পদ্ধতি", "কে নিয়েছেন", "টাকা"],
            ...c.receipts.map((r) => [
              bnDateTime(r.received_at),
              r.receipt_no,
              r.kind === "refund" ? "ফেরত" : "জমা",
              r.student_code,
              r.student_name,
              METHOD_NAMES[r.method],
              r.staff_name ?? "অনলাইন",
              r.kind === "refund" ? -n(r.amount) : n(r.amount),
            ]),
          ]}
        />
        <PrintReportButton />
      </Card>

      <h2 className="text-lg font-semibold">জমা: {title}</h2>
      {range.cut ? <Notice tone="warn">একবারে সর্বোচ্চ ৪০০ দিন দেখা যায়; শুরুর তারিখ সেই মতো এগিয়ে আনা হয়েছে।</Notice> : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label={`জমা (${bnNumber(c.totals.paid_count)}টি রসিদ)`} value={taka(c.totals.paid)} />
        <Tile label={`ফেরত (${bnNumber(c.totals.refunded_count)}টি)`} value={n(c.totals.refunded) ? `− ${taka(c.totals.refunded)}` : taka(0)} tone={n(c.totals.refunded) ? "bad" : undefined} />
        <Tile label="নিট" value={taka(net)} />
        <Tile label="বাতিল রসিদ" value={bnNumber(c.cancelled_count)} sub="হিসাবে ধরা হয়নি" />
      </div>

      {c.receipt_total === 0 ? (
        <Card className="p-4 text-muted">এই সময়ে কোনো জমা বা ফেরত নেই।</Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">পদ্ধতি অনুযায়ী</h3>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">পদ্ধতি</th>
                    <th scope="col" className="text-right!">জমা</th>
                    <th scope="col" className="text-right!">ফেরত</th>
                    <th scope="col" className="text-right!">নিট</th>
                  </tr>
                </thead>
                <tbody>
                  {c.by_method.map((m) => (
                    <tr key={m.method}>
                      <td>{METHOD_NAMES[m.method]}</td>
                      <td className="text-right">{taka(m.paid)}</td>
                      <td className="text-right">{n(m.refunded) ? taka(m.refunded) : "—"}</td>
                      <td className="text-right">{taka(n(m.paid) - n(m.refunded))}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td>মোট</td>
                    <td className="text-right">{taka(c.totals.paid)}</td>
                    <td className="text-right">{taka(c.totals.refunded)}</td>
                    <td className="text-right">{taka(net)}</td>
                  </tr>
                </tbody>
              </Table>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">কে নিয়েছেন</h3>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">স্টাফ</th>
                    <th scope="col" className="text-right!">মোট জমা</th>
                    <th scope="col" className="text-right!">নগদ হাতে</th>
                  </tr>
                </thead>
                <tbody>
                  {c.by_staff.map((s) => (
                    <tr key={s.user_id ?? "online"}>
                      <td>{staffName(s)}</td>
                      <td className="text-right">{taka(s.paid)}</td>
                      <td className="text-right font-semibold">{taka(s.cash)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <p className="text-[13px] text-muted">নগদ হাতে = নগদে নেওয়া − নগদে ফেরত দেওয়া। দিনশেষে ক্যাশ মেলাতে এটা দেখুন।</p>
            </div>
          </div>

          {c.by_day.length > 1 ? (
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">দিন অনুযায়ী</h3>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">তারিখ</th>
                    <th scope="col" className="text-right!">রসিদ</th>
                    <th scope="col" className="text-right!">জমা</th>
                    <th scope="col" className="text-right!">ফেরত</th>
                    <th scope="col" className="text-right!">নিট</th>
                  </tr>
                </thead>
                <tbody>
                  {c.by_day.map((d) => (
                    <tr key={d.day}>
                      <td>
                        <Link href={`/reports?from=${d.day}&to=${d.day}`} className={btn.link}>
                          {bnDate(d.day)}
                        </Link>
                      </td>
                      <td className="text-right">{bnNumber(d.count)}</td>
                      <td className="text-right">{taka(d.paid)}</td>
                      <td className="text-right">{n(d.refunded) ? taka(d.refunded) : "—"}</td>
                      <td className="text-right">{taka(n(d.paid) - n(d.refunded))}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">সব রসিদ</h3>
            <Table>
              <thead>
                <tr>
                  <th scope="col">সময়</th>
                  <th scope="col">রসিদ</th>
                  <th scope="col">স্টুডেন্ট</th>
                  <th scope="col">পদ্ধতি</th>
                  <th scope="col">কে</th>
                  <th scope="col" className="text-right!">টাকা</th>
                </tr>
              </thead>
              <tbody>
                {c.receipts.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{bnDateTime(r.received_at)}</td>
                    <td className="whitespace-nowrap">
                      <Link href={`/receipts/${r.id}`} className={btn.link}>
                        {r.receipt_no}
                      </Link>
                    </td>
                    <td>
                      {r.student_name} <span className="font-mono text-[12px] text-muted">{r.student_code}</span>
                    </td>
                    <td>{METHOD_NAMES[r.method]}</td>
                    <td>{r.staff_name ?? "অনলাইন"}</td>
                    <td className="text-right whitespace-nowrap">
                      {r.kind === "refund" ? (
                        <span className="text-bad">
                          − {taka(r.amount)} <Badge tone="bad">ফেরত</Badge>
                        </span>
                      ) : (
                        taka(r.amount)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {c.receipt_total > c.receipts.length ? (
              <p className="text-[13px] text-muted">
                প্রথম {bnNumber(c.receipts.length)}টি দেখানো হচ্ছে (মোট {bnNumber(c.receipt_total)}টি)। উপরের মোট হিসাবে সবগুলো ধরা আছে।
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
