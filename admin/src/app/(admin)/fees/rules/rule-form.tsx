"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { ruleKind, ruleValueText, suggestedAmount, type RuleValues } from "@/lib/discount-rules";
import { taka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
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
  const [kind, setKind] = useState(ruleKind(v.kind));
  const [value, setValue] = useState(v.value);
  const n = parseAmount(value);
  return (
    <form action={formAction} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      {state?.message ? (
        <div className="sm:col-span-2">
          <Notice tone="bad">{state.message}</Notice>
        </div>
      ) : null}
      <Field label="নাম" hint="ডিসকাউন্টের কারণে এই নাম বসবে; যেমন ভাই-বোন ছাড়" error={e.name}>
        <input name="name" defaultValue={v.name} required maxLength={60} className={inputClass} />
      </Field>
      <Field label="ক্রম" hint="তালিকায় কোনটা আগে (ছোট সংখ্যা আগে)" error={e.sort_order}>
        <input name="sort_order" defaultValue={v.sort_order} inputMode="numeric" maxLength={5} className={inputClass} />
      </Field>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="pb-1.5 font-medium">ছাড়ের ধরন</legend>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input
            type="radio"
            name="kind"
            value="percent"
            checked={kind === "percent"}
            onChange={() => setKind("percent")}
            className="size-4"
          />
          শতাংশ (%)
        </label>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input type="radio" name="kind" value="fixed" checked={kind === "fixed"} onChange={() => setKind("fixed")} className="size-4" />
          নির্দিষ্ট টাকা
        </label>
        {e.kind ? <span className="text-sm text-bad">{e.kind}</span> : null}
      </fieldset>
      <Field
        label={kind === "percent" ? "কত শতাংশ" : "কত টাকা"}
        hint={
          n !== null && (kind === "fixed" || n <= 100)
            ? `${ruleValueText(kind, n)}: ৳১০,০০০ বাকি থাকলে ছাড় ${taka(suggestedAmount({ kind, value: n }, 10000))}`
            : kind === "percent"
              ? "১ থেকে ১০০"
              : "যেমন ২০০০"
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
      <Field label="কোথা থেকে কমবে" hint="একটি হেড বাছলে শুধু সেই হেডের বাকি থেকে কমবে" error={e.fee_head_id}>
        <select name="fee_head_id" defaultValue={v.fee_head_id} className={inputClass}>
          <option value="">পুরো বাকি থেকে</option>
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
          সবসময় অনুমোদনে পাঠান
          <span className="block text-xs text-muted">না দিলে স্বাভাবিক সীমার বেশি হলেই শুধু অনুমোদন লাগবে।</span>
        </span>
      </label>
      <div className="sm:col-span-2">
        <Field label="নোট (ঐচ্ছিক)" hint="কারা পাবে, কী কাগজ লাগবে; শুধু এই তালিকায় দেখায়" error={e.note}>
          <input name="note" defaultValue={v.note} maxLength={200} className={inputClass} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <SubmitButton>সেভ করুন</SubmitButton>
        <Link href="/fees?tab=rules" className={btn.secondary}>
          বাতিল
        </Link>
      </div>
    </form>
  );
}
