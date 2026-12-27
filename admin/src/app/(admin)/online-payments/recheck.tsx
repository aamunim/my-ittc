"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { toast } from "@/components/toast";
import { Notice, btn, inputClass } from "@/components/ui";
import { type Gateway, gatewayName } from "@/lib/online-payments";
import { say } from "@/lib/say";
import { type RecheckState, type ResolveState, recheckOnline, resolveMismatch } from "./actions";

const small = `${btn.secondary} h-8! px-3! text-[13px]!`;

// "Ask the gateway again" for one unconfirmed payment. SSLCommerz and EPS find it by our own ID;
// Moneybag may need its transaction ID.
export function OnlineRecheck({ tranId, gateway, studentId }: { tranId: string; gateway: Gateway; studentId: string }) {
  const [state, action] = useActionState<RecheckState, FormData>(async (prev, formData) => {
    const next = await recheckOnline(tranId, gateway, studentId, prev, formData);
    // Once paid, this button (or the whole row, in a filtered list) is gone: say it in the corner.
    if (next?.tone === "ok" && next.message) toast(next.message);
    return next;
  }, undefined);
  const [open, setOpen] = useState(false);
  const name = gatewayName(gateway);
  const label = say(`Check with ${name} again`, `${name}-এ আবার যাচাই`);
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      {gateway === "moneybag" && !open ? (
        <button type="button" onClick={() => setOpen(true)} className={`${btn.link} self-start text-[13px]`}>
          {label}
        </button>
      ) : (
        <form action={action} className="flex flex-wrap items-center gap-2">
          {gateway === "moneybag" ? (
            <input
              name="transaction_id"
              aria-label={say("Moneybag transaction ID (optional)", "Moneybag ট্রানজেকশন আইডি (ঐচ্ছিক)")}
              placeholder={say("Transaction ID (optional)", "ট্রানজেকশন আইডি (ঐচ্ছিক)")}
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              className={`${inputClass} h-8 max-w-56 text-[13px]`}
            />
          ) : null}
          <SubmitButton className={small}>{gateway === "moneybag" ? say("Check", "যাচাই করুন") : label}</SubmitButton>
        </form>
      )}
      {state?.message ? <Notice tone={state.tone ?? "warn"}>{state.message}</Notice> : null}
    </div>
  );
}

// "Dealt with" for a payment of another amount: only with a note of what was done.
export function ResolveMismatch({ id }: { id: string }) {
  const [state, action] = useActionState<ResolveState, FormData>(resolveMismatch.bind(null, id), undefined);
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${small} mt-1.5`}>
        {say("Dealt with", "মেটানো হয়েছে")}
      </button>
    );
  return (
    <form action={action} className="mt-1.5 flex flex-wrap items-center gap-2">
      <input
        name="note"
        defaultValue={state?.values?.note}
        aria-label={say("What was done", "কী করা হয়েছে")}
        placeholder={say("For example: receipt 2026-000123 made at the counter", "যেমন: কাউন্টারে রসিদ 2026-000123 করা হয়েছে")}
        required
        autoFocus
        maxLength={300}
        className={`${inputClass} h-8 max-w-80 text-[13px]`}
      />
      <SubmitButton className={small}>{say("Save", "সেভ করুন")}</SubmitButton>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
    </form>
  );
}
