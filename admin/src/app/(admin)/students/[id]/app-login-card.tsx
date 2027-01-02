"use client";

import { useState, useTransition } from "react";
import { Badge, Notice, inputClass } from "@/components/ui";
import { AppLinkField, useAppLink } from "@/components/app-link-field";
import { linkQr, printSlips, slipWhatsApp } from "@/components/password-slips";
import { type AppLogin, LOGIN_STATE, loginState } from "@/lib/app-login";
import { bnDateTime } from "@/lib/format";
import { say } from "@/lib/say";
import { type AppPasswordState, setAppLoginEnabled, setAppPassword, unlockAppLogin } from "./app-login-actions";

const small = "inline-flex h-9 items-center rounded-lg border border-field bg-card px-3 text-sm hover:bg-page disabled:opacity-60";
const TONE = { ok: "ok", warn: "warn", bad: "bad", muted: "neutral" } as const;

export function AppLoginCard({
  studentId,
  studentCode,
  studentName,
  phone,
  login,
  passwordOn,
  canEdit,
}: {
  studentId: string;
  studentCode: string;
  studentName: string;
  phone: string | null;
  login: AppLogin | null;
  passwordOn: boolean;
  canEdit: boolean;
}) {
  const [shown, setShown] = useState<AppPasswordState>(undefined);
  const [message, setMessage] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const { link } = useAppLink();
  const slip = shown?.password ? { code: studentCode, name: studentName, password: shown.password } : null;
  const wa = slip ? slipWhatsApp(slip, phone, link) : null;
  const state = loginState(login);
  const s = LOGIN_STATE[state];

  const setPassword = (own: string | null) => {
    if (login && !confirm(say("With a new password the old one stops working, and the student must choose their own again. Give one?", "নতুন পাসওয়ার্ড দিলে আগেরটা আর চলবে না, আর ছাত্রকে আবার নিজের পাসওয়ার্ড বানাতে হবে। দেবেন?"))) return;
    start(async () => {
      setMessage(null);
      const r = await setAppPassword(studentId, own);
      setShown(r);
      if (r?.password) {
        setTyping(false);
        setTyped("");
      }
    });
  };
  const run = (fn: () => Promise<{ message?: string }>) =>
    start(async () => {
      setMessage(null);
      const r = await fn();
      if (r.message) setMessage(r.message);
    });

  return (
    <div className="flex flex-col gap-3 text-sm">
      {!passwordOn ? (
        <Notice tone="warn">{say("Password sign-in to the app is off. The super admin can turn it on in Settings → App. You can give passwords before that.", "অ্যাপে পাসওয়ার্ড দিয়ে লগইন এখন বন্ধ। সুপার অ্যাডমিন সেটিং → অ্যাপ থেকে চালু করবেন। আগে থেকে পাসওয়ার্ড দিয়ে রাখা যায়।")}</Notice>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">{say("Sign-in ID (roll number):", "লগইন আইডি (রোল নম্বর):")}</span>
        <b className="font-mono">{studentCode}</b>
        <Badge tone={TONE[s.tone]}>{s.label}</Badge>
      </div>
      {login ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px] text-muted">
          <dt>{say("Password given", "পাসওয়ার্ড দেওয়া")}</dt>
          <dd>
            {bnDateTime(login.password_set_at)}
            {login.password_set_by ? ` · ${login.password_set_by}` : ""}
          </dd>
          {login.changed_at ? (
            <>
              <dt>{say("Made their own password", "নিজের পাসওয়ার্ড বানিয়েছে")}</dt>
              <dd>{bnDateTime(login.changed_at)}</dd>
            </>
          ) : null}
          {login.last_login_at ? (
            <>
              <dt>{say("Last sign-in", "শেষ লগইন")}</dt>
              <dd>{bnDateTime(login.last_login_at)}</dd>
            </>
          ) : null}
          {state === "locked" && login.locked_until ? (
            <>
              <dt>{say("Unlocks at", "তালা খুলবে")}</dt>
              <dd>{bnDateTime(login.locked_until)}</dd>
            </>
          ) : null}
        </dl>
      ) : null}

      {slip ? (
        <div className="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft p-3">
          <span className="text-[13px]">{say("New password (seen only once, right now):", "নতুন পাসওয়ার্ড (শুধু এখন একবার দেখা যাবে):")}</span>
          <b className="text-center font-mono text-2xl tracking-widest">{slip.password}</b>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={small}
              onClick={async () => {
                if (!printSlips([slip], await linkQr(link).catch(() => null)))
                  setMessage(say("The browser did not allow a new window. Allow pop-ups and try again.", "ব্রাউজার নতুন জানালা খুলতে দেয়নি। পপ-আপ চালু করে আবার চেষ্টা করুন।"));
              }}
            >
              {say("Print the slip", "স্লিপ প্রিন্ট")}
            </button>
            {wa ? (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={small}>
                {say(`WhatsApp to ${phone}`, `WhatsApp-এ পাঠান (${phone})`)}
              </a>
            ) : null}
            <button type="button" className={small} onClick={() => setShown(undefined)}>
              {say("Hide", "লুকান")}
            </button>
          </div>
          <AppLinkField />
        </div>
      ) : null}

      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={small} disabled={pending} onClick={() => setPassword(null)}>
            {pending ? say("Please wait…", "অপেক্ষা করুন…") : login ? say("Make a new password", "নতুন পাসওয়ার্ড বানান") : say("Make a password", "পাসওয়ার্ড বানান")}
          </button>
          <button type="button" className={small} disabled={pending} onClick={() => setTyping((v) => !v)}>
            {say("Write it myself", "নিজে লিখুন")}
          </button>
          {state === "locked" ? (
            <button type="button" className={small} disabled={pending} onClick={() => run(() => unlockAppLogin(studentId))}>
              {say("Unlock", "তালা খুলুন")}
            </button>
          ) : null}
          {login ? (
            <button
              type="button"
              className={small}
              disabled={pending}
              onClick={() => {
                if (login.enabled && !confirm(say("This student will not be able to enter the app with a password, and will see nothing in an app that is open now. Turn it off?", "এই ছাত্র আর পাসওয়ার্ড দিয়ে অ্যাপে ঢুকতে পারবে না, আর এখন খোলা অ্যাপেও কিছু দেখবে না। বন্ধ করবেন?"))) return;
                run(() => setAppLoginEnabled(studentId, !login.enabled));
              }}
            >
              {login.enabled ? say("Turn sign-in off", "লগইন বন্ধ করুন") : say("Turn sign-in on again", "লগইন আবার চালু করুন")}
            </button>
          ) : null}
        </div>
      ) : null}

      {canEdit && typing ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPassword(typed);
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            aria-label={say("New password", "নতুন পাসওয়ার্ড")}
            placeholder={say("At least 8 characters", "কমপক্ষে ৮ অক্ষর")}
            className={`${inputClass} h-9 max-w-64 font-mono`}
          />
          <button type="submit" className={small} disabled={pending || typed.length === 0}>
            {say("Set it", "সেট করুন")}
          </button>
        </form>
      ) : null}

      <p className="text-[13px] text-muted">
        {say("Passwords are not kept anywhere, not even in the panel. At the first sign-in the student must choose their own. If they forget it, give a new one from here.", "পাসওয়ার্ড কোথাও জমা থাকে না, প্যানেলেও না। প্রথম লগইনে ছাত্রকে নিজের পাসওয়ার্ড বানাতে হবে। ভুলে গেলে এখান থেকে নতুন পাসওয়ার্ড দিন।")}
      </p>
      {shown?.message ? <Notice tone="bad">{shown.message}</Notice> : null}
      {message ? <Notice tone="bad">{message}</Notice> : null}
    </div>
  );
}
