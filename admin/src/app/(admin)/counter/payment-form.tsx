"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, inputClass } from "@/components/ui";
import { taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { parseAmount } from "@/lib/money";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import type { PaymentState } from "./actions";

const METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "card", "other"] as const;

export function PaymentForm({
  action,
  due,
  installments,
  requestId,
}: {
  action: (prev: PaymentState, formData: FormData) => Promise<PaymentState>;
  due: number;
  installments: { id: string; label: string }[];
  requestId: string;
}) {
  const [state, formAction] = useSafeAction<PaymentState>(action);
  const key = useResponseKey(state);
  return <Fields key={key} formAction={formAction} state={state} due={due} installments={installments} requestId={requestId} />;
}

function Fields({
  formAction,
  state,
  due,
  installments,
  requestId,
}: {
  formAction: (fd: FormData) => void;
  state: PaymentState;
  due: number;
  installments: { id: string; label: string }[];
  requestId: string;
}) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [amount, setAmount] = useState(v.amount ?? "");
  const [method, setMethod] = useState(v.method ?? "cash");
  // A changed form is a new request: only an unchanged resend may count as the same one.
  const [rid, setRid] = useState(v.request_id ?? requestId);
  const n = parseAmount(amount);
  const tooMuch = n !== null && n > due;

  return (
    <form action={formAction} onChange={() => setRid(newRequestId())} className="flex flex-col gap-4">
      <input type="hidden" name="request_id" value={rid} />
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <div className="grid gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
        <Field label="টাকা" error={e.amount ?? (tooMuch ? `বাকি ${taka(due)}, এর বেশি নেওয়া যায় না।` : undefined)}>
          <input
            name="amount"
            value={amount}
            onChange={(ev) => setAmount(ev.target.value)}
            inputMode="decimal"
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <fieldset className="flex flex-col gap-1.5 text-sm">
          <legend className="pb-1.5 font-medium">মাধ্যম</legend>
          <div className="flex flex-wrap gap-2">
            {METHODS.map((m) => (
              <label
                key={m}
                className={`flex h-11 cursor-pointer items-center rounded-full border px-4 text-[15px] ${
                  method === m ? "border-accent bg-accent text-white" : "border-field"
                }`}
              >
                <input
                  type="radio"
                  name="method"
                  value={m}
                  checked={method === m}
                  onChange={() => setMethod(m)}
                  className="sr-only"
                />
                {METHOD_NAMES[m]}
              </label>
            ))}
          </div>
          {e.method ? <span className="text-[13px] text-bad">{e.method}</span> : null}
        </fieldset>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={method === "cash" ? "রেফারেন্স (লাগবে না)" : "রেফারেন্স"}
          hint={method === "cash" ? undefined : "বিকাশ/নগদ/রকেটের TrxID, ব্যাংক স্লিপ বা কার্ডের নম্বর"}
          error={e.reference}
        >
          <input name="reference" defaultValue={v.reference ?? ""} maxLength={80} autoComplete="off" className={inputClass} />
        </Field>
        <Field label="কোথায় বসবে" error={e.installment_id}>
          <select name="installment_id" defaultValue={v.installment_id ?? ""} className={inputClass}>
            <option value="">আগে পুরনো বাকিতে</option>
            {installments.map((i) => (
              <option key={i.id} value={i.id}>
                {i.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="নোট (ঐচ্ছিক)">
        <input name="note" defaultValue={v.note ?? ""} maxLength={300} className={inputClass} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton disabled={n === null || tooMuch}>{n !== null && !tooMuch ? `${taka(n)} নিন ও রসিদ দিন` : "টাকা নিন"}</SubmitButton>
        <span className="text-sm text-muted">একই ফর্ম দুবার জমা পড়লেও টাকা একবারই নেওয়া হবে।</span>
      </div>
    </form>
  );
}
