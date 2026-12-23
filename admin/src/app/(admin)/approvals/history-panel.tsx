import Link from "next/link";
import { Card, Table, btn, inputClass } from "@/components/ui";
import { HISTORY_STATUSES, type HistoryParams, historyQuery } from "@/lib/approval-history";
import { bnDate, bnNumber, taka } from "@/lib/format";
import type { ReportRow } from "@/lib/approval-history";
import { say } from "@/lib/say";

// The history's filters, and for those who decide, a summary per staff member and the CSV.
export function HistoryPanel({
  h,
  kind,
  staff,
  report,
}: {
  h: HistoryParams;
  kind: string | null;
  staff: { id: string; name: string }[];
  report: { rows: ReportRow[]; capped: boolean } | null;
}) {
  const name = new Map(staff.map((s) => [s.id, s.name]));
  const exportHref = `/approvals/export?${new URLSearchParams([...historyQuery(h), ...(kind ? [["kind", kind]] : [])]).toString()}`;
  const field = `${inputClass} h-9 text-sm`;
  return (
    <section aria-label={say("History and report", "ইতিহাস ও রিপোর্ট")} className="flex flex-col gap-3">
      <form method="get" action="/approvals" className="flex flex-wrap items-end gap-2 rounded-xl border border-line bg-card p-3">
        <input type="hidden" name="tab" value="done" />
        {kind ? <input type="hidden" name="kind" value={kind} /> : null}
        <label className="flex flex-col gap-1 text-[13px]">
          {say("From", "থেকে")}
          <input type="date" name="from" defaultValue={h.from} className={`${field} w-40`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          {say("To", "পর্যন্ত")}
          <input type="date" name="to" defaultValue={h.to} className={`${field} w-40`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          {say("Result", "ফলাফল")}
          <select name="status" defaultValue={h.status ?? ""} className={`${field} w-36`}>
            <option value="">{say("All", "সব")}</option>
            {Object.entries(HISTORY_STATUSES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          {say("Asked by", "চেয়েছেন")}
          <select name="requester" defaultValue={h.requester ?? ""} className={`${field} w-44`}>
            <option value="">{say("Everyone", "সবাই")}</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          {say("Decided by", "সিদ্ধান্ত দিয়েছেন")}
          <select name="decider" defaultValue={h.decider ?? ""} className={`${field} w-44`}>
            <option value="">{say("Everyone", "সবাই")}</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={`${btn.primary} h-9! px-4!`}>
          {say("Show", "দেখান")}
        </button>
        {report ? (
          <a href={exportHref} className={`${btn.secondary} h-9! px-4!`}>
            {say("Get CSV", "CSV নামান")}
          </a>
        ) : null}
      </form>

      {report ? (
        <Card className="flex flex-col gap-2 p-3">
          <h2 className="text-sm font-semibold">
            {say("Who asked for how much and got how much ", "কে কত চেয়েছেন, কত পেয়েছেন ")}
            <span className="font-normal text-muted">
              {say(`(${bnDate(h.from)} to ${bnDate(h.to)}, by the date of the decision)`, `(${bnDate(h.from)} থেকে ${bnDate(h.to)}, সিদ্ধান্তের তারিখ ধরে)`)}
            </span>
          </h2>
          {report.rows.length === 0 ? (
            <p className="text-sm text-muted">{say("Nothing was decided in this time.", "এই সময়ে কোনো সিদ্ধান্ত হয়নি।")}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th scope="col">{say("Staff", "স্টাফ")}</th>
                  <th scope="col">{say("Requests", "অনুরোধ")}</th>
                  <th scope="col">{say("Approved", "অনুমোদিত")}</th>
                  <th scope="col">{say("Refused", "নাকচ")}</th>
                  <th scope="col">{say("Withdrawn", "তুলে নেওয়া")}</th>
                  <th scope="col">{say("Discount asked", "ডিসকাউন্ট চাওয়া")}</th>
                  <th scope="col">{say("Discount given", "ডিসকাউন্ট পাওয়া")}</th>
                  <th scope="col">{say("Decided by", "সিদ্ধান্ত দিয়েছেন")}</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.staffId}>
                    <th scope="row" className="font-medium">
                      <Link
                        href={`/approvals?${new URLSearchParams([["tab", "done"], ...historyQuery({ ...h, requester: r.staffId, decider: null })]).toString()}`}
                        className={btn.link}
                      >
                        {name.get(r.staffId) ?? say("Unknown", "অজানা")}
                      </Link>
                    </th>
                    <td>{bnNumber(r.asked)}</td>
                    <td className="text-ok">{bnNumber(r.approved)}</td>
                    <td className="text-bad">{bnNumber(r.rejected)}</td>
                    <td>{bnNumber(r.withdrawn)}</td>
                    <td>{taka(r.discountAsked)}</td>
                    <td>{taka(r.discountGiven)}</td>
                    <td>{bnNumber(r.decided)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {report.capped ? <p className="text-[13px] text-warn">{say("There are many decisions; the first 5,000 are counted. Choose a shorter time.", "অনেক সিদ্ধান্ত, প্রথম ৫,০০০টি গোনা হয়েছে। সময় ছোট করুন।")}</p> : null}
        </Card>
      ) : null}
    </section>
  );
}
