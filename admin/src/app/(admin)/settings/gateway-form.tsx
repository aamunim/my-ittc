"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Field, Notice, inputClass } from "@/components/ui";
import { bnDateTime } from "@/lib/format";
import { useResponseKey } from "@/lib/use-response-key";
import { type GatewayState, saveGateway } from "./gateway-actions";
import { SuccessNotice } from "@/components/toast";

export type GatewayStatus = {
  enabled: boolean;
  live: boolean;
  store_id_hint: string | null;
  has_password: boolean;
  updated_at: string | null;
  updated_by: string | null;
};
export type ChargeSettings = { payer: "institute" | "student"; percent: number };

export function GatewayForm({ status, charge }: { status: GatewayStatus; charge: ChargeSettings }) {
  const [state, formAction] = useActionState<GatewayState, FormData>(saveGateway, undefined);
  const key = useResponseKey(state);
  const [mode, setMode] = useState(status.live ? "live" : "sandbox");
  const [payer, setPayer] = useState(charge.payer);
  const e = state?.errors ?? {};
  const set = Boolean(status.store_id_hint && status.has_password);

  return (
    <form key={key} action={formAction} className="flex max-w-xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {status.enabled ? <Badge tone="ok">চালু</Badge> : <Badge>বন্ধ</Badge>}
        {set ? <Badge tone={status.live ? "accent" : "warn"}>{status.live ? "আসল টাকা (live)" : "পরীক্ষা (sandbox)"}</Badge> : null}
        {status.updated_at ? (
          <span className="text-muted">
            শেষ বদল {bnDateTime(status.updated_at)}
            {status.updated_by ? `, ${status.updated_by}` : ""}
          </span>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Store ID" hint={status.store_id_hint ? `সেভ করা আছে (${status.store_id_hint})। বদলাতে চাইলে নতুনটা লিখুন।` : undefined} error={e.store_id}>
          <input name="store_id" autoComplete="off" spellCheck={false} maxLength={64} placeholder={status.store_id_hint ? "অপরিবর্তিত" : ""} className={inputClass} />
        </Field>
        <Field label="Store password" hint={status.has_password ? "সেভ করা আছে, দেখানো হয় না। বদলাতে চাইলে নতুনটা লিখুন।" : undefined} error={e.store_password}>
          <input name="store_password" type="password" autoComplete="new-password" maxLength={200} placeholder={status.has_password ? "অপরিবর্তিত" : ""} className={inputClass} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">ধরন</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" value="sandbox" checked={mode === "sandbox"} onChange={() => setMode("sandbox")} />
          পরীক্ষা (sandbox): আসল টাকা কাটে না
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" value="live" checked={mode === "live"} onChange={() => setMode("live")} />
          আসল টাকা (live)
        </label>
      </fieldset>
      {mode === "live" ? <Notice tone="warn">Live-এ ছাত্রদের আসল টাকা কাটবে। sandbox-এ পুরোটা পরীক্ষা করে তবেই চালু করুন। live store-এর ID আর password আলাদা।</Notice> : null}
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">গেটওয়ের চার্জ কে দেবে</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="charge_payer" value="institute" checked={payer === "institute"} onChange={() => setPayer("institute")} />
          প্রতিষ্ঠান (ছাত্র যত দেবে, SSLCommerz তার থেকে চার্জ কেটে রাখবে)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="charge_payer" value="student" checked={payer === "student"} onChange={() => setPayer("student")} />
          ছাত্র (চার্জটা ছাত্রের দেওয়া টাকার সাথে যোগ হবে)
        </label>
      </fieldset>
      {payer === "student" ? (
        <Field label="SSLCommerz-এর হার (%)" hint="আপনার চুক্তিতে যা আছে, যেমন ২ বা ২.৫। ৳১০০০ বাকি আর ২% হলে ছাত্র দেবে ৳১০২১, যাতে চার্জ কাটার পরেও প্রতিষ্ঠান পুরো ৳১০০০ পায়। রসিদ হবে ৳১০০০-এর।" error={e.charge_percent}>
          <input name="charge_percent" inputMode="decimal" defaultValue={charge.percent > 0 ? String(charge.percent) : ""} className={`${inputClass} max-w-32`} />
        </Field>
      ) : (
        <input type="hidden" name="charge_percent" value={charge.percent > 0 ? String(charge.percent) : "0"} />
      )}
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="enabled" defaultChecked={status.enabled} />
        অনলাইন পেমেন্ট চালু
      </label>
      <p className="text-[13px] text-muted">
        বন্ধ করলে নতুন পেমেন্ট শুরু হবে না। তবে যাঁরা এর মধ্যে টাকা দিয়ে ফেলেছেন, তাঁদের রসিদ ঠিকই হবে। password এনক্রিপ্ট করে রাখা হয়, কেউ আর দেখতে পায় না।
      </p>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>সেভ হয়েছে।</SuccessNotice> : null}
      <div>
        <SubmitButton>সেভ করুন</SubmitButton>
      </div>
    </form>
  );
}
