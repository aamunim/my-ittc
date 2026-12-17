"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Badge, Field, Notice, btn, inputClass } from "@/components/ui";
import { bnNumber } from "@/lib/format";
import { IDLE_CHOICES, SESSION_HOUR_CHOICES } from "@/lib/security";
import { useResponseKey } from "@/lib/use-response-key";
import {
  type SecurityState,
  addAllowedIp,
  removeAllowedIp,
  saveSessionSettings,
  setIpLock,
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
        <Field label="অলস থাকলে লক: ক্যাশিয়ার" error={e.idle}>
          <select
            name="idle_cashier"
            defaultValue={s.idleCashier}
            className={inputClass}
          >
            {withCurrent(IDLE_CHOICES, s.idleCashier).map((m) => (
              <option key={m} value={m}>
                {bnNumber(m)} মিনিট
              </option>
            ))}
          </select>
        </Field>
        <Field label="অলস থাকলে লক: অন্যরা">
          <select
            name="idle_other"
            defaultValue={s.idleOther}
            className={inputClass}
          >
            {withCurrent(IDLE_CHOICES, s.idleOther).map((m) => (
              <option key={m} value={m}>
                {bnNumber(m)} মিনিট
              </option>
            ))}
          </select>
        </Field>
        <Field label="সর্বোচ্চ সেশন" error={e.hours}>
          <select name="hours" defaultValue={s.hours} className={inputClass}>
            {withCurrent(SESSION_HOUR_CHOICES, s.hours).map((h) => (
              <option key={h} value={h}>
                {bnNumber(h)} ঘণ্টা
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
          <b className="font-medium">ঝুঁকির কাজে আবার কোড</b>
          <span className="block text-muted">
            টাকা ফেরত, রসিদ বাতিল, স্টাফের ভূমিকা বা প্রবেশ বদল আর সেটিং বদলের
            আগে অথেনটিকেটর কোড চাইবে।
          </span>
        </span>
      </label>
      <p className="text-[13px] text-muted">
        ভুল পাসওয়ার্ড বা কোড পরপর ৫ বার দিলে সেই অ্যাকাউন্ট ১৫ মিনিট আটকে থাকে।
        এটা সবসময় চালু।
      </p>
      <div>
        <SubmitButton pendingText="সেভ হচ্ছে…">সেভ করুন</SubmitButton>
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
  currentIp,
  currentListed,
  emergencySet,
  hasKey,
}: {
  list: AllowedIp[];
  enabled: boolean;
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
            শুধু তালিকার জায়গা থেকে{" "}
            {enabled ? <Badge tone="ok">চালু</Badge> : <Badge>বন্ধ</Badge>}
          </div>
          <p className="text-[13px] text-muted">
            {enabled
              ? "তালিকার বাইরে থেকে লগইন পাতাও খুলবে না। রসিদ যাচাই আর অনলাইন পেমেন্টের পাতা সবার জন্য খোলা।"
              : "বন্ধ থাকলে যেকোনো জায়গা থেকে প্যানেল খোলে (এখনকার মতো)।"}
          </p>
        </div>
        <SubmitButton
          pendingText="…"
          className={enabled ? btn.secondary : btn.primary}
          disabled={!enabled && (!currentListed || !hasKey)}
        >
          {enabled ? "বন্ধ করুন" : "চালু করুন"}
        </SubmitButton>
      </form>
      <p className="text-[13px]">
        আপনার এখনকার IP:{" "}
        <b className="font-mono">{currentIp ?? "জানা যায়নি"}</b>{" "}
        {currentListed ? (
          <Badge tone="ok">তালিকায় আছে</Badge>
        ) : (
          <Badge tone="warn">তালিকায় নেই</Badge>
        )}
        {!enabled && !currentListed ? (
          <span className="block text-muted">
            চালু করার আগে নিজের IP তালিকায় যোগ করুন, নইলে নিজেই আটকে যাবেন।
          </span>
        ) : null}
        {!hasKey ? (
          <span className="block text-bad">
            সার্ভারের গোপন key (SUPABASE_SERVICE_ROLE_KEY) বসানো নেই, তাই IP
            তালিকা চালু করা যাবে না।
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
                  {ip.createdBy ? ` · যোগ করেছেন: ${ip.createdBy}` : ""}
                </span>
              </span>
              <form action={removeAction}>
                <input type="hidden" name="id" value={ip.id} />
                <SubmitButton
                  pendingText="…"
                  className={`${btn.secondary} h-9! px-3! text-sm!`}
                >
                  মুছুন
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">তালিকা খালি।</p>
      )}

      <Answer
        state={addState?.saved || addState?.message ? addState : undefined}
      />
      <form
        key={key}
        action={addAction}
        className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
      >
        <Field label="নাম" error={e.label}>
          <input
            name="label"
            defaultValue={v.label ?? ""}
            maxLength={60}
            placeholder="যেমন: অফিসের ইন্টারনেট"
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
          <SubmitButton pendingText="যোগ হচ্ছে…">যোগ করুন</SubmitButton>
        </div>
      </form>
      <p className="text-[13px] text-muted">
        কলেজের ইন্টারনেটের স্থায়ী IP ইন্টারনেট সংযোগদাতার (ISP) কাছ থেকে জেনে
        নিন। জরুরি প্রবেশ পথ:{" "}
        {emergencySet
          ? "Vercel-এ EMERGENCY_ALLOWED_IPS বসানো আছে; সেই IP থেকে সবসময় ঢোকা যাবে।"
          : "Vercel → Settings → Environment Variables-এ EMERGENCY_ALLOWED_IPS নামে একটা নিরাপদ IP বসিয়ে রাখুন, ভুল করে তালিকা মুছলেও সেখান থেকে ঢোকা যাবে।"}
      </p>
    </div>
  );
}
