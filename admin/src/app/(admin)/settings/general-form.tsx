"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, inputClass } from "@/components/ui";
import type { GeneralSettings } from "@/lib/general-settings";
import { type GeneralState, saveGeneral } from "./general-actions";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

export function GeneralForm({ initial }: { initial: GeneralSettings }) {
  const [state, formAction] = useActionState<GeneralState, FormData>(saveGeneral, undefined);
  const e = state?.errors ?? {};

  // React resets a form after its action; what was typed or ticked stays instead.
  return (
    <form action={formAction} onReset={(ev) => ev.preventDefault()} className="flex max-w-xl flex-col gap-4">
      <Field
        label={say("A discount needs a second person's approval when it is more than (৳)", "ডিসকাউন্টে দ্বিতীয় জনের অনুমোদন লাগবে, যদি পরিমাণ এর বেশি হয় (৳)")}
        hint={say("Discounts given to the student without approval in the last 30 days are added in. With 0, every discount needs approval. The same rule holds for the super admin.", "গত ৩০ দিনে এই ছাত্রকে অনুমোদন ছাড়া যত ছাড় দেওয়া হয়েছে, তা যোগ করে হিসাব হয়। ০ দিলে প্রতিটা ছাড়েই অনুমোদন লাগবে। সুপার অ্যাডমিনের ক্ষেত্রেও একই নিয়ম।")}
        error={e.threshold}
      >
        <input name="threshold" inputMode="decimal" defaultValue={String(initial.discount_approval_threshold)} className={`${inputClass} max-w-48`} />
      </Field>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">{say("Online payment", "অনলাইন পেমেন্ট")}</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="partial" defaultChecked={initial.partial_payment_enabled} className="mt-1" />
          <span>
            {say("Students can pay a part online", "ছাত্ররা অনলাইনে আংশিক টাকা দিতে পারবে")}
            <span className="block text-[13px] text-muted">{say("When off, they must pay the whole balance or one whole instalment. Part payments always work at the counter.", "বন্ধ থাকলে পুরো বাকি বা একটা পুরো কিস্তি দিতে হবে। কাউন্টারে আংশিক পেমেন্ট সবসময় চলবে।")}</span>
          </span>
        </label>
      </fieldset>
      <p className="rounded-xl border border-line p-3 text-sm text-muted">
        {say("Late fees are now ", "বিলম্ব ফি এখন ")}
        <Link href="/fees?tab=late" className="text-accent underline">
          {say("Fee setup → Late fees", "ফি সেটআপ → বিলম্ব ফি")}
        </Link>{say(" tab: the rule, the second step, who is left out, and what will be added tonight.", " ট্যাবে: নিয়ম, দ্বিতীয় ধাপ, কারা বাদ যাবে আর আজ রাতে কী বসবে।")}
      </p>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>{say("Saved.", "সেভ হয়েছে।")}</SuccessNotice> : null}
      <div>
        <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
      </div>
    </form>
  );
}
