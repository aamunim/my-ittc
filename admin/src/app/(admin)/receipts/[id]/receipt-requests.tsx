"use client";

import { useState } from "react";
import type { MoneyFormState } from "@/app/(admin)/fees/money-actions";
import { SubmitButton } from "@/components/submit-button";
import { Card, Field, Notice, btn, inputClass } from "@/components/ui";
import { REFUND_METHODS } from "@/lib/approvals";
import { taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { parseAmount } from "@/lib/money";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import { say } from "@/lib/say";

type Action = (prev: MoneyFormState, formData: FormData) => Promise<MoneyFormState>;

// The two request buttons on a receipt. Each opens its form below; neither changes anything
// until another accounts or super admin approves it. A super admin (direct) cancels at once.
export function ReceiptRequests({
  cancelAction,
  direct = false,
  refundAction,
  canCancel,
  cancelBlocked,
  refundable,
  defaultMethod,
  initial = null,
  service = false,
}: {
  cancelAction: Action;
  /** The cancel happens at once (a super admin), not as a request. */
  direct?: boolean;
  refundAction: Action | null;
  canCancel: boolean;
  cancelBlocked: string | null;
  refundable: number;
  defaultMethod: string;
  /** A form to open at once (from the scan popup). */
  initial?: "cancel" | "refund" | null;
  /** Money for services: outside the student's dues. */
  service?: boolean;
}) {
  const [open, setOpen] = useState<"cancel" | "refund" | null>(initial);
  return (
    <div className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        {refundAction ? (
          <button type="button" onClick={() => setOpen(open === "refund" ? null : "refund")} aria-expanded={open === "refund"} className={btn.secondary}>
            {say("Request for a refund", "ফেরতের অনুরোধ")}
          </button>
        ) : null}
        {canCancel ? (
          <button
            type="button"
            onClick={() => setOpen(open === "cancel" ? null : "cancel")}
            aria-expanded={open === "cancel"}
            className={`${btn.secondary} text-bad`}
          >
            {direct ? say("Cancel the receipt", "রসিদ বাতিল করুন") : say("Request to cancel", "বাতিলের অনুরোধ")}
          </button>
        ) : null}
      </div>
      {open === "refund" && refundAction ? (
        <RefundForm action={refundAction} refundable={refundable} defaultMethod={defaultMethod} service={service} onClose={() => setOpen(null)} />
      ) : null}
      {open === "cancel" ? (
        cancelBlocked ? (
          <Notice tone="warn">{cancelBlocked}</Notice>
        ) : (
          <CancelForm action={cancelAction} direct={direct} service={service} onClose={() => setOpen(null)} />
        )
      ) : null}
    </div>
  );
}

function CancelForm({ action, direct, service, onClose }: { action: Action; direct: boolean; service: boolean; onClose: () => void }) {
  const [state, formAction] = useSafeAction<MoneyFormState>(action);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const [rid, setRid] = useState(() => v.request_id ?? newRequestId());
  return (
    <Card className="p-4">
      <form key={key} action={formAction} onChange={() => setRid(newRequestId())} className="flex max-w-xl flex-col gap-3">
        <input type="hidden" name="request_id" value={rid} />
        {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
        <Field label={say("Why cancel it", "কেন বাতিল")} hint={say("For example: made in the wrong student's name", "যেমন: ভুল স্টুডেন্টের নামে কাটা হয়েছে")} error={state?.errors?.reason}>
          <input name="reason" defaultValue={v.reason ?? ""} maxLength={300} className={inputClass} />
        </Field>
        <p className="text-sm text-muted">
          {say(`${direct ? "Right now" : "Once approved"} the receipt is marked “বাতিল”, ${service ? "the student's dues do not change" : "its money is due again"}, and the QR check also shows it as cancelled.${direct ? " Requests waiting to cancel or refund this receipt are closed too. This cannot be undone." : ""}`, `${direct ? "এখনই" : "অনুমোদন হলে"} রসিদে “বাতিল” ছাপ পড়বে, ${service ? "স্টুডেন্টের বাকি বদলাবে না" : "এর টাকা আবার বাকিতে যোগ হবে"}, আর QR যাচাইয়েও বাতিল দেখাবে।${direct ? " এই রসিদের অপেক্ষায় থাকা বাতিল বা ফেরতের অনুরোধও বন্ধ হবে। এটা ফেরানো যায় না।" : ""}`)}
        </p>
        <div className="flex flex-wrap gap-2">
          {direct ? (
            <SubmitButton className={`${btn.primary} bg-bad! hover:opacity-90`} pendingText={say("Cancelling…", "বাতিল হচ্ছে…")}>
              {say("Cancel it now", "এখনই বাতিল করুন")}
            </SubmitButton>
          ) : (
            <SubmitButton>{say("Send for approval", "অনুমোদনে পাঠান")}</SubmitButton>
          )}
          <button type="button" onClick={onClose} className={btn.secondary}>
            {say("Leave it", "থাক")}
          </button>
        </div>
      </form>
    </Card>
  );
}

function RefundForm({
  action,
  refundable,
  defaultMethod,
  service,
  onClose,
}: {
  action: Action;
  refundable: number;
  defaultMethod: string;
  service: boolean;
  onClose: () => void;
}) {
  const [state, formAction] = useSafeAction<MoneyFormState>(action);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [rid, setRid] = useState(() => v.request_id ?? newRequestId());
  const [amount, setAmount] = useState(v.amount ?? "");
  const n = parseAmount(amount);
  const over = n !== null && n > refundable;
  return (
    <Card className="p-4">
      <form key={key} action={formAction} onChange={() => setRid(newRequestId())} className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <input type="hidden" name="request_id" value={rid} />
        {state?.message ? (
          <div className="sm:col-span-2">
            <Notice tone="bad">{state.message}</Notice>
          </div>
        ) : null}
        <Field label={say("Amount to refund", "ফেরতের টাকা")} hint={say(`At most ${taka(refundable)}`, `সর্বোচ্চ ${taka(refundable)}`)} error={e.amount ?? (over ? say("No more than this can be refunded.", "এর বেশি ফেরত দেওয়া যায় না।") : undefined)}>
          <input name="amount" value={amount} onChange={(ev) => setAmount(ev.target.value)} inputMode="decimal" maxLength={14} className={inputClass} />
        </Field>
        <Field label={say("How to refund it", "কীভাবে ফেরত")} error={e.method}>
          <select name="method" defaultValue={v.method ?? defaultMethod} className={inputClass}>
            {REFUND_METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_NAMES[m]}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label={say("Why refund it", "কেন ফেরত")} hint={say("For example: too much was taken by mistake", "যেমন: ভুলে বেশি নেওয়া হয়েছে")} error={e.reason}>
            <input name="reason" defaultValue={v.reason ?? ""} maxLength={300} className={inputClass} />
          </Field>
        </div>
        <p className="text-sm text-muted sm:col-span-2">
          {service
            ? say("Once approved, a separate refund receipt is made. The student's dues do not change.", "অনুমোদন হলে ফেরতের আলাদা রসিদ তৈরি হবে। স্টুডেন্টের বাকি বদলাবে না।")
            : say("Once approved, a separate refund receipt is made, and the refunded amount is due from the student again.", "অনুমোদন হলে ফেরতের আলাদা রসিদ তৈরি হবে, আর ফেরতের টাকা স্টুডেন্টের বাকিতে আবার যোগ হবে।")}
        </p>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <SubmitButton disabled={over}>{say("Send for approval", "অনুমোদনে পাঠান")}</SubmitButton>
          <button type="button" onClick={onClose} className={btn.secondary}>
            {say("Leave it", "থাক")}
          </button>
        </div>
      </form>
    </Card>
  );
}
