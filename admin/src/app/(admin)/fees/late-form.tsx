"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, inputClass } from "@/components/ui";
import { bnDate } from "@/lib/format";
import { type LateFeeSettings, lateFeeExample } from "@/lib/late-fee";
import { toAsciiDigits } from "@/lib/money";
import { saveLateFee, type LateFeeState } from "./actions";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";

function days(v: string): number {
  return Number(toAsciiDigits(v)) || 0;
}

export function LateFeeForm({ initial, since, today }: { initial: LateFeeSettings; since: string | null; today: string }) {
  const [state, formAction] = useActionState<LateFeeState, FormData>(saveLateFee, undefined);
  const [on, setOn] = useState(initial.late_fee_enabled);
  const [graceDays, setGraceDays] = useState(String(initial.late_fee_grace_days));
  const [tier2, setTier2] = useState(initial.late_fee_tier2_amount !== null);
  const [tier2Days, setTier2Days] = useState(initial.late_fee_tier2_days === null ? "" : String(initial.late_fee_tier2_days));
  const [amount, setAmount] = useState(initial.late_fee_amount ? String(initial.late_fee_amount) : "");
  const [tier2Amount, setTier2Amount] = useState(initial.late_fee_tier2_amount ? String(initial.late_fee_tier2_amount) : "");
  const key = useResponseKey(state);
  const e = state?.errors ?? {};
  return (
    <form key={key} action={formAction} data-step-up className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-[15px]">
        <input type="checkbox" name="on" checked={on} onChange={(ev) => setOn(ev.target.checked)} className="size-4" />
        {say("Late fees on", "বিলম্ব ফি চালু")}
      </label>
      <div className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
        <div className="text-sm font-medium sm:col-span-2">{say("First step", "প্রথম ধাপ")}</div>
        <Field label={say("Still due this many days after the due date", "শেষ তারিখের কত দিন পরও বাকি থাকলে")} error={e.days}>
          <input
            name="days"
            inputMode="numeric"
            value={graceDays}
            onChange={(ev) => setGraceDays(ev.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={say("How much (once for each instalment)", "কত টাকা (প্রতি কিস্তিতে একবার)")} error={e.amount}>
          <input
            name="amount"
            inputMode="decimal"
            value={amount}
            onChange={(ev) => setAmount(ev.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <div className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
          <input type="checkbox" name="tier2" checked={tier2} onChange={(ev) => setTier2(ev.target.checked)} className="size-4" />
          {say("Second step (optional): a further fee when it is later still", "দ্বিতীয় ধাপ (ঐচ্ছিক): আরো দেরি হলে আরো ফি")}
        </label>
        {tier2 ? (
          <>
            <Field label={say("Still due this many days after the due date", "শেষ তারিখের কত দিন পরও বাকি থাকলে")} error={e.tier2Days}>
              <input
                name="tier2_days"
                inputMode="numeric"
                value={tier2Days}
                onChange={(ev) => setTier2Days(ev.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={say("How much more", "আরো কত টাকা")} error={e.tier2Amount}>
              <input
                name="tier2_amount"
                inputMode="decimal"
                value={tier2Amount}
                onChange={(ev) => setTier2Amount(ev.target.value)}
                className={inputClass}
              />
            </Field>
          </>
        ) : null}
      </div>
      <p className="text-[13px] text-muted">
        {say(`Example: if the instalment of ${bnDate(today)} is still due on the night of ${bnDate(lateFeeExample(today, days(graceDays)))}, the first fee is added${tier2 && days(tier2Days) > 0 ? `, and the second if still due on the night of ${bnDate(lateFeeExample(today, days(tier2Days)))}` : ""}. It runs by itself every night at 1 AM.`, `উদাহরণ: ${bnDate(today)} তারিখের কিস্তি ${bnDate(lateFeeExample(today, days(graceDays)))} রাতেও বাকি থাকলে প্রথম ফি বসবে${tier2 && days(tier2Days) > 0 ? `, ${bnDate(lateFeeExample(today, days(tier2Days)))} রাতেও বাকি থাকলে দ্বিতীয়` : ""}। প্রতিদিন রাত ১টায় নিজে থেকে চলে।`)}
      </p>
      {on && initial.late_fee_enabled && since ? (
        <p className="text-[13px] text-muted">{say(`On since ${bnDate(since)}. Fees are added only to instalments due after that.`, `চালু আছে ${bnDate(since)} থেকে। এর পরে যেসব কিস্তির শেষ তারিখ, শুধু সেগুলোতে ফি বসবে।`)}</p>
      ) : on && !initial.late_fee_enabled ? (
        <Notice tone="warn">
          {say("It starts today when you save. Fees are added only to instalments due today or later, not to older dues.", "সেভ করলে আজ থেকে চালু হবে। আজ বা তার পরে যেসব কিস্তির শেষ তারিখ, শুধু সেগুলোতে ফি বসবে। আগের বকেয়াতে বসবে না।")}
        </Notice>
      ) : !on && initial.late_fee_enabled ? (
        <Notice tone="warn">{say("If you turn it off, counting starts afresh from the day you turn it on again.", "বন্ধ করলে আবার চালু করার দিন থেকে নতুন করে গোনা শুরু হবে।")}</Notice>
      ) : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>{say("Saved.", "সেভ হয়েছে।")}</SuccessNotice> : null}
      <div>
        <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
      </div>
    </form>
  );
}
