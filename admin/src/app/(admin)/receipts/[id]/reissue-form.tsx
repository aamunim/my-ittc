"use client";

import { useState } from "react";
import type { MoneyFormState } from "@/app/(admin)/fees/money-actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { METHOD_NAMES } from "@/lib/labels";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import { say } from "@/lib/say";

type Action = (prev: MoneyFormState, formData: FormData) => Promise<MoneyFormState>;

const METHODS = Object.keys(METHOD_NAMES).filter((m) => m !== "online") as (keyof typeof METHOD_NAMES)[];

// Correct a wrong receipt the accountant's way: the wrong one stays (cancelled, with its number),
// and the right one is issued with the next number, linked to it. Filled in from the wrong one.
export function ReissueForm({
  action,
  needsCancel,
  receiptNo,
  initial,
}: {
  action: Action;
  /** The receipt is still live: it is cancelled in the same step (super admin). */
  needsCancel: boolean;
  receiptNo: string;
  initial: { studentCode: string; amount: string; method: string; reference: string };
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useSafeAction<MoneyFormState>(action);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [rid, setRid] = useState(() => v.request_id ?? newRequestId());
  const [method, setMethod] = useState(v.method ?? (initial.method === "online" ? "cash" : initial.method));

  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => setOpen(true)} className={btn.secondary}>
          {needsCancel ? say("Cancel it and give a new receipt", "বাতিল করে নতুন রসিদ দিন") : say("Give the right receipt", "সঠিক রসিদ দিন")}
        </button>
        <p className="text-[12.5px] text-muted">
          {needsCancel
            ? say("For a receipt with the wrong student, amount or method. The old one is cancelled and stays with its number; the right one gets the next number.", "ভুল স্টুডেন্ট, ভুল অঙ্ক বা ভুল মাধ্যমে কাটা হলে। পুরনো রসিদ বাতিল হয়ে নম্বরসহ থেকে যাবে, সঠিকটি পরের নম্বরে কাটা হবে।")
            : say(`${receiptNo} is cancelled. Give a new receipt with the right student or amount and the next number; the two receipts stay linked.`, `${receiptNo} বাতিল হয়েছে। সঠিক স্টুডেন্ট বা অঙ্কে পরের নম্বরে নতুন রসিদ দিন; দুটো রসিদ একে অপরের সাথে জোড়া থাকবে।`)}
        </p>
      </div>
    );
  }

  return (
    <form key={key} action={formAction} onChange={() => setRid(newRequestId())} className="flex flex-col gap-3">
      <input type="hidden" name="request_id" value={rid} />
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {needsCancel ? (
        <Field label={say(`What was wrong in ${receiptNo}`, `${receiptNo}-এ কী ভুল ছিল`)} hint={say("For example: made in the wrong student's name", "যেমন: ভুল স্টুডেন্টের নামে কাটা")} error={e.reason}>
          <input name="reason" defaultValue={v.reason ?? ""} maxLength={300} className={inputClass} />
        </Field>
      ) : null}
      <Field label={say("ID of the right student", "সঠিক স্টুডেন্টের ID")} error={e.student_code}>
        <input
          name="student_code"
          defaultValue={v.student_code ?? initial.studentCode}
          autoComplete="off"
          spellCheck={false}
          className={`${inputClass} font-mono`}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={say("The right amount", "সঠিক অঙ্ক")} error={e.amount}>
          <input name="amount" defaultValue={v.amount ?? initial.amount} inputMode="decimal" maxLength={14} className={inputClass} />
        </Field>
        <Field label={say("Method", "মাধ্যম")} error={e.method}>
          <select name="method" value={method} onChange={(ev) => setMethod(ev.target.value)} className={inputClass}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_NAMES[m]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {method !== "cash" && method !== "other" ? (
        <Field label={say("Transaction number (TrxID)", "লেনদেন নম্বর (TrxID)")} error={e.reference}>
          <input name="reference" defaultValue={v.reference ?? initial.reference} maxLength={80} className={inputClass} />
        </Field>
      ) : null}
      <Field label={say("Note (optional)", "নোট (ঐচ্ছিক)")}>
        <input name="note" defaultValue={v.note ?? ""} maxLength={300} className={inputClass} />
      </Field>
      <p className="text-[13px] text-muted">
        {say(`${needsCancel ? `${receiptNo} is cancelled right now, and ` : ""}the new receipt gets the next number. It will say “${receiptNo}-এর বদলে”.${needsCancel ? " This cannot be undone." : ""}`, `${needsCancel ? `${receiptNo} এখনই বাতিল হবে, আর ` : ""}নতুন রসিদ পরের নম্বরে কাটা হবে। নতুনটায় লেখা থাকবে “${receiptNo}-এর বদলে”।${needsCancel ? " এটা ফেরানো যায় না।" : ""}`)}
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText={say("Making the receipt…", "রসিদ হচ্ছে…")}>{needsCancel ? say("Cancel it and give a new receipt", "বাতিল করে নতুন রসিদ দিন") : say("Give the right receipt", "সঠিক রসিদ দিন")}</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={btn.secondary}>
          {say("Leave it", "থাক")}
        </button>
      </div>
    </form>
  );
}
