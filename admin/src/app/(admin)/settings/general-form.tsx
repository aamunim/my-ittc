"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, inputClass } from "@/components/ui";
import { type GeneralSettings, prefixExample } from "@/lib/general-settings";
import { type GeneralState, saveGeneral } from "./general-actions";
import { SuccessNotice } from "@/components/toast";

export function GeneralForm({ initial, year }: { initial: GeneralSettings; year: number }) {
  const [state, formAction] = useActionState<GeneralState, FormData>(saveGeneral, undefined);
  const [prefix, setPrefix] = useState(initial.receipt_prefix);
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
      <p className="rounded-xl border border-line p-3 text-sm text-muted">
        বিলম্ব ফি এখন{" "}
        <Link href="/fees?tab=late" className="text-accent underline">
          ফি সেটআপ → বিলম্ব ফি
        </Link>{" "}
        ট্যাবে: নিয়ম, দ্বিতীয় ধাপ, কারা বাদ যাবে আর আজ রাতে কী বসবে।
      </p>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>সেভ হয়েছে।</SuccessNotice> : null}
      <div>
        <SubmitButton>সেভ করুন</SubmitButton>
      </div>
    </form>
  );
}
