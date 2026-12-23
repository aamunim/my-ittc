"use client";

import { useEffect, useState, useTransition } from "react";
import { useStepUp } from "@/components/security/step-up";
import { bnNumber } from "@/lib/format";
import { BULK_APPROVE_MAX } from "@/lib/approval-inbox";
import { plural, say } from "@/lib/say";
import { type BulkApproveState, bulkApprove } from "./actions";

const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[data-approve]")];

// The list's checkboxes (input[data-approve], only on requests that may be approved together)
// feed this bar, which approves the ticked ones after a confirm.
export function ApproveBar() {
  const [ids, setIds] = useState<string[]>([]);
  const [result, setResult] = useState<BulkApproveState>(undefined);
  const [pending, start] = useTransition();

  useEffect(() => {
    function onChange(e: Event) {
      const t = e.target;
      if (!(t instanceof HTMLInputElement) || t.dataset.approve === undefined) return;
      setIds(
        boxes()
          .filter((b) => b.checked)
          .map((b) => b.value),
      );
      setResult(undefined);
    }
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, []);

  function clear() {
    for (const b of boxes()) b.checked = false;
    setIds([]);
  }

  const stepUp = useStepUp();
  function approve() {
    if (!window.confirm(say(`Approve the ${bnNumber(ids.length)} selected ${plural(bnNumber(ids.length), "request", "requests")}?`, `বাছাই করা ${bnNumber(ids.length)}টি অনুরোধ অনুমোদন দেবেন?`))) return;
    start(async () => {
      if (!(await stepUp())) return;
      try {
        setResult(await bulkApprove(ids));
      } catch {
        setResult({ message: say("The server did not answer. Open the page again to see which ones are done.", "সার্ভারের উত্তর আসেনি। পাতাটি আবার খুলে দেখুন কোনগুলো হয়েছে।") });
      }
      clear();
    });
  }

  if (ids.length === 0 && !result) return null;
  return (
    <div role="region" aria-label={say("Approve together", "একসাথে অনুমোদন")} className="flex flex-col gap-1.5 rounded-xl bg-nav px-3.5 py-2.5 text-sm text-white">
      {ids.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>{say(`☑ ${bnNumber(ids.length)} selected`, `☑ ${bnNumber(ids.length)}টি বাছাই করা`)}</span>
          <span className="flex-1" />
          {ids.length > BULK_APPROVE_MAX ? (
            <span className="text-[13px] text-white/80">{say(`No more than ${bnNumber(BULK_APPROVE_MAX)} at a time`, `একবারে ${bnNumber(BULK_APPROVE_MAX)}টির বেশি নয়`)}</span>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={approve}
              className="h-9 rounded-lg bg-ok px-3.5 font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {pending ? say("Approving…", "অনুমোদন হচ্ছে…") : say("Approve together", "একসাথে অনুমোদন")}
            </button>
          )}
          <button type="button" onClick={clear} className="h-9 rounded-lg px-2.5 text-white/80 hover:bg-white/10">
            {say("Cancel", "বাতিল")}
          </button>
        </div>
      ) : null}
      {result ? (
        <div role="status" className="text-[13px]">
          {result.done ?? result.message}
          {result.failed?.length ? (
            <ul className="mt-1 list-disc pl-5 text-white/80">
              {result.failed.map((f, i) => (
                <li key={i}>
                  {f.name}: {f.why}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <span className="text-xs text-white/70">{say("Requests with a warning or an open question cannot be approved together. Look at them one by one.", "সতর্কতা বা খোলা প্রশ্ন থাকা অনুরোধ একসাথে নেওয়া যায় না, আলাদা করে দেখুন।")}</span>
    </div>
  );
}
