"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Field, Notice, inputClass } from "@/components/ui";
import { toAsciiDigits } from "@/lib/money";
import { formatReceiptNo } from "@/lib/receipt-series";
import { useResponseKey } from "@/lib/use-response-key";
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
        <Field label="শুরুর নম্বর" error={e.start} hint="যেমন ৫০০০১। আগে দেওয়া কোনো নম্বরের সমান বা ছোট দেওয়া যাবে না।">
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
        <Field label="আগে লেখা (ঐচ্ছিক)" error={e.prefix} hint="শুধু ইংরেজি অক্ষর আর সংখ্যা, যেমন ITTC। ফাঁকা রাখলে শুধু সংখ্যা।">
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
          প্রতি বছর নম্বর নতুন করে শুরু হবে
          <span className="block text-[13px] text-muted">
            চালু থাকলে নম্বরে সালও থাকবে (যেমন ITTC-{year}-050001), আর পরের বছর ০০০০০১ থেকে শুরু হবে। বন্ধ থাকলে নম্বর চলতেই থাকবে।
          </span>
        </span>
      </label>
      <Field label="কেন নতুন সিরিজ" error={e.note}>
        <input name="note" required defaultValue={v?.note ?? ""} maxLength={200} placeholder="যেমন: নতুন রসিদ বই শুরু" className={inputClass} />
      </Field>
      <div className="rounded-xl bg-page p-3 text-sm">
        এখন পরের নম্বর: <b className="font-mono">{next}</b>
        {example ? (
          <span className="block">
            নতুন সিরিজে: <b className="font-mono">{example}</b> …
          </span>
        ) : null}
      </div>
      <p className="text-[13px] text-muted">
        চালু করলে এখনকার সিরিজ বন্ধ হবে, তার রসিদ আর নম্বর যেমন আছে তেমনই থাকবে। কোনো নম্বর দুবার দেওয়া হবে না। এই বদল অডিট লগে থাকবে।
      </p>
      <div>
        <SubmitButton>নতুন সিরিজ চালু করুন</SubmitButton>
      </div>
    </>
  );
}
