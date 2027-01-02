"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Badge, Notice, btn, inputClass } from "@/components/ui";
import { say } from "@/lib/say";
import { type OtherAmountState, setOtherAmount } from "./other-amount-actions";

type Now = { once: boolean; note: string | null; by: string | null; at: string } | null;

/** "Another amount" on the pay page and in the app: off for everybody until the office turns it on here. */
export function OtherAmount({ studentId, editable, now }: { studentId: string; editable: boolean; now: Now }) {
  const [state, formAction] = useActionState<OtherAmountState, FormData>(setOtherAmount.bind(null, studentId), undefined);
  return (
    <div id="other-amount" className="flex scroll-mt-4 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-bold">{say("Another amount", "অন্য পরিমাণ")}</h3>
        {now ? <Badge tone="ok">{now.once ? say("On for one payment", "একবারের জন্য চালু") : say("On", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}
      </div>
      <p className="text-[13.5px] text-muted">
        {now
          ? say("This student sees “Another amount” in the app and on the payment link, and can pay any part of the dues.", "এই স্টুডেন্ট অ্যাপে ও পেমেন্ট লিংকে “Another amount” দেখছেন, বাকির যেকোনো অংশ দিতে পারবেন।")
          : say("Online, this student pays the set instalments or everything due. If they called and asked to pay less or more, turn it on.", "অনলাইনে এই স্টুডেন্ট ঠিক করা কিস্তি বা পুরো বাকি দিতে পারেন। ফোন করে অন্য পরিমাণ দিতে চাইলে চালু করুন।")}
      </p>
      {now ? (
        <p className="text-[13px] text-muted">
          {say("Turned on by ", "চালু করেছেন ")}
          <b>{now.by ?? "—"}</b> · {now.at}
          {now.note ? ` · ${now.note}` : ""}
        </p>
      ) : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.done ? <SuccessNotice>{state.done === "on" ? say("Turned on.", "চালু হয়েছে।") : say("Turned off.", "বন্ধ হয়েছে।")}</SuccessNotice> : null}
      {!editable ? null : now ? (
        <form action={formAction}>
          <input type="hidden" name="allow" value="0" />
          <SubmitButton className={btn.secondary}>{say("Turn it off", "বন্ধ করুন")}</SubmitButton>
        </form>
      ) : (
        <form action={formAction} className="flex flex-col gap-3">
          <input type="hidden" name="allow" value="1" />
          <fieldset className="flex flex-col gap-1.5 text-[14px]">
            <legend className="sr-only">{say("For how long", "কত দিনের জন্য")}</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="until" value="once" defaultChecked className="accent-accent" />
              {say("For one payment; it goes off by itself after that", "একবারের জন্য, টাকা দিলে নিজে থেকে বন্ধ হবে")}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="until" value="off" className="accent-accent" />
              {say("Until I turn it off", "আমি বন্ধ না করা পর্যন্ত")}
            </label>
          </fieldset>
          <input name="note" maxLength={200} autoComplete="off" placeholder={say("Note (optional), for example: called, will pay 3,500", "নোট (ঐচ্ছিক), যেমন: ফোন করেছেন, ৩,৫০০ দেবেন")} aria-label={say("Note (optional)", "নোট (ঐচ্ছিক)")} className={inputClass} />
          <div>
            <SubmitButton>{say("Turn on “Another amount”", "“অন্য পরিমাণ” চালু করুন")}</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
