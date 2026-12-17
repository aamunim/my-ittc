"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Field, Notice, inputClass } from "@/components/ui";
import { bnDateTime } from "@/lib/format";
import { useResponseKey } from "@/lib/use-response-key";
import { type GatewayState, saveGateway } from "./gateway-actions";
import { SuccessNotice } from "@/components/toast";

export type GatewayStatus = {
  gateway: "sslcommerz" | "moneybag";
  enabled: boolean;
  live: boolean;
  store_id_hint: string | null;
  has_password: boolean;
  moneybag_live: boolean;
  moneybag_key_hint: string | null;
  has_webhook_secret: boolean;
  updated_at: string | null;
  updated_by: string | null;
};
export type ChargeSettings = { payer: "institute" | "student"; percent: number };

const NAMES = { sslcommerz: "SSLCommerz", moneybag: "Moneybag" } as const;

function ModeChoice({ name, mode, setMode, note }: { name: string; mode: string; setMode: (m: string) => void; note: string }) {
  return (
    <>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">ধরন</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name={name} value="sandbox" checked={mode === "sandbox"} onChange={() => setMode("sandbox")} />
          পরীক্ষা (sandbox): আসল টাকা কাটে না
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name={name} value="live" checked={mode === "live"} onChange={() => setMode("live")} />
          আসল টাকা (live)
        </label>
      </fieldset>
      {mode === "live" ? <Notice tone="warn">Live-এ ছাত্রদের আসল টাকা কাটবে। sandbox-এ পুরোটা পরীক্ষা করে তবেই চালু করুন। {note}</Notice> : null}
    </>
  );
}

export function GatewayForm({ status, charge, callbackUrl }: { status: GatewayStatus; charge: ChargeSettings; callbackUrl: string }) {
  const [state, formAction] = useActionState<GatewayState, FormData>(saveGateway, undefined);
  const key = useResponseKey(state);
  const [gateway, setGateway] = useState<GatewayStatus["gateway"]>(status.gateway);
  const [sslMode, setSslMode] = useState(status.live ? "live" : "sandbox");
  const [mbMode, setMbMode] = useState(status.moneybag_live ? "live" : "sandbox");
  const [payer, setPayer] = useState(charge.payer);
  const e = state?.errors ?? {};
  const sslSet = Boolean(status.store_id_hint && status.has_password);
  const mbSet = Boolean(status.moneybag_key_hint);
  const chosenSet = status.gateway === "moneybag" ? mbSet : sslSet;
  const chosenLive = status.gateway === "moneybag" ? status.moneybag_live : status.live;

  return (
    <form key={key} action={formAction} className="flex max-w-xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {status.enabled ? <Badge tone="ok">চালু · {NAMES[status.gateway]}</Badge> : <Badge>বন্ধ</Badge>}
        {chosenSet ? <Badge tone={chosenLive ? "accent" : "warn"}>{chosenLive ? "আসল টাকা (live)" : "পরীক্ষা (sandbox)"}</Badge> : null}
        {status.updated_at ? (
          <span className="text-muted">
            শেষ বদল {bnDateTime(status.updated_at)}
            {status.updated_by ? `, ${status.updated_by}` : ""}
          </span>
        ) : null}
      </div>

      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">কোন গেটওয়ে দিয়ে টাকা নেবেন</legend>
        {(["sslcommerz", "moneybag"] as const).map((g) => (
          <label key={g} className="flex items-center gap-2">
            <input type="radio" name="gateway" value={g} checked={gateway === g} onChange={() => setGateway(g)} />
            {NAMES[g]}
            {(g === "moneybag" ? mbSet : sslSet) ? <span className="text-muted">(সেট করা আছে)</span> : null}
          </label>
        ))}
        <span className="text-[13px] text-muted">
          একসাথে একটাই নতুন পেমেন্ট নেয়। অন্যটার সেটিং থেকে যায়, আর তাতে আগে শুরু হওয়া পেমেন্টও ঠিকই নিশ্চিত হয়।
        </span>
      </fieldset>

      {gateway === "sslcommerz" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Store ID" hint={status.store_id_hint ? `সেভ করা আছে (${status.store_id_hint})। বদলাতে চাইলে নতুনটা লিখুন।` : undefined} error={e.store_id}>
              <input name="store_id" autoComplete="off" spellCheck={false} maxLength={64} placeholder={status.store_id_hint ? "অপরিবর্তিত" : ""} className={inputClass} />
            </Field>
            <Field label="Store password" hint={status.has_password ? "সেভ করা আছে, দেখানো হয় না। বদলাতে চাইলে নতুনটা লিখুন।" : undefined} error={e.store_password}>
              <input name="store_password" type="password" autoComplete="new-password" maxLength={300} placeholder={status.has_password ? "অপরিবর্তিত" : ""} className={inputClass} />
            </Field>
          </div>
          <ModeChoice name="ssl_mode" mode={sslMode} setMode={setSslMode} note="live store-এর ID আর password আলাদা।" />
          <input type="hidden" name="mb_mode" value={mbMode} />
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Merchant API Key"
              hint={status.moneybag_key_hint ? `সেভ করা আছে (${status.moneybag_key_hint})। বদলাতে চাইলে নতুনটা লিখুন।` : "Moneybag মার্চেন্ট পোর্টাল থেকে কপি করে এখানে বসান।"}
              error={e.moneybag_api_key}
            >
              <input name="moneybag_api_key" type="password" autoComplete="new-password" maxLength={300} placeholder={status.moneybag_key_hint ? "অপরিবর্তিত" : ""} className={inputClass} />
            </Field>
            <Field
              label="Webhook secret (ঐচ্ছিক)"
              hint={status.has_webhook_secret ? "সেভ করা আছে, দেখানো হয় না।" : "পোর্টালে webhook চালু করলে যে secret দেয়।"}
              error={e.moneybag_webhook_secret}
            >
              <input
                name="moneybag_webhook_secret"
                type="password"
                autoComplete="new-password"
                maxLength={300}
                placeholder={status.has_webhook_secret ? "অপরিবর্তিত" : ""}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="rounded-xl border border-dashed border-line p-3 text-[13px]">
            <b>পোর্টালে webhook-এর ঠিকানা:</b>
            <div className="mt-1 font-mono break-all select-all">{callbackUrl}</div>
            <div className="mt-1 text-muted">না দিলেও চলে: ছাত্র ফিরে এলেই পেমেন্ট নিশ্চিত হয়। দিলে ছাত্র মাঝপথে পাতা বন্ধ করলেও রসিদ হয়।</div>
          </div>
          <ModeChoice name="mb_mode" mode={mbMode} setMode={setMbMode} note="live-এর API key sandbox-এর থেকে আলাদা।" />
          <input type="hidden" name="ssl_mode" value={sslMode} />
        </>
      )}

      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 font-medium">গেটওয়ের চার্জ কে দেবে</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="charge_payer" value="institute" checked={payer === "institute"} onChange={() => setPayer("institute")} />
          প্রতিষ্ঠান (ছাত্র যত দেবে, গেটওয়ে তার থেকে চার্জ কেটে রাখবে)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="charge_payer" value="student" checked={payer === "student"} onChange={() => setPayer("student")} />
          ছাত্র (চার্জটা ছাত্রের দেওয়া টাকার সাথে যোগ হবে)
        </label>
      </fieldset>
      {payer === "student" ? (
        <Field label={`${NAMES[gateway]}-এর হার (%)`} hint="আপনার চুক্তিতে যা আছে, যেমন ২ বা ২.৫। ৳১০০০ বাকি আর ২% হলে ছাত্র দেবে ৳১০২১, যাতে চার্জ কাটার পরেও প্রতিষ্ঠান পুরো ৳১০০০ পায়। রসিদ হবে ৳১০০০-এর।" error={e.charge_percent}>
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
        বন্ধ করলে নতুন পেমেন্ট শুরু হবে না। তবে যাঁরা এর মধ্যে টাকা দিয়ে ফেলেছেন, তাঁদের রসিদ ঠিকই হবে। password, key আর secret এনক্রিপ্ট করে রাখা হয়, কেউ আর দেখতে পায় না।
      </p>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>সেভ হয়েছে।</SuccessNotice> : null}
      <div>
        <SubmitButton>সেভ করুন</SubmitButton>
      </div>
    </form>
  );
}
