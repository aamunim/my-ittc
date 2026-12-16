"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, inputClass } from "@/components/ui";
import { bnDate } from "@/lib/format";
import { type GeneralSettings, lateFeeExample, prefixExample } from "@/lib/general-settings";
import { type GeneralState, saveGeneral } from "./general-actions";

export function GeneralForm({ initial, year, today, lateSince }: { initial: GeneralSettings; year: number; today: string; lateSince: string | null }) {
  const [state, formAction] = useActionState<GeneralState, FormData>(saveGeneral, undefined);
  const [prefix, setPrefix] = useState(initial.receipt_prefix);
  const [lateOn, setLateOn] = useState(initial.late_fee_enabled);
  const [lateDays, setLateDays] = useState(String(initial.late_fee_grace_days));
  const days = Number(lateDays.replace(/[০-৯]/g, (x) => String("০১২৩৪৫৬৭৮৯".indexOf(x)))) || 0;
  const e = state?.errors ?? {};
  const typed = prefix.trim().toUpperCase();

  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4">
      <Field
        label="ডিসকাউন্টে দ্বিতীয় জনের অনুমোদন লাগবে, যদি পরিমাণ এর বেশি হয় (৳)"
        hint="গত ৩০ দিনে এই ছাত্রকে অনুমোদন ছাড়া যত ছাড় দেওয়া হয়েছে, তা যোগ করে হিসাব হয়। ০ দিলে প্রতিটা ছাড়েই অনুমোদন লাগবে। সুপার অ্যাডমিনের ক্ষেত্রেও একই নিয়ম।"
        error={e.threshold}
      >
        <input name="threshold" inputMode="decimal" defaultValue={String(initial.discount_approval_threshold)} className={`${inputClass} max-w-48`} />
      </Field>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">অনলাইন পেমেন্ট</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="partial" defaultChecked={initial.partial_payment_enabled} className="mt-1" />
          <span>
            ছাত্ররা অনলাইনে আংশিক টাকা দিতে পারবে
            <span className="block text-[13px] text-muted">বন্ধ থাকলে পুরো বাকি বা একটা পুরো কিস্তি দিতে হবে। কাউন্টারে আংশিক পেমেন্ট সবসময় চলবে।</span>
          </span>
        </label>
      </fieldset>
      <Field
        label="রসিদ নম্বরের শুরু"
        hint={`উদাহরণ: ${prefixExample(typed, year)} · শুধু ইংরেজি অক্ষর আর সংখ্যা, ১২টা পর্যন্ত।`}
        error={e.prefix}
      >
        <input name="prefix" value={prefix} onChange={(ev) => setPrefix(ev.target.value)} maxLength={12} autoComplete="off" spellCheck={false} className={`${inputClass} max-w-48 font-mono uppercase`} />
      </Field>
      {typed !== initial.receipt_prefix ? (
        <Notice tone="warn">বদলালে নতুন রসিদের নম্বর আবার ০০০০০১ থেকে শুরু হবে ({prefixExample(typed, year)})। পুরোনো রসিদের নম্বর বদলাবে না।</Notice>
      ) : null}
      <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-medium">বিলম্ব ফি</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="late_on" checked={lateOn} onChange={(ev) => setLateOn(ev.target.checked)} />
          বিলম্ব ফি চালু
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="পরিমাণ (প্রতি কিস্তিতে একবার, ৳)" error={e.lateAmount}>
            <input name="late_amount" inputMode="decimal" defaultValue={initial.late_fee_amount ? String(initial.late_fee_amount) : ""} className={inputClass} />
          </Field>
          <Field label="শেষ তারিখের কত দিন পরে" error={e.lateDays}>
            <input name="late_days" inputMode="numeric" value={lateDays} onChange={(ev) => setLateDays(ev.target.value)} className={inputClass} />
          </Field>
        </div>
        <p className="text-[13px] text-muted">
          উদাহরণ: {bnDate(today)} তারিখের কিস্তি {bnDate(lateFeeExample(today, days))} রাতেও বাকি থাকলে ফি যোগ হবে। প্রতিদিন রাত ১টায় নিজে থেকে চলে।
          চলমান ছাত্রদের কিস্তিতেই শুধু বসে, ইমপোর্টের “পূর্বের হিসাব”-এ বসে না। মাফ করতে খাতার লাইনটা বাতিল করুন।
        </p>
        {lateOn && initial.late_fee_enabled && lateSince ? (
          <p className="text-[13px] text-muted">চালু আছে {bnDate(lateSince)} থেকে। এর পরে যেসব কিস্তির শেষ তারিখ, শুধু সেগুলোতে ফি বসবে।</p>
        ) : lateOn && !initial.late_fee_enabled ? (
          <Notice tone="warn">সেভ করলে আজ থেকে চালু হবে। আজ বা তার পরে যেসব কিস্তির শেষ তারিখ, শুধু সেগুলোতে ফি বসবে। আগের বকেয়াতে বসবে না।</Notice>
        ) : null}
      </fieldset>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <Notice tone="ok">সেভ হয়েছে।</Notice> : null}
      <div>
        <SubmitButton>সেভ করুন</SubmitButton>
      </div>
    </form>
  );
}
