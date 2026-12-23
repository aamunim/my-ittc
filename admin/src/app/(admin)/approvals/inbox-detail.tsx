import Link from "next/link";
import { Badge, btn } from "@/components/ui";
import { ownReceiptNote, isOwnReceipt } from "@/lib/approval-inbox";
import { APPROVAL_STATUS } from "@/lib/approvals";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { APPROVAL_KIND_NAMES } from "@/lib/labels";
import { plural, say } from "@/lib/say";
import {
  answerApproval,
  askApproval,
  decideApproval,
  withdrawApproval,
} from "./actions";
import { DecideForm, MessageForm, WithdrawButton } from "./approval-buttons";
import { KIND_LOOK } from "./inbox-list";
import type { ApprovalDetail, ApprovalItem } from "./load";

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "ok" | "bad" | "accent";
}) {
  const cls =
    tone === "ok"
      ? "text-ok"
      : tone === "bad"
        ? "text-bad"
        : tone === "accent"
          ? "text-accent"
          : "";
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
  const pct = (n: number) =>
    m && m.charged > 0
      ? `${Math.min(100, Math.max(0, (n / m.charged) * 100))}%`
      : "0%";
  const r = detail.requester;

  return (
    <article
      id="open"
      aria-label={say("Details of the request", "অনুরোধের বিবরণ")}
      className="order-1 scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-card lg:order-none"
    >
      <header className="flex flex-wrap justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-md px-2 py-0.5 text-[12.5px] font-semibold ${KIND_LOOK[item.kind].cls}`}
            >
              {APPROVAL_KIND_NAMES[item.kind]}
            </span>
            {item.detail ? (
              <span className="rounded-md bg-page px-2 py-0.5 text-[12.5px]">
                {item.detail}
              </span>
            ) : null}
            {!pending ? <Badge tone={st.tone}>{st.label}</Badge> : null}
          </div>
          <div className="mt-1 text-[32px] leading-tight font-extrabold">
            {taka(item.value)}
          </div>
          <div className="text-sm text-muted">
            <Link
              href={`/students/${item.student.id}`}
              className={`${btn.link} font-semibold`}
            >
              {item.student.name}
            </Link>{" "}
            · <span className="font-mono">{item.student.code}</span>
            {detail.course ? ` · ${detail.course}` : ""}
            {detail.batch ? ` · ${detail.batch}` : ""}
          </div>
          {item.receipt ? (
            <div className="text-sm text-muted">
              {say("Receipt ", "রিসিট ")}
              <Link href={`/receipts/${item.receipt.id}`} className={btn.link}>
                {item.receipt.no}
              </Link>{" "}
              · {taka(item.receipt.amount)} · {bnDate(item.receipt.receivedAt)}
            </div>
          ) : null}
        </div>
        <div className="text-sm text-muted sm:text-right">
          {say("Asked by ", "চেয়েছেন ")}
          <b className="text-ink">{mine ? say("you", "আপনি") : item.requesterName}</b>
          <br />
          {bnDateTime(item.requestedAt)}
        </div>
      </header>

      {item.flags.length > 0 ? (
        <section
          aria-label={say("Warning", "সতর্কতা")}
          className="border-b border-line bg-[#fffaf9] px-5 py-4 dark:bg-bad-soft"
        >
          <h3 className="mb-2 text-[13px] font-semibold text-muted">
            {say("⚑ Please notice", "⚑ খেয়াল করুন")}
          </h3>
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
        <h3 className="mb-2 text-[13px] font-semibold text-muted">{say("Reason", "কারণ")}</h3>
        <p className="rounded-md border-l-[3px] border-accent bg-page px-3 py-2.5">
          {item.reason}
        </p>
      </section>

      <div className="grid md:grid-cols-2">
        {m && item.balance !== null ? (
          <section className="border-b border-line px-5 py-4 md:border-r">
            <h3 className="mb-2 text-[13px] font-semibold text-muted">
              {say("The student's account", "ছাত্রের হিসাব")}
            </h3>
            <div
              aria-hidden
              className="mb-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-page"
            >
              <i className="block bg-ok" style={{ width: pct(m.paid) }} />
              <i
                className="block bg-accent"
                style={{ width: pct(m.discounted) }}
              />
            </div>
            <Row label={say("Total fee", "মোট ফি")} value={taka(m.charged)} />
            <Row label={say("● Paid", "● পরিশোধ")} value={taka(m.paid)} tone="ok" />
            <Row label={say("● Earlier discount", "● আগের ছাড়")} value={taka(m.discounted)} tone="accent" />
            <Row label={say("Due now", "এখন বাকি")} value={taka(item.balance)} />
            {item.after !== null ? (
              <Row
                label={say("Due if approved", "অনুমোদন দিলে বাকি")}
                value={taka(item.after)}
                tone="ok"
              />
            ) : null}
            {detail.overdue ? (
              <Row
                label={say(`Overdue (since ${bnDate(detail.overdue.since)})`, `মেয়াদোত্তীর্ণ (${bnDate(detail.overdue.since)} থেকে)`)}
                value={taka(detail.overdue.amount)}
                tone="bad"
              />
            ) : null}
          </section>
        ) : null}
        <section className="border-b border-line px-5 py-4">
          <h3 className="mb-2 text-[13px] font-semibold text-muted">
            {say("Earlier history", "আগের ইতিহাস")}
          </h3>
          <ul className="flex flex-col gap-1 text-[13.5px] text-muted">
            <li>
              {say(`${mine ? "you" : item.requesterName} asked ${bnNumber(r.total)} ${plural(bnNumber(r.total), "time", "times")} this month: ${bnNumber(r.approved)} approved, ${bnNumber(r.rejected)} refused, ${bnNumber(r.pending)} waiting`, `${mine ? "আপনি" : item.requesterName} এ মাসে চেয়েছেন ${bnNumber(r.total)}টি: ${bnNumber(r.approved)}টি অনুমোদিত, ${bnNumber(r.rejected)}টি নাকচ, ${bnNumber(r.pending)}টি অপেক্ষায়`)}
            </li>
            {detail.history.length === 0 ? (
              <li>{say("Earlier requests for this student: none", "এই ছাত্রের আগের অনুরোধ: নেই")}</li>
            ) : (
              detail.history.map((h) => (
                <li key={h.id}>
                  {bnDate(h.at)}: {APPROVAL_KIND_NAMES[h.kind]} {taka(h.value)}{" "}
                  ·{" "}
                  <span
                    className={
                      h.status === "approved"
                        ? "text-ok"
                        : h.status === "rejected"
                          ? "text-bad"
                          : ""
                    }
                  >
                    {APPROVAL_STATUS[h.status].label}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

      {detail.thread.length > 0 ? (
        <section
          aria-label={say("Questions and answers", "প্রশ্ন ও উত্তর")}
          className="border-b border-line px-5 py-4"
        >
          <h3 className="mb-2 text-[13px] font-semibold text-muted">
            {say("Questions and answers", "প্রশ্ন ও উত্তর")}
          </h3>
          <ol className="flex flex-col gap-2">
            {detail.thread.map((m) => (
              <li
                key={m.id}
                className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.kind === "question" ? "self-start bg-accent-soft" : "self-end bg-ok-soft"}`}
              >
                <div className="text-xs text-muted">
                  {m.kind === "question" ? say("Question", "প্রশ্ন") : say("Answer", "উত্তর")} · {m.author} ·{" "}
                  {bnDateTime(m.at)}
                </div>
                {m.body}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <footer className="bg-page/60 px-5 py-4">
        {pending ? (
          mine ? (
            <div className="flex flex-col gap-3">
              {item.questionOpen ? (
                <MessageForm
                  action={answerApproval.bind(null, item.id, item.student.id)}
                  field="answer"
                  label={say("Answer the question", "প্রশ্নের উত্তর দিন")}
                  placeholder={say("For example: the papers are in and kept at the office", "যেমন: কাগজ জমা দিয়েছে, অফিসে রাখা আছে")}
                  submit={say("Send the answer", "উত্তর পাঠান")}
                />
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] text-muted">
                  {say("Someone else will approve your own request.", "নিজের অনুরোধ অন্য কেউ অনুমোদন করবেন।")}
                </span>
                <WithdrawButton
                  action={withdrawApproval.bind(null, item.id, item.student.id)}
                />
              </div>
            </div>
          ) : canDecide && isOwnReceipt(item, userId) ? (
            <p className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">{ownReceiptNote()}</p>
          ) : canDecide ? (
            <div className="flex flex-col gap-3">
              {item.questionOpen ? (
                <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
                  {say("Waiting for an answer to the question. You can also decide now without it.", "প্রশ্নের উত্তরের অপেক্ষায়। চাইলে উত্তর ছাড়াই এখন সিদ্ধান্ত দিতে পারেন।")}
                </p>
              ) : null}
              <div data-step-up className="contents">
                <DecideForm
                  inbox
                  action={decideApproval.bind(null, item.id, item.student.id)}
                  partialMax={
                    item.kind === "discount" || item.kind === "refund"
                      ? item.value
                      : undefined
                  }
                />
              </div>
              {!item.questionOpen ? (
                <details className="rounded-lg border border-line bg-card px-3 py-2">
                  <summary className="cursor-pointer text-sm font-semibold">
                    {say("Ask a question", "প্রশ্ন করুন")}
                  </summary>
                  <div className="mt-2">
                    <MessageForm
                      action={askApproval.bind(null, item.id, item.student.id)}
                      field="question"
                      label={say(`Ask ${item.requesterName}`, `${item.requesterName}-কে জিজ্ঞেস করুন`)}
                      placeholder={say("For example: have you seen the medical papers?", "যেমন: অসুস্থতার কাগজ দেখেছেন?")}
                      submit={say("Send the question", "প্রশ্ন পাঠান")}
                    />
                  </div>
                </details>
              ) : null}
            </div>
          ) : (
            <span className="text-[13px] text-muted">
              {say("Accounts or the super admin will approve.", "অনুমোদন দেবেন হিসাব বা সুপার অ্যাডমিন।")}
            </span>
          )
        ) : (
          <div className="text-sm">
            {item.status === "withdrawn" ? say("Withdrew it", "তুলে নিয়েছেন") : say("Decision", "সিদ্ধান্ত")}:{" "}
            <b>{item.deciderName}</b> ·{" "}
            {item.decidedAt ? bnDateTime(item.decidedAt) : "—"}
            {typeof item.approvedAmount === "number" ? (
              <div className="mt-1 text-ok">
                {say(`Approved ${taka(item.approvedAmount)} (asked for ${taka(item.value)})`, `অনুমোদিত ${taka(item.approvedAmount)} (চাওয়া হয়েছিল ${taka(item.value)})`)}
              </div>
            ) : null}
            {item.decisionNote ? (
              <div className="mt-1 text-muted">{say(`Note: ${item.decisionNote}`, `নোট: ${item.decisionNote}`)}</div>
            ) : null}
          </div>
        )}
        {nextHref && !pending ? (
          <Link href={`${nextHref}#open`} className={`${btn.secondary} mt-3`}>
            {say("Next request →", "পরের অনুরোধ →")}
          </Link>
        ) : null}
      </footer>
    </article>
  );
}
