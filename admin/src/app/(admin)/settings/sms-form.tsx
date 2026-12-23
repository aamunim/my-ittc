"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Badge, Field, Notice, btn, inputClass } from "@/components/ui";
import { bnDateTime, bnNumber } from "@/lib/format";
import { SMS_PLACEHOLDERS, SMS_PROVIDERS, smsParts } from "@/lib/sms";
import { useResponseKey } from "@/lib/use-response-key";
import { plural, say } from "@/lib/say";
import { type SmsSettingsState, saveSmsSettings, sendTestSms } from "./sms-actions";

export type SmsSettings = {
  enabled: boolean;
  url: string | null;
  method: string;
  senderId: string | null;
  success: string | null;
  countryCode: boolean;
  template: string;
  hasKey: boolean;
  updatedAt: string | null;
};

export function SmsSettingsForm({ s }: { s: SmsSettings }) {
  const [state, action] = useActionState<SmsSettingsState, FormData>(saveSmsSettings, undefined);
  const key = useResponseKey(state);
  const e = state?.errors ?? {};
  const [url, setUrl] = useState(s.url ?? "");
  const [method, setMethod] = useState(s.method);
  const [success, setSuccess] = useState(s.success ?? "");
  const [cc, setCc] = useState(s.countryCode);
  const [template, setTemplate] = useState(s.template);
  const parts = smsParts(template);

  function preset(k: string) {
    const p = SMS_PROVIDERS.find((x) => x.key === k);
    if (!p) return;
    setUrl(p.url);
    setMethod(p.method);
    setSuccess(p.success);
    setCc(p.countryCode);
  }

  return (
    <div className="flex flex-col gap-5">
      <form key={key} action={action} className="flex max-w-2xl flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {s.enabled ? <Badge tone="ok">{say("Active", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}
          {s.hasKey ? <Badge tone="accent">{say("The API key is saved", "API key সেভ করা আছে")}</Badge> : null}
          {s.updatedAt ? <span className="text-muted">{say(`Last changed ${bnDateTime(s.updatedAt)}`, `শেষ বদল ${bnDateTime(s.updatedAt)}`)}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">{say("Fill in a provider's address:", "প্রোভাইডারের ঠিকানা বসান:")}</span>
          {SMS_PROVIDERS.map((p) => (
            <button key={p.key} type="button" onClick={() => preset(p.key)} className={`${btn.secondary} h-8 px-3 text-[13px]`}>
              {p.name}
            </button>
          ))}
        </div>
        <Field
          label={say("Address for sending (API URL)", "পাঠানোর ঠিকানা (API URL)")}
          hint={say("Write it as on the provider's API page. {api_key}, {to}, {message} and {sender} are filled in by themselves. The buttons above are only a start: compare with the provider's page.", "প্রোভাইডারের API পাতায় যা আছে, সেভাবে লিখুন। {api_key}, {to}, {message}, {sender} এই জায়গাগুলোতে নিজে থেকে বসবে। ওপরের বোতামগুলো শুধু শুরু করার জন্য: প্রোভাইডারের পাতার সাথে মিলিয়ে নিন।")}
          error={e.url}
        >
          <input name="url" value={url} onChange={(x) => setUrl(x.target.value)} spellCheck={false} maxLength={500} className={`${inputClass} font-mono text-[13px]`} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={say("Method", "পদ্ধতি")}>
            <select name="method" value={method} onChange={(x) => setMethod(x.target.value)} className={inputClass}>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </Field>
          <Field label="Sender ID / Masking" hint={say("Leave it empty if there is none.", "না থাকলে খালি রাখুন।")}>
            <input name="sender_id" defaultValue={s.senderId ?? ""} maxLength={40} className={inputClass} />
          </Field>
          <Field label={say("Form of the number", "নম্বরের ধরন")}>
            <select name="country_code" value={cc ? "880" : "local"} onChange={(x) => setCc(x.target.value === "880")} className={inputClass}>
              <option value="880">8801XXXXXXXXX</option>
              <option value="local">01XXXXXXXXX</option>
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="API key" hint={s.hasKey ? say("Saved, and not shown. Write a new one to change it.", "সেভ করা আছে, দেখানো হয় না। বদলাতে চাইলে নতুনটা লিখুন।") : say("Get it from the provider's panel.", "প্রোভাইডারের প্যানেল থেকে নিন।")} error={e.api_key}>
            <input name="api_key" type="password" autoComplete="new-password" maxLength={300} placeholder={s.hasKey ? say("Unchanged", "অপরিবর্তিত") : ""} className={inputClass} />
          </Field>
          <Field label={say("What the answer has when it works", "সফল হলে উত্তরে যা থাকে")} hint={say("If the provider's answer has this text, the message counts as sent. If empty, any good answer counts.", "প্রোভাইডারের উত্তরে এই লেখা থাকলে বার্তা গেছে ধরা হবে। খালি রাখলে যেকোনো ঠিক উত্তরই সফল।")}>
            <input name="success" value={success} onChange={(x) => setSuccess(x.target.value)} maxLength={100} className={`${inputClass} font-mono text-[13px]`} />
          </Field>
        </div>
        <Field
          label={say("Message about dues (default)", "বকেয়ার বার্তা (ডিফল্ট)")}
          hint={say(`${bnNumber([...template].length)} ${plural(bnNumber([...template].length), "character", "characters")} · as long as ${bnNumber(parts)} SMS (in Bangla one SMS holds 70 characters). You can use: ${SMS_PLACEHOLDERS.map((p) => `${p.key} ${p.label}`).join(", ")}`, `${bnNumber([...template].length)} অক্ষর · ${bnNumber(parts)}টি SMS-এর সমান (বাংলায় ৭০ অক্ষরে এক SMS)। বদলানো যায়: ${SMS_PLACEHOLDERS.map((p) => `${p.key} ${p.label}`).join(", ")}`)}
          error={e.template}
        >
          <textarea name="template" value={template} onChange={(x) => setTemplate(x.target.value)} rows={4} maxLength={600} className={`${inputClass} h-auto py-2`} />
        </Field>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="enabled" defaultChecked={s.enabled} />
          {say("SMS on", "SMS চালু")}
        </label>
        {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
        {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
        <div>
          <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
        </div>
      </form>
      <TestSms />
    </div>
  );
}

function TestSms() {
  const [state, action] = useActionState<SmsSettingsState, FormData>(sendTestSms, undefined);
  return (
    <form action={action} className="flex max-w-2xl flex-col gap-2 border-t border-line pt-4">
      <h3 className="font-semibold">{say("Test message", "পরীক্ষার বার্তা")}</h3>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={say("Your own mobile number", "নিজের মোবাইল নম্বর")} error={state?.errors?.test_phone}>
          <input name="test_phone" inputMode="tel" placeholder="01XXXXXXXXX" className={`${inputClass} w-56`} />
        </Field>
        <SubmitButton className={btn.secondary} pendingText={say("Sending…", "পাঠানো হচ্ছে…")}>
          {say("Send a test SMS", "পরীক্ষার SMS পাঠান")}
        </SubmitButton>
      </div>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
    </form>
  );
}
