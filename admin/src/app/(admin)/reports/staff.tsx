import { Badge } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import type { Preset } from "@/lib/reports";
import { ROLE_NAMES, type StaffRole } from "@/lib/roles";
import { loadInsights } from "./insights";
import { Kpi, Panel, Progress, RangeBar } from "./report-parts";
import { CsvButton, PrintReportButton } from "./report-tools";

const n = (x: number | string) => Number(x);

/** Each staff member over the range: money taken, cancellations, paper checks and cash closings. */
export async function StaffReport({ range, preset, today }: { range: { from: string; to: string }; preset: Preset | null; today: string }) {
  const ins = await loadInsights(range.from, range.to);
  const rows = ins.staff;
  const papers = rows.reduce((t, s) => t + n(s.papers_total), 0);
  const checked = rows.reduce((t, s) => t + n(s.papers_checked), 0);
  const cashDays = rows.reduce((t, s) => t + n(s.cash_days), 0);
  const closed = rows.reduce((t, s) => t + n(s.cash_days) - n(s.unclosed_days), 0);
  const cancelled = rows.reduce((t, s) => t + n(s.cancelled_count), 0);
  const role = (r: string | null) => (r === null ? "অ্যাকাউন্ট নেই" : Object.hasOwn(ROLE_NAMES, r) ? ROLE_NAMES[r as StaffRole] : r);
  const nameOf = (s: { name: string | null }) => s.name ?? "অজানা";

  return (
    <section className="flex flex-col gap-4">
      <RangeBar
        tab="staff"
        range={range}
        preset={preset}
        today={today}
        tools={
          <>
            <CsvButton
              fileName={`staff-${range.from}-${range.to}.csv`}
              rows={[
                [
                  "স্টাফ",
                  "ভূমিকা",
                  "রিসিট",
                  "জমা",
                  "ফেরত",
                  "বাতিল (টি)",
                  "বাতিল (টাকা)",
                  "কাগজ মিলেছে",
                  "কাগজ মোট",
                  "নগদ নেওয়ার দিন",
                  "ক্লোজ হয়নি (দিন)",
                  "ক্লোজিংয়ে পার্থক্য",
                ],
                ...rows.map((s) => [
                  nameOf(s),
                  role(s.role),
                  n(s.receipts),
                  n(s.paid),
                  n(s.refunded),
                  n(s.cancelled_count),
                  n(s.cancelled_amount),
                  n(s.papers_checked),
                  n(s.papers_total),
                  n(s.cash_days),
                  n(s.unclosed_days),
                  n(s.closing_difference),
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
          label="কাজ করেছেন"
          value={`${bnNumber(rows.filter((s) => n(s.receipts) > 0).length)} জন`}
          sub={<span className="text-[12.5px] text-white/75">যাঁরা রিসিট কেটেছেন</span>}
        />
        <Kpi
          label="কাগজ মিলেছে"
          value={papers > 0 ? `${bnNumber(Math.round((checked / papers) * 100))}%` : "—"}
          sub={<span className="text-[12.5px] text-muted">{`${bnNumber(checked)} / ${bnNumber(papers)}টি অফিস কপি`}</span>}
        />
        <Kpi
          label="ক্যাশ ক্লোজ"
          value={cashDays > 0 ? `${bnNumber(closed)} / ${bnNumber(cashDays)}` : "—"}
          tone={closed < cashDays ? "bad" : undefined}
          sub={<span className="text-[12.5px] text-muted">নগদ নেওয়ার দিনের মধ্যে</span>}
        />
        <Kpi
          label="বাতিল রিসিট"
          value={bnNumber(cancelled)}
          tone={cancelled > 0 ? "bad" : undefined}
          sub={<span className="text-[12.5px] text-muted">স্টাফের কাটা রিসিটের মধ্যে</span>}
        />
      </div>

      <Panel title="স্টাফ অনুযায়ী" aside={<span className="text-[12.5px] text-muted">অনলাইন পেমেন্ট কোনো স্টাফের নামে ধরা হয় না</span>}>
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-180 text-[14px]">
              <thead>
                <tr className="text-left text-[12.5px] text-muted">
                  <th scope="col" className="pb-2 font-semibold">
                    স্টাফ
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    জমা
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    ফেরত
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    বাতিল
                  </th>
                  <th scope="col" className="pb-2 pl-5 font-semibold">
                    কাগজ মিলেছে
                  </th>
                  <th scope="col" className="pb-2 font-semibold">
                    ক্যাশ ক্লোজ
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const pct = n(s.papers_total) > 0 ? (n(s.papers_checked) / n(s.papers_total)) * 100 : null;
                  const missing = n(s.unclosed_days);
                  const diff = n(s.closing_difference);
                  return (
                    <tr key={s.user_id} className="border-t border-line">
                      <td className="py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft font-bold text-accent">
                            {[...nameOf(s)][0]}
                          </span>
                          <div>
                            <div className="font-semibold">{nameOf(s)}</div>
                            <div className="text-[12px] text-muted">
                              {role(s.role)} · {bnNumber(s.receipts)}টি রিসিট
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-semibold whitespace-nowrap">{taka(s.paid)}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">{n(s.refunded) ? taka(s.refunded) : "—"}</td>
                      <td className={`py-2.5 text-right whitespace-nowrap ${n(s.cancelled_count) ? "text-bad" : ""}`}>
                        {n(s.cancelled_count) ? (
                          <>
                            {bnNumber(s.cancelled_count)}টি
                            <div className="text-[12px]">{taka(s.cancelled_amount)}</div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="w-[22%] py-2.5 pl-5">
                        {pct === null ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <>
                            <Progress pct={pct} tone={pct >= 100 ? "ok" : pct >= 80 ? "accent" : "warn"} />
                            <div className="mt-1 text-[12px] text-muted">
                              {bnNumber(Math.round(pct))}% · {bnNumber(s.papers_checked)}/{bnNumber(s.papers_total)}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-2.5">
                        {n(s.cash_days) === 0 && n(s.closed_days) === 0 ? (
                          <span className="text-muted">নগদ নেননি</span>
                        ) : missing > 0 ? (
                          <Badge tone="bad">{bnNumber(missing)} দিন বাকি</Badge>
                        ) : (
                          <Badge tone="ok">সব দিন ক্লোজ</Badge>
                        )}
                        {diff !== 0 ? (
                          <div className={`mt-0.5 text-[12px] ${diff < 0 ? "text-bad" : "text-warn"}`}>
                            পার্থক্য {diff > 0 ? "+" : ""}
                            {taka(diff)}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted">এই সময়ে কোনো স্টাফ রিসিট কাটেননি বা ক্যাশ ক্লোজ করেননি।</p>
        )}
      </Panel>
    </section>
  );
}
