"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Field, Notice, inputClass } from "@/components/ui";
import { toAsciiDigits } from "@/lib/money";
import { formatReceiptNo } from "@/lib/receipt-series";
import { useResponseKey } from "@/lib/use-response-key";
import { say } from "@/lib/say";
import { type SeriesState, startSeries } from "./series-actions";

// Start a new receipt series: "from today, receipts start at 50001".
export function SeriesForm({ year, next }: { year: number; next: string }) {
  const [state, action] = useActionState<SeriesState, FormData>(startSeries, undefined);
  const key = useResponseKey(state);
  return (
    <form action={action} className="flex flex-col gap-3" data-step-up>
      {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <SeriesFields key={key} state={state} year={year} next={next} />
    </form>
  );
}

function SeriesFields({ state, year, next }: { state: SeriesState; year: number; next: string }) {
  const v = state?.saved ? undefined : state?.values;
  const e = state?.errors ?? {};
  const [prefix, setPrefix] = useState(v?.prefix ?? "");
  const [start, setStart] = useState(v?.start ?? "");
  const [yearly, setYearly] = useState(v ? v.yearly === "on" : false);
  const p = prefix.trim().toUpperCase();
  const n = Number(toAsciiDigits(start).replace(/[,\s]/g, ""));
  const ok = Number.isInteger(n) && n >= 1;
  const example = ok ? [0, 1, 2].map((i) => formatReceiptNo(p, yearly, year, n + i)).join(", ") : null;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={say("Starting number", "শুরুর নম্বর")} error={e.start} hint={say("For example 50001. It must be larger than every number already used.", "যেমন ৫০০০১। আগে দেওয়া কোনো নম্বরের সমান বা ছোট দেওয়া যাবে না।")}>
          <input
            name="start"
            inputMode="numeric"
            required
            value={start}
            onChange={(ev) => setStart(ev.target.value)}
            placeholder="50001"
            className={`${inputClass} font-mono`}
          />
        </Field>
        <Field label={say("Text before the number (optional)", "আগে লেখা (ঐচ্ছিক)")} error={e.prefix} hint={say("Only English letters and digits, such as ITTC. Leave it empty for a number alone.", "শুধু ইংরেজি অক্ষর আর সংখ্যা, যেমন ITTC। ফাঁকা রাখলে শুধু সংখ্যা।")}>
          <input
            name="prefix"
            value={prefix}
            onChange={(ev) => setPrefix(ev.target.value)}
            maxLength={12}
            autoComplete="off"
            spellCheck={false}
            className={`${inputClass} font-mono uppercase`}
          />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="yearly" checked={yearly} onChange={(ev) => setYearly(ev.target.checked)} className="mt-1" />
        <span>
          {say("Start the numbers again every year", "প্রতি বছর নম্বর নতুন করে শুরু হবে")}
          <span className="block text-[13px] text-muted">
            {say(`When on, the number also has the year (such as ITTC-${year}-050001), and next year starts from 000001. When off, the numbers go on.`, `চালু থাকলে নম্বরে সালও থাকবে (যেমন ITTC-${year}-050001), আর পরের বছর ০০০০০১ থেকে শুরু হবে। বন্ধ থাকলে নম্বর চলতেই থাকবে।`)}
          </span>
        </span>
      </label>
      <Field label={say("Why a new series", "কেন নতুন সিরিজ")} error={e.note}>
        <input name="note" required defaultValue={v?.note ?? ""} maxLength={200} placeholder={say("For example: a new receipt book", "যেমন: নতুন রসিদ বই শুরু")} className={inputClass} />
      </Field>
      <div className="rounded-xl bg-page p-3 text-sm">
        {say("The next number now: ", "এখন পরের নম্বর: ")}<b className="font-mono">{next}</b>
        {example ? (
          <span className="block">
            {say("In the new series: ", "নতুন সিরিজে: ")}<b className="font-mono">{example}</b> …
          </span>
        ) : null}
      </div>
      <p className="text-[13px] text-muted">
        {say("Starting it closes the present series; its receipts and numbers stay as they are. No number is ever used twice. This change is kept in the audit log.", "চালু করলে এখনকার সিরিজ বন্ধ হবে, তার রসিদ আর নম্বর যেমন আছে তেমনই থাকবে। কোনো নম্বর দুবার দেওয়া হবে না। এই বদল অডিট লগে থাকবে।")}
      </p>
      <div>
        <SubmitButton>{say("Start the new series", "নতুন সিরিজ চালু করুন")}</SubmitButton>
      </div>
    </>
  );
}
