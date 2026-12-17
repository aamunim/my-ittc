"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Notice, btn, inputClass } from "@/components/ui";
import { type RecheckState, recheckOnline } from "./online-recheck-actions";

// "Ask Moneybag again" for one unconfirmed payment.
export function OnlineRecheck({ tranId, studentId }: { tranId: string; studentId: string }) {
  const [state, action] = useActionState<RecheckState, FormData>(recheckOnline.bind(null, tranId, studentId), undefined);
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      {open ? (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input
            name="transaction_id"
            aria-label="Moneybag ট্রানজেকশন আইডি (ঐচ্ছিক)"
            placeholder="ট্রানজেকশন আইডি (ঐচ্ছিক)"
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            className={`${inputClass} h-8 max-w-56 text-[13px]`}
          />
          <SubmitButton>যাচাই করুন</SubmitButton>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={`${btn.link} self-start text-[13px]`}>
          Moneybag-এ আবার যাচাই
        </button>
      )}
      {state?.message ? <Notice tone={state.tone ?? "warn"}>{state.message}</Notice> : null}
    </div>
  );
}
