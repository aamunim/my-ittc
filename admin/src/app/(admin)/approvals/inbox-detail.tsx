import Link from "next/link";
import { Badge, btn } from "@/components/ui";
import { APPROVAL_STATUS } from "@/lib/approvals";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { APPROVAL_KIND_NAMES } from "@/lib/labels";
import { decideApproval, withdrawApproval } from "./actions";
import { DecideForm, WithdrawButton } from "./approval-buttons";
import { KIND_LOOK } from "./inbox-list";
import type { ApprovalDetail, ApprovalItem } from "./load";

function Row({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" | "accent" }) {
  const cls = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : tone === "accent" ? "text-accent" : "";
  return (
    <div className={`flex justify-between gap-3 py-0.5 text-sm ${cls}`}>
      <span>{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

// The open request: warnings, the reason, the student's money and history, then the decision.
export function InboxDetail({
  item,
  detail,
  userId,
  canDecide,
  nextHref,
}: {
  item: ApprovalItem;
  detail: ApprovalDetail;
  userId: string;
  canDecide: boolean;
  nextHref: string | null;
}) {
  const mine = item.requestedBy === userId;
  const pending = item.status === "pending";
  const st = APPROVAL_STATUS[item.status];
  const m = item.money;
  const pct = (n: number) => (m && m.charged > 0 ? `${Math.min(100, Math.max(0, (n / m.charged) * 100))}%` : "0%");
  const r = detail.requester;

  return (
    <article id="open" aria-label="অনুরোধের বিবরণ" className="order-1 scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-card lg:order-none">
      <header className="flex flex-wrap justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-[12.5px] font-semibold ${KIND_LOOK[item.kind].cls}`}>
              {APPROVAL_KIND_NAMES[item.kind]}
            </span>
            {item.detail ? <span className="rounded-md bg-page px-2 py-0.5 text-[12.5px]">{item.detail}</span> : null}
            {!pending ? <Badge tone={st.tone}>{st.label}</Badge> : null}
          </div>
          <div className="mt-1 text-[32px] leading-tight font-extrabold">{taka(item.value)}</div>
          <div className="text-sm text-muted">
            <Link href={`/students/${item.student.id}`} className={`${btn.link} font-semibold`}>
              {item.student.name}
            </Link>{" "}
            · <span className="font-mono">{item.student.code}</span>
            {detail.course ? ` · ${detail.course}` : ""}
            {detail.batch ? ` · ${detail.batch}` : ""}
          </div>
          {item.receipt ? (
            <div className="text-sm text-muted">
              রিসিট{" "}
              <Link href={`/receipts/${item.receipt.id}`} className={btn.link}>
                {item.receipt.no}
              </Link>{" "}
              · {taka(item.receipt.amount)} · {bnDate(item.receipt.receivedAt)}
            </div>
          ) : null}
        </div>
        <div className="text-sm text-muted sm:text-right">
          চেয়েছেন <b className="text-ink">{mine ? "আপনি" : item.requesterName}</b>
          <br />
          {bnDateTime(item.requestedAt)}
        </div>
      </header>

      {item.flags.length > 0 ? (
        <section aria-label="সতর্কতা" className="border-b border-line bg-[#fffaf9] px-5 py-4">
          <h3 className="mb-2 text-[13px] font-semibold text-muted">⚑ খেয়াল করুন</h3>
          <ul className="flex flex-col gap-1.5">
            {item.flags.map((f) => (
              <li
                key={f.text}
                className={`rounded-lg px-3 py-2 text-sm ${f.tone === "bad" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}
              >
                {f.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="border-b border-line px-5 py-4">
        <h3 className="mb-2 text-[13px] font-semibold text-muted">কারণ</h3>
        <p className="rounded-md border-l-[3px] border-accent bg-page px-3 py-2.5">{item.reason}</p>
      </section>

      <div className="grid md:grid-cols-2">
        {m && item.balance !== null ? (
          <section className="border-b border-line px-5 py-4 md:border-r">
            <h3 className="mb-2 text-[13px] font-semibold text-muted">ছাত্রের হিসাব</h3>
            <div aria-hidden className="mb-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-page">
              <i className="block bg-ok" style={{ width: pct(m.paid) }} />
              <i className="block bg-accent" style={{ width: pct(m.discounted) }} />
            </div>
            <Row label="মোট ফি" value={taka(m.charged)} />
            <Row label="● পরিশোধ" value={taka(m.paid)} tone="ok" />
            <Row label="● আগের ছাড়" value={taka(m.discounted)} tone="accent" />
            <Row label="এখন বাকি" value={taka(item.balance)} />
            {item.after !== null ? <Row label="অনুমোদন দিলে বাকি" value={taka(item.after)} tone="ok" /> : null}
            {detail.overdue ? (
              <Row label={`মেয়াদোত্তীর্ণ (${bnDate(detail.overdue.since)} থেকে)`} value={taka(detail.overdue.amount)} tone="bad" />
            ) : null}
          </section>
        ) : null}
        <section className="border-b border-line px-5 py-4">
          <h3 className="mb-2 text-[13px] font-semibold text-muted">আগের ইতিহাস</h3>
          <ul className="flex flex-col gap-1 text-[13.5px] text-muted">
            <li>
              {mine ? "আপনি" : item.requesterName} এ মাসে চেয়েছেন {bnNumber(r.total)}টি: {bnNumber(r.approved)}টি অনুমোদিত,{" "}
              {bnNumber(r.rejected)}টি নাকচ, {bnNumber(r.pending)}টি অপেক্ষায়
            </li>
            {detail.history.length === 0 ? (
              <li>এই ছাত্রের আগের অনুরোধ: নেই</li>
            ) : (
              detail.history.map((h) => (
                <li key={h.id}>
                  {bnDate(h.at)}: {APPROVAL_KIND_NAMES[h.kind]} {taka(h.value)} ·{" "}
                  <span className={h.status === "approved" ? "text-ok" : h.status === "rejected" ? "text-bad" : ""}>
                    {APPROVAL_STATUS[h.status].label}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

      <footer className="bg-page/60 px-5 py-4">
        {pending ? (
          mine ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] text-muted">নিজের অনুরোধ অন্য কেউ অনুমোদন করবেন।</span>
              <WithdrawButton action={withdrawApproval.bind(null, item.id, item.student.id)} />
            </div>
          ) : canDecide ? (
            <DecideForm inbox action={decideApproval.bind(null, item.id, item.student.id)} />
          ) : (
            <span className="text-[13px] text-muted">অনুমোদন দেবেন হিসাব বা সুপার অ্যাডমিন।</span>
          )
        ) : (
          <div className="text-sm">
            {item.status === "withdrawn" ? "তুলে নিয়েছেন" : "সিদ্ধান্ত"}: <b>{item.deciderName}</b> ·{" "}
            {item.decidedAt ? bnDateTime(item.decidedAt) : "—"}
            {item.decisionNote ? <div className="mt-1 text-muted">নোট: {item.decisionNote}</div> : null}
          </div>
        )}
        {nextHref && !pending ? (
          <Link href={`${nextHref}#open`} className={`${btn.secondary} mt-3`}>
            পরের অনুরোধ →
          </Link>
        ) : null}
      </footer>
    </article>
  );
}
