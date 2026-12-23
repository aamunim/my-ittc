import { Badge } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import type { Preset } from "@/lib/reports";
import { ROLE_NAMES, type StaffRole } from "@/lib/roles";
import { plural, say } from "@/lib/say";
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
  const role = (r: string | null) => (r === null ? say("No account", "অ্যাকাউন্ট নেই") : Object.hasOwn(ROLE_NAMES, r) ? ROLE_NAMES[r as StaffRole] : r);
  const nameOf = (s: { name: string | null }) => s.name ?? say("Unknown", "অজানা");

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
                  say("Staff", "স্টাফ"),
                  say("Role", "ভূমিকা"),
                  say("Receipts", "রিসিট"),
                  say("Paid", "জমা"),
                  say("Refund", "ফেরত"),
                  say("Cancelled (number)", "বাতিল (টি)"),
                  say("Cancelled (amount)", "বাতিল (টাকা)"),
                  say("Papers matched", "কাগজ মিলেছে"),
                  say("Papers in all", "কাগজ মোট"),
                  say("Days with cash", "নগদ নেওয়ার দিন"),
                  say("Not closed (days)", "ক্লোজ হয়নি (দিন)"),
                  say("Difference at closing", "ক্লোজিংয়ে পার্থক্য"),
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
          label={say("Worked", "কাজ করেছেন")}
          value={say(`${bnNumber(rows.filter((s) => n(s.receipts) > 0).length)}`, `${bnNumber(rows.filter((s) => n(s.receipts) > 0).length)} জন`)}
          sub={<span className="text-[12.5px] text-white/75">{say("Those who gave receipts", "যাঁরা রিসিট কেটেছেন")}</span>}
        />
        <Kpi
          label={say("Papers matched", "কাগজ মিলেছে")}
          value={papers > 0 ? `${bnNumber(Math.round((checked / papers) * 100))}%` : "—"}
          sub={<span className="text-[12.5px] text-muted">{say(`${bnNumber(checked)} / ${bnNumber(papers)} office copies`, `${bnNumber(checked)} / ${bnNumber(papers)}টি অফিস কপি`)}</span>}
        />
        <Kpi
          label={say("Cash closings", "ক্যাশ ক্লোজ")}
          value={cashDays > 0 ? `${bnNumber(closed)} / ${bnNumber(cashDays)}` : "—"}
          tone={closed < cashDays ? "bad" : undefined}
          sub={<span className="text-[12.5px] text-muted">{say("Out of the days with cash", "নগদ নেওয়ার দিনের মধ্যে")}</span>}
        />
        <Kpi
          label={say("Cancelled receipts", "বাতিল রিসিট")}
          value={bnNumber(cancelled)}
          tone={cancelled > 0 ? "bad" : undefined}
          sub={<span className="text-[12.5px] text-muted">{say("Out of the receipts given by staff", "স্টাফের কাটা রিসিটের মধ্যে")}</span>}
        />
      </div>

      <Panel title={say("By staff", "স্টাফ অনুযায়ী")} aside={<span className="text-[12.5px] text-muted">{say("Online payments are not counted for any staff member", "অনলাইন পেমেন্ট কোনো স্টাফের নামে ধরা হয় না")}</span>}>
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-180 text-[14px]">
              <thead>
                <tr className="text-left text-[12.5px] text-muted">
                  <th scope="col" className="pb-2 font-semibold">
                    {say("Staff", "স্টাফ")}
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    {say("Paid", "জমা")}
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    {say("Refund", "ফেরত")}
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    {say("Cancelled", "বাতিল")}
                  </th>
                  <th scope="col" className="pb-2 pl-5 font-semibold">
                    {say("Papers matched", "কাগজ মিলেছে")}
                  </th>
                  <th scope="col" className="pb-2 font-semibold">
                    {say("Cash closings", "ক্যাশ ক্লোজ")}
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
                              {say(`${role(s.role)} · ${bnNumber(s.receipts)} ${plural(bnNumber(s.receipts), "receipt", "receipts")}`, `${role(s.role)} · ${bnNumber(s.receipts)}টি রিসিট`)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-semibold whitespace-nowrap">{taka(s.paid)}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">{n(s.refunded) ? taka(s.refunded) : "—"}</td>
                      <td className={`py-2.5 text-right whitespace-nowrap ${n(s.cancelled_count) ? "text-bad" : ""}`}>
                        {n(s.cancelled_count) ? (
                          <>
                            {say(`${bnNumber(s.cancelled_count)}`, `${bnNumber(s.cancelled_count)}টি`)}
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
                          <span className="text-muted">{say("Took no cash", "নগদ নেননি")}</span>
                        ) : missing > 0 ? (
                          <Badge tone="bad">{say(`${bnNumber(missing)} ${plural(bnNumber(missing), "day", "days")} to close`, `${bnNumber(missing)} দিন বাকি`)}</Badge>
                        ) : (
                          <Badge tone="ok">{say("All days closed", "সব দিন ক্লোজ")}</Badge>
                        )}
                        {diff !== 0 ? (
                          <div className={`mt-0.5 text-[12px] ${diff < 0 ? "text-bad" : "text-warn"}`}>
                            {say(`Difference ${diff > 0 ? "+" : ""}${taka(diff)}`, `পার্থক্য ${diff > 0 ? "+" : ""}${taka(diff)}`)}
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
          <p className="text-muted">{say("No staff member gave a receipt or closed the cash in this time.", "এই সময়ে কোনো স্টাফ রিসিট কাটেননি বা ক্যাশ ক্লোজ করেননি।")}</p>
        )}
      </Panel>
    </section>
  );
}
