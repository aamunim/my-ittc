import Link from "next/link";
import { Badge, Card, btn } from "@/components/ui";
import { ownReceiptNote, isOwnReceipt } from "@/lib/approval-inbox";
import { APPROVAL_STATUS } from "@/lib/approvals";
import { bnDateTime, taka } from "@/lib/format";
import { APPROVAL_KIND_NAMES } from "@/lib/labels";
import { say } from "@/lib/say";
import { decideApproval, withdrawApproval } from "./actions";
import { DecideForm, WithdrawButton } from "./approval-buttons";
import type { ApprovalItem } from "./load";

const KIND_TONE = {
  discount: "accent",
  refund: "warn",
  cancel_receipt: "bad",
  reverse_entry: "neutral",
  student_plan: "accent",
  service_price: "warn",
} as const;

// One request. Buttons follow who is looking: the person who asked may take it back, another
// accounts or super admin may decide it, everyone else only reads.
export function ApprovalCard({
  item,
  userId,
  canDecide,
  showStudent = true,
}: {
  item: ApprovalItem;
  userId: string;
  canDecide: boolean;
  showStudent?: boolean;
}) {
  const mine = item.requestedBy === userId;
  const pending = item.status === "pending";
  const st = APPROVAL_STATUS[item.status];
  return (
    <Card className="grid gap-3 p-4 sm:grid-cols-[1fr_auto]">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={KIND_TONE[item.kind]}>
            {APPROVAL_KIND_NAMES[item.kind]}
          </Badge>
          {item.amount !== null ? (
            <span className="text-[17px] font-semibold">
              {taka(item.amount)}
            </span>
          ) : null}
          {item.receipt ? (
            <Link href={`/receipts/${item.receipt.id}`} className={btn.link}>
              {item.receipt.no}
            </Link>
          ) : null}
          {item.kind === "cancel_receipt" && item.receipt ? (
            <span className="text-muted">· {taka(item.receipt.amount)}</span>
          ) : null}
          {!pending ? <Badge tone={st.tone}>{st.label}</Badge> : null}
        </div>
        {showStudent ? (
          <div className="text-[15px]">
            <Link href={`/students/${item.student.id}`} className={btn.link}>
              {item.student.name}
            </Link>{" "}
            <span className="font-mono text-[13px] text-muted">
              {item.student.code}
            </span>
            {item.detail ? (
              <span className="text-muted"> · {item.detail}</span>
            ) : null}
          </div>
        ) : item.detail ? (
          <div className="text-[15px] text-muted">{item.detail}</div>
        ) : null}
        <div className="text-sm">{say(`Reason: ${item.reason}`, `কারণ: ${item.reason}`)}</div>
        <div className="text-[13px] text-muted">
          {say(`Request: ${mine ? "you" : item.requesterName} · ${bnDateTime(item.requestedAt)}${pending && item.balance !== null
            ? ` · due now ${taka(item.balance)}`
            : ""}`, `অনুরোধ: ${mine ? "আপনি" : item.requesterName} · ${bnDateTime(item.requestedAt)}${pending && item.balance !== null
            ? ` · এখন বাকি ${taka(item.balance)}`
            : ""}`)}
        </div>
        {!pending && item.decidedAt ? (
          <div className="text-[13px] text-muted">
            {item.status === "withdrawn" ? say("Withdrew it", "তুলে নিয়েছেন") : say("Decision", "সিদ্ধান্ত")}:{" "}
            {item.deciderName} · {bnDateTime(item.decidedAt)}
            {item.decisionNote ? say(` · Note: ${item.decisionNote}`, ` · নোট: ${item.decisionNote}`) : ""}
          </div>
        ) : null}
      </div>
      {pending ? (
        <div className="flex flex-col items-stretch gap-1 sm:w-72 sm:items-end">
          {mine ? (
            <>
              <WithdrawButton
                action={withdrawApproval.bind(null, item.id, item.student.id)}
              />
              {canDecide ? (
                <span className="text-[13px] text-muted">
                  {say("Someone else will approve your own request.", "নিজের অনুরোধ অন্য কেউ অনুমোদন করবেন।")}
                </span>
              ) : null}
            </>
          ) : canDecide && isOwnReceipt(item, userId) ? (
            <span className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">{ownReceiptNote()}</span>
          ) : canDecide ? (
            <div data-step-up className="contents">
              <DecideForm
                action={decideApproval.bind(null, item.id, item.student.id)}
              />
            </div>
          ) : (
            <span className="text-[13px] text-muted">
              {say("Accounts or the super admin will approve.", "অনুমোদন দেবেন হিসাব বা সুপার অ্যাডমিন।")}
            </span>
          )}
        </div>
      ) : null}
    </Card>
  );
}
