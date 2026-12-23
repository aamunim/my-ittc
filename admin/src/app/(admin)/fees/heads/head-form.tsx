"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { say } from "@/lib/say";
import type { HeadState } from "../actions";

type Values = { name_bn: string; name_en: string; code: string; sort_order: string; default_amount: string };

// New head: code can be given. Existing head: the code is shown, never sent.
export function HeadForm({
  action,
  initial,
  isNew,
}: {
  action: (prev: HeadState, formData: FormData) => Promise<HeadState>;
  initial: Values;
  isNew: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // An existing head's code is never sent back, so it always comes from the page.
  const v = { ...initial, ...state?.values, ...(isNew ? {} : { code: initial.code }) };
  const e = state?.errors ?? {};
  return (
    <form action={formAction} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      {state?.message ? (
        <div className="sm:col-span-2">
          <Notice tone="bad">{state.message}</Notice>
        </div>
      ) : null}
      <Field label={say("Name (Bangla)", "নাম (বাংলা)")} hint={say("Shown on receipts and in the app, such as ল্যাব ফি", "রসিদ আর অ্যাপে দেখায়, যেমন ল্যাব ফি")} error={e.name_bn}>
        <input name="name_bn" defaultValue={v.name_bn} required maxLength={60} className={inputClass} />
      </Field>
      <Field label={say("Name (English)", "নাম (ইংরেজি)")} hint={say("For example Lab fee", "যেমন Lab fee")} error={e.name_en}>
        <input name="name_en" defaultValue={v.name_en} required maxLength={60} className={inputClass} />
      </Field>
      {isNew ? (
        <Field label={say("Code", "কোড")} hint={say("Cannot be changed once given; such as LAB_FEE", "একবার দিলে আর বদলায় না; যেমন LAB_FEE")} error={e.code}>
          <input name="code" defaultValue={v.code} required maxLength={32} className={`${inputClass} font-mono uppercase`} />
        </Field>
      ) : (
        <Field label={say("Code", "কোড")} hint={say("The code cannot be changed", "কোড বদলানো যায় না")}>
          <input value={v.code} readOnly disabled className={`${inputClass} bg-page font-mono`} />
        </Field>
      )}
      <Field label={say("Order", "ক্রম")} hint={say("Which comes first in lists and on receipts (smaller numbers first)", "তালিকা আর রসিদে কোনটা আগে দেখাবে (ছোট সংখ্যা আগে)")} error={e.sort_order}>
        <input name="sort_order" defaultValue={v.sort_order} inputMode="numeric" maxLength={5} className={inputClass} />
      </Field>
      <Field
        label={say("Usual amount (optional)", "স্বাভাবিক টাকা (ঐচ্ছিক)")}
        hint={say("Filled in by itself when you choose this head for a charge; you can change it", "চার্জ দেওয়ার সময় এই হেড বাছলে টাকার ঘরে আপনা থেকে বসবে; বদলানো যায়")}
        error={e.default_amount}
      >
        <input name="default_amount" defaultValue={v.default_amount} inputMode="decimal" maxLength={14} className={inputClass} />
      </Field>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
        <Link href="/fees?tab=heads" className={btn.secondary}>
          {say("Cancel", "বাতিল")}
        </Link>
      </div>
    </form>
  );
}
