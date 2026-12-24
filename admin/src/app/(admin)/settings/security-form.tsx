"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Badge, Field, Notice, btn, inputClass } from "@/components/ui";
import { bnNumber } from "@/lib/format";
import { type MoneyLimits, OFFICE_TIMES, timeLabel } from "@/lib/money-safety";
import { IDLE_CHOICES, SESSION_HOUR_CHOICES } from "@/lib/security";
import { useResponseKey } from "@/lib/use-response-key";
import { plural, say } from "@/lib/say";
import {
  type SecurityState,
  addAllowedIp,
  removeAllowedIp,
  saveMoneyLimits,
  saveSessionSettings,
  setIpLock,
  setIpLockWebsite,
} from "./security-actions";

function Answer({ state }: { state: SecurityState }) {
  if (state?.saved) return <SuccessNotice>{state.saved}</SuccessNotice>;
  if (state?.message) return <Notice tone="bad">{state.message}</Notice>;
  return null;
}

const withCurrent = (choices: number[], v: number) =>
  [...new Set([...choices, v])].sort((a, b) => a - b);

export function SessionSettingsForm({
  s,
}: {
  s: { idleCashier: number; idleOther: number; hours: number; stepUp: boolean };
}) {
  const [state, action] = useActionState<SecurityState, FormData>(
    saveSessionSettings,
    undefined,
  );
  const key = useResponseKey(state);
  const e = state?.errors ?? {};
  return (
    <form key={key} action={action} className="flex flex-col gap-3">
      <Answer state={state} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={say("Lock when idle: cashiers", "অলস থাকলে লক: ক্যাশিয়ার")} error={e.idle}>
          <select
            name="idle_cashier"
            defaultValue={s.idleCashier}
            className={inputClass}
          >
            {withCurrent(IDLE_CHOICES, s.idleCashier).map((m) => (
              <option key={m} value={m}>
                {say(`${bnNumber(m)} min`, `${bnNumber(m)} মিনিট`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={say("Lock when idle: others", "অলস থাকলে লক: অন্যরা")}>
          <select
            name="idle_other"
            defaultValue={s.idleOther}
            className={inputClass}
          >
            {withCurrent(IDLE_CHOICES, s.idleOther).map((m) => (
              <option key={m} value={m}>
                {say(`${bnNumber(m)} min`, `${bnNumber(m)} মিনিট`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={say("Longest session", "সর্বোচ্চ সেশন")} error={e.hours}>
          <select name="hours" defaultValue={s.hours} className={inputClass}>
            {withCurrent(SESSION_HOUR_CHOICES, s.hours).map((h) => (
              <option key={h} value={h}>
                {say(`${bnNumber(h)} ${plural(bnNumber(h), "hour", "hours")}`, `${bnNumber(h)} ঘণ্টা`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          name="step_up"
          defaultChecked={s.stepUp}
          className="mt-0.5 size-4"
        />
        <span>
          <b className="font-medium">{say("Code again for risky actions", "ঝুঁকির কাজে আবার কোড")}</b>
          <span className="block text-muted">
            {say("Asks for the authenticator code before refunds, cancelling receipts, changing a staff member's role or access, and changing settings.", "টাকা ফেরত, রসিদ বাতিল, স্টাফের ভূমিকা বা প্রবেশ বদল আর সেটিং বদলের আগে অথেনটিকেটর কোড চাইবে।")}
          </span>
        </span>
      </label>
      <p className="text-[13px] text-muted">
        {say("After 5 wrong passwords or codes in a row, the account is locked for 15 minutes. This is always on.", "ভুল পাসওয়ার্ড বা কোড পরপর ৫ বার দিলে সেই অ্যাকাউন্ট ১৫ মিনিট আটকে থাকে। এটা সবসময় চালু।")}
      </p>
      <div>
        <SubmitButton pendingText={say("Saving…", "সেভ হচ্ছে…")}>{say("Save", "সেভ করুন")}</SubmitButton>
      </div>
    </form>
  );
}

const plain = (n: number | null) => (n === null ? "" : String(n));

export function MoneyLimitsForm({ s }: { s: MoneyLimits }) {
  const [state, action] = useActionState<SecurityState, FormData>(
    saveMoneyLimits,
    undefined,
  );
  const key = useResponseKey(state);
  const e = state?.errors ?? {};
  const v = state?.values;
  const times = (cur: string) => [...new Set([...OFFICE_TIMES, cur])].sort();
  return (
    <form key={key} action={action} className="flex flex-col gap-3">
      <Answer state={state} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={say("Most one person can approve in refunds in a day (৳)", "একজন দিনে সর্বোচ্চ ফেরত অনুমোদন (৳)")} error={e.refund}>
          <input
            name="refund"
            inputMode="decimal"
            placeholder={say("No limit", "সীমা নেই")}
            defaultValue={v?.refund ?? plain(s.refundLimit)}
            className={inputClass}
          />
        </Field>
        <Field label={say("Most receipts one person can approve cancelling in a day", "একজন দিনে সর্বোচ্চ রসিদ বাতিল অনুমোদন")} error={e.cancel}>
          <input
            name="cancel"
            inputMode="numeric"
            placeholder={say("No limit", "সীমা নেই")}
            defaultValue={v?.cancel ?? plain(s.cancelLimit)}
            className={inputClass}
          />
        </Field>
        <Field label={say("Call a discount large when it is more than (৳)", "বড় ছাড় ধরা হবে, যদি এর বেশি (৳)")} error={e.discount}>
          <input
            name="discount"
            inputMode="decimal"
            placeholder={say("Never", "ধরা হবে না")}
            defaultValue={v?.discount ?? plain(s.largeDiscount)}
            className={inputClass}
          />
        </Field>
        <Field label={say("Office opens", "অফিস শুরু")} error={e.hours}>
          <select name="start" defaultValue={v?.start ?? s.officeStart} className={inputClass}>
            {times(s.officeStart).map((t) => (
              <option key={t} value={t}>
                {timeLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={say("Office closes", "অফিস শেষ")}>
          <select name="end" defaultValue={v?.end ?? s.officeEnd} className={inputClass}>
            {times(s.officeEnd).map((t) => (
              <option key={t} value={t}>
                {timeLabel(t)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className="text-[13px] text-muted">
        {say("Past the limit the accountant cannot approve any more that day; only the super admin can. Empty means no limit. Nobody can approve cancelling or refunding a receipt they gave; this is always on. Receipts given outside office hours and large discounts show with a red mark on the dashboard.", "সীমা পার হলে হিসাবরক্ষক আর অনুমোদন দিতে পারবেন না, শুধু সুপার অ্যাডমিন পারবেন। খালি রাখলে সীমা নেই। নিজের কাটা রসিদের বাতিল বা ফেরত কেউ নিজে অনুমোদন দিতে পারেন না, এটা সবসময় চালু। অফিস সময়ের বাইরে কাটা রসিদ আর বড় ছাড় ড্যাশবোর্ডে লাল দাগে দেখাবে।")}
      </p>
      <div>
        <SubmitButton pendingText={say("Saving…", "সেভ হচ্ছে…")}>{say("Save", "সেভ করুন")}</SubmitButton>
      </div>
    </form>
  );
}

export type AllowedIp = {
  id: string;
  cidr: string;
  label: string;
  createdBy: string | null;
};

export function IpListForm({
  list,
  enabled,
  website,
  currentIp,
  currentListed,
  emergencySet,
  hasKey,
}: {
  list: AllowedIp[];
  enabled: boolean;
  website: boolean;
  currentIp: string | null;
  currentListed: boolean;
  emergencySet: boolean;
  hasKey: boolean;
}) {
  const [addState, addAction] = useActionState<SecurityState, FormData>(
    addAllowedIp,
    undefined,
  );
  const [removeState, removeAction] = useActionState<SecurityState, FormData>(
    removeAllowedIp,
    undefined,
  );
  const [lockState, lockAction] = useActionState<SecurityState, FormData>(
    setIpLock,
    undefined,
  );
  const [siteState, siteAction] = useActionState<SecurityState, FormData>(
    setIpLockWebsite,
    undefined,
  );
  const key = useResponseKey(addState);
  const e = addState?.errors ?? {};
  const v = addState?.values ?? {};
  return (
    <div className="flex flex-col gap-3">
      <Answer state={lockState} />
      <form
        action={lockAction}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3"
      >
        <input type="hidden" name="enabled" value={enabled ? "0" : "1"} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-medium">
            {say("Only from places on the list ", "শুধু তালিকার জায়গা থেকে ")}
            {enabled ? <Badge tone="ok">{say("Active", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}
          </div>
          <p className="text-[13px] text-muted">
            {enabled
              ? say("From elsewhere even the sign-in page does not open. The receipt check and online payment pages are open to everyone.", "তালিকার বাইরে থেকে লগইন পাতাও খুলবে না। রসিদ যাচাই আর অনলাইন পেমেন্টের পাতা সবার জন্য খোলা।")
              : say("When off, the panel opens from anywhere (as now).", "বন্ধ থাকলে যেকোনো জায়গা থেকে প্যানেল খোলে (এখনকার মতো)।")}
          </p>
        </div>
        <SubmitButton
          pendingText="…"
          className={enabled ? btn.secondary : btn.primary}
          disabled={!enabled && (!currentListed || !hasKey)}
        >
          {enabled ? say("Turn off", "বন্ধ করুন") : say("Turn on", "চালু করুন")}
        </SubmitButton>
      </form>
      <Answer state={siteState} />
      <form
        action={siteAction}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3"
      >
        <input type="hidden" name="website" value={website ? "0" : "1"} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-medium">
            {say("Also the website's Staff only", "ওয়েবসাইটের Staff only-ও")}
            {website ? <Badge tone="ok">{say("Active", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}
          </div>
          <p className="text-[13px] text-muted">
            {say("It counts only while the list above is on. Staff in the MY ITTC app are then shut out too, unless their phone is on the college's Wi-Fi.", "ওপরের তালিকা চালু থাকলেই শুধু কাজ করে। তখন MY ITTC অ্যাপের স্টাফ অংশও কলেজের Wi-Fi ছাড়া খুলবে না।")}
          </p>
        </div>
        <SubmitButton pendingText="…" className={btn.secondary}>
          {website ? say("Turn off", "বন্ধ করুন") : say("Turn on", "চালু করুন")}
        </SubmitButton>
      </form>
      <p className="text-[13px]">
        {say("Your present IP: ", "আপনার এখনকার IP: ")}
        <b className="font-mono">{currentIp ?? say("not known", "জানা যায়নি")}</b>{" "}
        {currentListed ? (
          <Badge tone="ok">{say("on the list", "তালিকায় আছে")}</Badge>
        ) : (
          <Badge tone="warn">{say("not on the list", "তালিকায় নেই")}</Badge>
        )}
        {!enabled && !currentListed ? (
          <span className="block text-muted">
            {say("Add your own IP to the list before turning it on, or you will lock yourself out.", "চালু করার আগে নিজের IP তালিকায় যোগ করুন, নইলে নিজেই আটকে যাবেন।")}
          </span>
        ) : null}
        {!hasKey ? (
          <span className="block text-bad">
            {say("The server's secret key (SUPABASE_SERVICE_ROLE_KEY) is not set, so the IP list cannot be turned on.", "সার্ভারের গোপন key (SUPABASE_SERVICE_ROLE_KEY) বসানো নেই, তাই IP তালিকা চালু করা যাবে না।")}
          </span>
        ) : null}
      </p>

      <Answer state={removeState} />
      {list.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {list.map((ip) => (
            <li
              key={ip.id}
              className="flex flex-wrap items-center gap-3 px-3 py-2.5"
            >
              <span className="min-w-0 flex-1">
                <b className="font-medium">{ip.label}</b>
                <span className="block font-mono text-[13px] text-muted">
                  {ip.cidr}
                  {ip.createdBy ? say(` · added by ${ip.createdBy}`, ` · যোগ করেছেন: ${ip.createdBy}`) : ""}
                </span>
              </span>
              <form action={removeAction}>
                <input type="hidden" name="id" value={ip.id} />
                <SubmitButton
                  pendingText="…"
                  className={`${btn.secondary} h-9! px-3! text-sm!`}
                >
                  {say("Delete", "মুছুন")}
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{say("The list is empty.", "তালিকা খালি।")}</p>
      )}

      <Answer
        state={addState?.saved || addState?.message ? addState : undefined}
      />
      <form
        key={key}
        action={addAction}
        className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
      >
        <Field label={say("Name", "নাম")} error={e.label}>
          <input
            name="label"
            defaultValue={v.label ?? ""}
            maxLength={60}
            placeholder={say("For example: Office internet", "যেমন: অফিসের ইন্টারনেট")}
            className={inputClass}
          />
        </Field>
        <Field label="IP" error={e.cidr}>
          <input
            name="cidr"
            defaultValue={v.cidr ?? (list.length ? "" : (currentIp ?? ""))}
            placeholder="203.0.113.10"
            className={`${inputClass} font-mono`}
          />
        </Field>
        <div className="sm:pt-6">
          <SubmitButton pendingText={say("Adding…", "যোগ হচ্ছে…")}>{say("Add", "যোগ করুন")}</SubmitButton>
        </div>
      </form>
      <p className="text-[13px] text-muted">
        {say(`Ask your internet provider (ISP) for the college's fixed IP. The way in for emergencies: ${emergencySet
          ? "EMERGENCY_ALLOWED_IPS is set in Vercel; you can always enter from that IP."
          : "In Vercel → Settings → Environment Variables, set EMERGENCY_ALLOWED_IPS to a safe IP, so that you can enter from there even if the list is cleared by mistake."}`, `কলেজের ইন্টারনেটের স্থায়ী IP ইন্টারনেট সংযোগদাতার (ISP) কাছ থেকে জেনে নিন। জরুরি প্রবেশ পথ: ${emergencySet
          ? "Vercel-এ EMERGENCY_ALLOWED_IPS বসানো আছে; সেই IP থেকে সবসময় ঢোকা যাবে।"
          : "Vercel → Settings → Environment Variables-এ EMERGENCY_ALLOWED_IPS নামে একটা নিরাপদ IP বসিয়ে রাখুন, ভুল করে তালিকা মুছলেও সেখান থেকে ঢোকা যাবে।"}`)}
      </p>
    </div>
  );
}
