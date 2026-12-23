"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Notice } from "@/components/ui";
import { say } from "@/lib/say";
import { type AppLoginSettingsState, saveAppLogin } from "./app-actions";

export function AppLoginForm({ passwordOn, otpWithPassword }: { passwordOn: boolean; otpWithPassword: boolean }) {
  const [state, formAction] = useActionState<AppLoginSettingsState, FormData>(saveAppLogin, undefined);
  const [password, setPassword] = useState(passwordOn);
  const [otp, setOtp] = useState(otpWithPassword);

  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4 text-sm">
      <label className="flex items-start gap-2">
        <input type="checkbox" name="password" checked={password} onChange={(e) => setPassword(e.target.checked)} className="mt-1" />
        <span>
          <b>{say("Sign in with a roll number and password", "রোল নম্বর আর পাসওয়ার্ড দিয়ে লগইন")}</b>
          <span className="block text-[13px] text-muted">
            {say("When on, students can enter the app with their roll number and password. Passwords are given on the student's page or the batch's page.", "চালু থাকলে ছাত্র রোল নম্বর আর পাসওয়ার্ড দিয়ে অ্যাপে ঢুকবে। পাসওয়ার্ড দেওয়া হয় ছাত্রের পাতা বা ব্যাচের পাতা থেকে।")}
          </span>
        </span>
      </label>
      <label className={`flex items-start gap-2 ${password ? "" : "opacity-60"}`}>
        <input type="checkbox" name="otp" checked={otp} onChange={(e) => setOtp(e.target.checked)} disabled={!password} className="mt-1" />
        <span>
          <b>{say("SMS codes also work", "SMS কোডেও লগইন চলবে")}</b>
          <span className="block text-[13px] text-muted">
            {say("A student who forgets the password can enter with a code sent to their phone. When password sign-in is off, SMS codes always work.", "পাসওয়ার্ড ভুলে গেলে ছাত্র নিজের ফোনে কোড নিয়ে ঢুকতে পারবে। পাসওয়ার্ড লগইন বন্ধ থাকলে SMS কোড সবসময় চলে।")}
          </span>
        </span>
      </label>
      {/* A disabled box is not sent: keep the saved choice while password sign-in is off. */}
      {!password && otp ? <input type="hidden" name="otp" value="on" /> : null}
      {password && !otp ? (
        <Notice tone="warn">{say("If you turn off SMS codes, those now signed in by SMS will see nothing more. They must sign in again with a password.", "SMS কোড বন্ধ করলে যারা এখন SMS কোডে ঢুকে আছে, তারা আর কিছু দেখবে না। তাদের পাসওয়ার্ড দিয়ে আবার লগইন করতে হবে।")}</Notice>
      ) : null}
      {passwordOn && !password ? (
        <Notice tone="warn">{say("If you turn it off, those signed in with a password will see nothing more. The passwords are kept and work again when you turn it on.", "বন্ধ করলে যারা পাসওয়ার্ড দিয়ে ঢুকে আছে, তারা আর কিছু দেখবে না। পাসওয়ার্ডগুলো মুছবে না, আবার চালু করলে চলবে।")}</Notice>
      ) : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.saved ? <SuccessNotice>{say("Saved.", "সেভ হয়েছে।")}</SuccessNotice> : null}
      <div>
        <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
      </div>
    </form>
  );
}
