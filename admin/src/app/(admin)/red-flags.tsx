import Link from "next/link";
import { btn } from "@/components/ui";
import { bnDate, bnNumber, bnTime, taka } from "@/lib/format";
import { type SuspiciousActivity, flagCount } from "@/lib/money-safety";
import { plural, say } from "@/lib/say";

function Row({ tag, tone, children, href }: { tag: string; tone: "bad" | "warn"; children: React.ReactNode; href?: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-bad/15 py-2 first:border-t-0">
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone === "bad" ? "bg-bad text-white" : "bg-warn-soft text-warn"}`}>{tag}</span>
      <span className="min-w-0 flex-1 text-sm">{children}</span>
      {href ? (
        <Link href={href} className={`${btn.link} text-sm`}>
          {say("View →", "দেখুন →")}
        </Link>
      ) : null}
    </li>
  );
}

const SHOWN = 5;

// What looks wrong in the last seven days: for those who approve (super admin, accounts).
export function RedFlags({ s, canSeeChecks }: { s: SuspiciousActivity; canSeeChecks: boolean }) {
  const n = flagCount(s);
  if (n === 0) return null;
  const rows = [
    ...(s.integrity
      ? [
          <Row key="integrity" tag={say("The accounts do not match", "হিসাব মেলেনি")} tone="bad" href={canSeeChecks ? "/security#integrity" : undefined}>
            {say(`The check on ${bnDate(s.integrity.run_at)} found something that does not match.`, `${bnDate(s.integrity.run_at)} তারিখের যাচাইয়ে হিসাবে গরমিল পাওয়া গেছে।`)}
            {canSeeChecks ? null : say(" Tell the super admin.", " সুপার অ্যাডমিনকে জানান।")}
          </Row>,
        ]
      : []),
    ...s.many_cancels.map((c) => (
      <Row key={`c-${c.requested_by}`} tag={say("Many cancellations", "অনেক বাতিল")} tone="bad" href="/approvals?tab=done&kind=cancel_receipt">
        {say(`${c.staff_name || "A staff member"} asked to cancel ${bnNumber(c.count)} ${plural(bnNumber(c.count), "receipt", "receipts")} within 1 hour (${bnDate(c.first_at)})`, `${c.staff_name || "একজন স্টাফ"} ১ ঘণ্টায় ${bnNumber(c.count)}টি রসিদ বাতিলের অনুরোধ করেছেন (${bnDate(c.first_at)})`)}
      </Row>
    )),
    ...s.off_hours.map((r) => (
      <Row key={`r-${r.id}`} tag={say("Outside office hours", "অফিস সময়ের বাইরে")} tone="bad" href={`/receipts/${r.id}`}>
        {say(`Receipt ${r.receipt_no} · ${taka(r.amount)} · ${bnDate(r.received_at)} ${bnTime(r.received_at)}${r.staff_name ? ` · ${r.staff_name}` : ""}`, `রসিদ ${r.receipt_no} · ${taka(r.amount)} · ${bnDate(r.received_at)} ${bnTime(r.received_at)}${r.staff_name ? ` · ${r.staff_name}` : ""}`)}
      </Row>
    )),
    ...s.big_discounts.map((d) => (
      <Row key={`d-${d.id}`} tag={say("Large discount", "বড় ছাড়")} tone="warn" href={`/students/${d.student_id}`}>
        {say(`${d.student_name} · ${taka(d.amount)} discount · ${bnDate(d.created_at)}`, `${d.student_name} · ${taka(d.amount)} ছাড় · ${bnDate(d.created_at)}`)}
      </Row>
    )),
  ];
  return (
    <section aria-label={say("Please notice", "খেয়াল করুন")} className="rounded-[20px] border border-bad/40 bg-bad-soft px-5 py-4">
      <h2 className="mb-1.5 font-semibold text-bad">{say(`⚠ Please notice: ${bnNumber(n)} ${plural(bnNumber(n), "thing", "things")} in the last 7 days`, `⚠ খেয়াল করুন: গত ৭ দিনে ${bnNumber(n)}টি বিষয়`)}</h2>
      <ul>{rows.slice(0, SHOWN)}</ul>
      {rows.length > SHOWN ? (
        <details>
          <summary className="cursor-pointer py-1 text-sm text-bad">{say(`${bnNumber(rows.length - SHOWN)} more`, `আরও ${bnNumber(rows.length - SHOWN)}টি`)}</summary>
          <ul>{rows.slice(SHOWN)}</ul>
        </details>
      ) : null}
    </section>
  );
}
