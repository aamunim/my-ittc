import Link from "next/link";
import { isOwnReceipt, waitText, waitTone } from "@/lib/approval-inbox";
import { APPROVAL_STATUS } from "@/lib/approvals";
import { taka } from "@/lib/format";
import { APPROVAL_KIND_NAMES } from "@/lib/labels";
import { say } from "@/lib/say";
import type { ApprovalItem } from "./load";

export const KIND_LOOK = {
  discount: { mark: "%", cls: "bg-accent-soft text-accent" },
  refund: { mark: "↩", cls: "bg-warn-soft text-warn" },
  cancel_receipt: { mark: "✕", cls: "bg-bad-soft text-bad" },
  reverse_entry: { mark: "⇄", cls: "bg-page text-muted" },
  student_plan: { mark: "৳", cls: "bg-accent-soft text-accent" },
  service_price: { mark: "↓", cls: "bg-warn-soft text-warn" },
} as const;

const WAIT_CLS = {
  new: "bg-page text-muted",
  mid: "bg-warn-soft text-warn",
  old: "bg-bad-soft text-bad",
} as const;

// The queue: one row per request, the open one marked.
export function InboxList({
  items,
  openId,
  href,
  userId,
  canDecide,
}: {
  items: ApprovalItem[];
  openId: string | null;
  href: (id: string) => string;
  userId: string;
  canDecide: boolean;
}) {
  const now = new Date();
  return (
    <ul aria-label={say("List of requests", "অনুরোধের তালিকা")} className="overflow-hidden rounded-2xl border border-line bg-card">
      {items.map((i) => {
        const look = KIND_LOOK[i.kind];
        const pending = i.status === "pending";
        const st = APPROVAL_STATUS[i.status];
        return (
          <li key={i.id} className="flex border-b border-line last:border-b-0">
            {canDecide && pending && i.requestedBy !== userId && !isOwnReceipt(i, userId) && !i.questionOpen && i.flags.length === 0 ? (
              <label className="flex items-center pl-3">
                <input type="checkbox" data-approve value={i.id} aria-label={say(`Select the request of ${i.student.name}`, `${i.student.name}-এর অনুরোধ বাছাই`)} className="size-4" />
              </label>
            ) : null}
            <Link
              href={`${href(i.id)}#open`}
              aria-current={i.id === openId ? "true" : undefined}
              className="relative grid min-w-0 flex-1 grid-cols-[36px_minmax(0,1fr)_auto] gap-2.5 px-3.5 py-3 hover:bg-page aria-[current=true]:bg-accent-soft aria-[current=true]:before:absolute aria-[current=true]:before:inset-y-0 aria-[current=true]:before:left-0 aria-[current=true]:before:w-1 aria-[current=true]:before:bg-accent"
            >
              <span aria-hidden className={`grid size-9 place-items-center rounded-lg text-base font-bold ${look.cls}`}>
                {look.mark}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">
                  {APPROVAL_KIND_NAMES[i.kind]}
                  {i.flags.length > 0 ? (
                    <span title={say("Has a warning", "সতর্কতা আছে")} className="ml-1.5 inline-block size-2 rounded-full bg-bad align-middle">
                      <span className="sr-only">{say("Has a warning", "সতর্কতা আছে")}</span>
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-[13px] text-muted">
                  {i.student.name} · {i.receipt && i.kind === "cancel_receipt" ? i.receipt.no : i.student.code}
                  {i.detail ? ` · ${i.detail}` : ""}
                </span>
                {i.questionOpen ? (
                  <span className="mt-1 mr-1 inline-block rounded-full bg-accent-soft px-2 text-xs text-accent">
                    {i.requestedBy === userId ? say("Answer it", "উত্তর দিন") : say("Question sent", "প্রশ্ন পাঠানো হয়েছে")}
                  </span>
                ) : null}
                {typeof i.approvedAmount === "number" ? (
                  <span className="mt-1 mr-1 inline-block rounded-full bg-ok-soft px-2 text-xs text-ok">{say("Approved for less", "কম অঙ্কে অনুমোদিত")}</span>
                ) : null}
                {pending ? (
                  <span className={`mt-1 inline-block rounded-full px-2 text-xs ${WAIT_CLS[waitTone(i.requestedAt, now)]}`}>
                    {say(`Waiting ${waitText(i.requestedAt, now)}`, `${waitText(i.requestedAt, now)} অপেক্ষায়`)}
                  </span>
                ) : (
                  <span
                    className={`mt-1 inline-block rounded-full px-2 text-xs ${WAIT_CLS[st.tone === "bad" ? "old" : st.tone === "ok" ? "new" : "mid"]}`}
                  >
                    {st.label}
                  </span>
                )}
              </span>
              <span className="text-right font-bold">{taka(typeof i.approvedAmount === "number" ? i.approvedAmount : i.value)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
