"use client";

import { useState, useTransition } from "react";
import { Notice, inputClass } from "@/components/ui";
import { say } from "@/lib/say";
import { type PayLinkState, getPayLink } from "./pay-link-actions";

const small = "inline-flex h-9 items-center rounded-lg border border-field bg-card px-3 text-sm hover:bg-page disabled:opacity-60";

export function PayLink({ studentId, enabled }: { studentId: string; enabled: boolean }) {
  const [state, setState] = useState<PayLinkState>(undefined);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const load = (renew: boolean) =>
    start(async () => {
      setCopied(false);
      setState(await getPayLink(studentId, renew));
    });

  return (
    <div className="flex flex-col gap-2">
      {!enabled ? <Notice tone="warn">{say("Online payment is off. The super admin can turn it on in Settings. While it is off, nobody can pay through the link.", "অনলাইন পেমেন্ট এখন বন্ধ। সুপার অ্যাডমিন সেটিং পাতা থেকে চালু করবেন। বন্ধ থাকলে লিংক খুলে টাকা দেওয়া যাবে না।")}</Notice> : null}
      <p className="text-sm text-muted">
        {say("Send the link to the student by SMS or WhatsApp. No sign-in is needed. The link only lets them pay this student's dues.", "লিংকটা SMS বা WhatsApp-এ স্টুডেন্টকে পাঠান। লগইন লাগবে না। লিংক খুলে শুধু এই স্টুডেন্টের বাকি টাকাই দেওয়া যায়।")}
      </p>
      {state?.link ? (
        <div className="flex flex-wrap gap-2">
          <input readOnly value={state.link} aria-label={say("Payment link", "পেমেন্ট লিংক")} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} h-9 min-w-0 flex-1 font-mono text-xs`} />
          <button
            type="button"
            className={small}
            onClick={() => navigator.clipboard.writeText(state.link!).then(() => setCopied(true), () => setCopied(false))}
          >
            {copied ? say("Copied", "কপি হয়েছে") : say("Copy", "কপি")}
          </button>
          <button
            type="button"
            className={small}
            disabled={pending}
            onClick={() => {
              if (confirm(say("With a new link the old one stops working. Make a new link?", "নতুন লিংক দিলে আগের লিংক আর কাজ করবে না। নতুন লিংক বানাবেন?"))) load(true);
            }}
          >
            {say("New link", "নতুন লিংক")}
          </button>
        </div>
      ) : (
        <div>
          <button type="button" className={small} disabled={pending} onClick={() => load(false)}>
            {pending ? say("Please wait…", "অপেক্ষা করুন…") : say("Show the link", "লিংক দেখান")}
          </button>
        </div>
      )}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
    </div>
  );
}
