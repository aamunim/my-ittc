import Link from "next/link";
import { Badge, EmptyState, Table, btn } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { change, fillDays } from "@/lib/report-view";
import type { Preset } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { loadInsights } from "./insights";
import { Bars, Change, Kpi, Panel, Progress, RangeBar, Sparkline } from "./report-parts";
import { CsvButton, PrintReportButton } from "./report-tools";
import { TrendChart } from "./trend-chart";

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

const staffName = (s: { user_id: string | null; name: string | null }) => s.name ?? (s.user_id ? "অজানা" : "অনলাইন");
const n = (x: number | string) => Number(x);

export async function CollectionReport({
  range,
  preset,
  today,
}: {
  range: { from: string; to: string };
  preset: Preset | null;
  today: string;
}) {
  const supabase = await createClient();
  const [res, ins] = await Promise.all([
    supabase.rpc("report_collection", { p_from: range.from, p_to: range.to }),
    loadInsights(range.from, range.to),
  ]);
  if (res.error) throw new Error(res.error.message);
  const c = res.data as unknown as Collection;
  const paid = n(c.totals.paid);
  const net = paid - n(c.totals.refunded);
  const prevNet = n(ins.prev.paid) - n(ins.prev.refunded);
  const days = fillDays(range.from, range.to, c.by_day, (d) => n(d.paid));
  const prevDays = fillDays(ins.prev.from, ins.prev.to, ins.prev.by_day, (d) => n(d.paid));
  const avg = days.length ? paid / days.length : 0;
  const best = days.reduce<{ day: string; value: number } | null>((b, d) => (!b || d.value > b.value ? d : b), null);
  const courses = ins.by_course.filter((x) => n(x.fee) > 0 || n(x.collected) !== 0);

  return (
    <section className="flex flex-col gap-4">
      <RangeBar
        tab="collection"
        range={range}
        preset={preset}
        today={today}
        tools={
          <>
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
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          dark
          label={`জমা · ${bnNumber(c.totals.paid_count)}টি রিসিট`}
          value={taka(paid)}
          sub={<Change pct={change(paid, n(ins.prev.paid))} dark />}
          extra={<Sparkline values={days.map((d) => d.value)} />}
        />
        <Kpi label="নিট (ফেরত বাদে)" value={taka(net)} sub={<Change pct={change(net, prevNet)} />} />
        <Kpi
          label="দিনে গড়"
          value={taka(Math.round(avg))}
          sub={
            <span className="text-[12.5px] text-muted">
              {best && best.value > 0 ? `সবচেয়ে বেশি ${bnDate(best.day)}` : "এই সময়ে জমা নেই"}
            </span>
          }
        />
        <Kpi
          label={`ফেরত · ${bnNumber(c.totals.refunded_count)}টি`}
          value={n(c.totals.refunded) ? `− ${taka(c.totals.refunded)}` : taka(0)}
          tone={n(c.totals.refunded) ? "bad" : undefined}
          sub={<span className="text-[12.5px] text-muted">বাতিল রিসিট {bnNumber(c.cancelled_count)}টি, হিসাবে ধরা হয়নি</span>}
        />
      </div>

      {c.receipt_total === 0 ? (
        <EmptyState art="money" title="এই সময়ে কোনো জমা বা ফেরত নেই">
          ওপর থেকে অন্য সময় বাছুন।
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel
              title="দিনভিত্তিক জমা"
              aside={
                <div className="flex gap-3.5 text-[12.5px] text-muted">
                  <span>
                    <i className="mr-1.5 inline-block h-0.75 w-4.5 rounded bg-accent align-middle" />
                    {bnDate(range.from)} থেকে
                  </span>
                  <span>
                    <i className="mr-1.5 inline-block h-0.75 w-4.5 rounded border-t-2 border-dashed border-[#9aa8b3] align-middle" />
                    আগের {bnNumber(days.length)} দিন
                  </span>
                </div>
              }
            >
              {days.length > 1 ? (
                <TrendChart cur={days} prev={prevDays} />
              ) : (
                <p className="text-[14px] text-muted">
                  এক দিনের জন্য চার্ট দেখানো হয় না। এই দিনে জমা {taka(paid)}, আগের দিনে {taka(ins.prev.paid)}।
                </p>
              )}
              {c.by_day.length > 1 ? (
                <details className="mt-3 text-[14px]">
                  <summary className="cursor-pointer text-accent">দিন অনুযায়ী তালিকা</summary>
                  <div className="mt-2">
                    <Table>
                      <thead>
                        <tr>
                          <th scope="col">তারিখ</th>
                          <th scope="col" className="text-right!">
                            রসিদ
                          </th>
                          <th scope="col" className="text-right!">
                            জমা
                          </th>
                          <th scope="col" className="text-right!">
                            ফেরত
                          </th>
                          <th scope="col" className="text-right!">
                            নিট
                          </th>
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
                </details>
              ) : null}
            </Panel>
            <Panel title="মাধ্যম অনুযায়ী">
              <Bars
                rows={c.by_method.map((m) => ({
                  label: METHOD_NAMES[m.method],
                  value: n(m.paid) - n(m.refunded),
                  note: paid > 0 ? `${bnNumber(Math.round((n(m.paid) / paid) * 100))}%` : undefined,
                }))}
                format={taka}
              />
            </Panel>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title="কোর্স অনুযায়ী" aside={<span className="text-[12.5px] text-muted">অগ্রগতি = পুরো ফি-এর কত দেওয়া হয়েছে</span>}>
              {courses.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-120 text-[14px]">
                    <thead>
                      <tr className="text-left text-[12.5px] text-muted">
                        <th scope="col" className="pb-2 font-semibold">
                          কোর্স
                        </th>
                        <th scope="col" className="pb-2 text-right font-semibold">
                          এই সময়ে আদায়
                        </th>
                        <th scope="col" className="pb-2 pl-4 font-semibold">
                          অগ্রগতি
                        </th>
                        <th scope="col" className="pb-2 text-right font-semibold">
                          বাকি
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {courses.map((x) => {
                        const pct = n(x.fee) > 0 ? (n(x.paid) / n(x.fee)) * 100 : 0;
                        return (
                          <tr key={x.course_id ?? "none"} className="border-t border-line">
                            <td className="py-2.5">
                              <div className="font-semibold">{x.name ?? "কোর্স ছাড়া"}</div>
                              <div className="text-[12px] text-muted">{bnNumber(x.students)} জন</div>
                            </td>
                            <td className="py-2.5 text-right font-semibold whitespace-nowrap">{taka(x.collected)}</td>
                            <td className="w-[34%] py-2.5 pl-4">
                              <Progress pct={pct} tone={pct >= 80 ? "ok" : "accent"} />
                              <div className="mt-1 text-[12px] text-muted">
                                {bnNumber(Math.round(pct))}% · {taka(x.paid)} / {taka(x.fee)}
                              </div>
                            </td>
                            <td className={`py-2.5 text-right whitespace-nowrap ${n(x.overdue) > 0 ? "text-bad" : ""}`}>
                              {taka(x.due)}
                              {n(x.overdue) > 0 ? <div className="text-[12px]">মেয়াদ পার {taka(x.overdue)}</div> : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-muted">কোনো কোর্সে ফি বসানো নেই।</p>
              )}
            </Panel>
            <Panel title="কে নিয়েছেন">
              <ul className="grid gap-2.5">
                {c.by_staff.map((s) => (
                  <li key={s.user_id ?? "online"} className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft font-bold text-accent">
                      {[...staffName(s)][0]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{staffName(s)}</div>
                      <div className="text-[12.5px] text-muted">নগদ হাতে {taka(s.cash)}</div>
                    </div>
                    <b className="whitespace-nowrap">{taka(s.paid)}</b>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12.5px] text-muted">নগদ হাতে = নগদে নেওয়া − নগদে ফেরত দেওয়া। দিনশেষে ক্যাশ মেলাতে এটা দেখুন।</p>
            </Panel>
          </div>

          <details className="rounded-[20px] border border-line bg-card p-4 sm:p-5" open={c.receipt_total <= 30}>
            <summary className="cursor-pointer text-[16.5px] font-bold">সব রিসিট ({bnNumber(c.receipt_total)}টি)</summary>
            <div className="mt-3">
              <Table>
                <thead>
                  <tr>
                    <th scope="col">সময়</th>
                    <th scope="col">রসিদ</th>
                    <th scope="col">স্টুডেন্ট</th>
                    <th scope="col">পদ্ধতি</th>
                    <th scope="col">কে</th>
                    <th scope="col" className="text-right!">
                      টাকা
                    </th>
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
                      <td className="whitespace-nowrap">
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
                <p className="mt-2 text-[13px] text-muted">
                  প্রথম {bnNumber(c.receipts.length)}টি দেখানো হচ্ছে (মোট {bnNumber(c.receipt_total)}টি)। উপরের মোট হিসাবে সবগুলো ধরা আছে।
                </p>
              ) : null}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
