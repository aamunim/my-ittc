"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { ruleKind, ruleValueText, suggestedAmount, type RuleValues } from "@/lib/discount-rules";
import { taka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";
import type { RuleState } from "../actions";

export function RuleForm({
  action,
  initial,
  heads,
}: {
  action: (prev: RuleState, formData: FormData) => Promise<RuleState>;
  initial: RuleValues;
  heads: { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = { ...initial, ...state?.values };
  const e = state?.errors ?? {};
  const key = useResponseKey(state);
  const [kind, setKind] = useState(ruleKind(v.kind));
  const [value, setValue] = useState(v.value);
  const n = parseAmount(value);
  return (
    <form key={key} action={formAction} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      {state?.message ? (
        <div className="sm:col-span-2">
          <Notice tone="bad">{state.message}</Notice>
        </div>
      ) : null}
      <Field label={say("Name", "নাম")} hint={say("This name goes in the reason for the discount; such as Sibling discount", "ডিসকাউন্টের কারণে এই নাম বসবে; যেমন ভাই-বোন ছাড়")} error={e.name}>
        <input name="name" defaultValue={v.name} required maxLength={60} className={inputClass} />
      </Field>
      <Field label={say("Order", "ক্রম")} hint={say("Which comes first in the list (smaller numbers first)", "তালিকায় কোনটা আগে (ছোট সংখ্যা আগে)")} error={e.sort_order}>
        <input name="sort_order" defaultValue={v.sort_order} inputMode="numeric" maxLength={5} className={inputClass} />
      </Field>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="pb-1.5 font-medium">{say("Kind of discount", "ছাড়ের ধরন")}</legend>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input
            type="radio"
            name="kind"
            value="percent"
            checked={kind === "percent"}
            onChange={() => setKind("percent")}
            className="size-4"
          />
          {say("Percentage (%)", "শতাংশ (%)")}
        </label>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input type="radio" name="kind" value="fixed" checked={kind === "fixed"} onChange={() => setKind("fixed")} className="size-4" />
          {say("Fixed amount", "নির্দিষ্ট টাকা")}
        </label>
        {e.kind ? <span className="text-sm text-bad">{e.kind}</span> : null}
      </fieldset>
      <Field
        label={kind === "percent" ? say("How many per cent", "কত শতাংশ") : say("How much", "কত টাকা")}
        hint={
          n !== null && (kind === "fixed" || n <= 100)
            ? say(`${ruleValueText(kind, n)}: with ৳10,000 due, the discount is ${taka(suggestedAmount({ kind, value: n }, 10000))}`, `${ruleValueText(kind, n)}: ৳১০,০০০ বাকি থাকলে ছাড় ${taka(suggestedAmount({ kind, value: n }, 10000))}`)
            : kind === "percent"
              ? say("1 to 100", "১ থেকে ১০০")
              : say("For example 2000", "যেমন ২০০০")
        }
        error={e.value}
      >
        <input
          name="value"
          value={value}
          onChange={(ev) => setValue(ev.target.value)}
          required
          inputMode="decimal"
          maxLength={14}
          className={inputClass}
        />
      </Field>
      <Field label={say("Where to take it off", "কোথা থেকে কমবে")} hint={say("If you choose a head, only the dues of that head go down", "একটি হেড বাছলে শুধু সেই হেডের বাকি থেকে কমবে")} error={e.fee_head_id}>
        <select name="fee_head_id" defaultValue={v.fee_head_id} className={inputClass}>
          <option value="">{say("From the whole balance", "পুরো বাকি থেকে")}</option>
          {heads.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-start gap-2 self-end pb-2 text-[15px]">
        <input type="checkbox" name="always_approve" defaultChecked={v.always_approve === "on"} className="mt-1 size-4" />
        <span>
          {say("Always send for approval", "সবসময় অনুমোদনে পাঠান")}
          <span className="block text-xs text-muted">{say("If not, approval is needed only above the usual limit.", "না দিলে স্বাভাবিক সীমার বেশি হলেই শুধু অনুমোদন লাগবে।")}</span>
        </span>
      </label>
      <div className="sm:col-span-2">
        <Field label={say("Note (optional)", "নোট (ঐচ্ছিক)")} hint={say("Who gets it and which papers are needed; shown only in this list", "কারা পাবে, কী কাগজ লাগবে; শুধু এই তালিকায় দেখায়")} error={e.note}>
          <input name="note" defaultValue={v.note} maxLength={200} className={inputClass} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
        <Link href="/fees?tab=rules" className={btn.secondary}>
          {say("Cancel", "বাতিল")}
        </Link>
      </div>
    </form>
  );
}
