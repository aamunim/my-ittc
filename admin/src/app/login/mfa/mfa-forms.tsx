"use client";

import { useActionState } from "react";
import { startEnroll, verifyCode } from "@/app/login/mfa/actions";
import { AuthSubmit as SubmitButton } from "@/components/auth-fields";
import { Field, inputClass, Notice } from "@/components/ui";
import { say } from "@/lib/say";

function CodeInput() {
  return (
    <Field label={say("6-digit code", "৬ অঙ্কের কোড")}>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        autoFocus
        className={`${inputClass} text-xl tracking-[0.3em]`}
      />
    </Field>
  );
}

export function VerifyForm({ factorId, next }: { factorId: string; next: string }) {
  const [state, action] = useActionState(verifyCode, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-[15px] text-muted">{say("Enter the code shown beside MY ITTC in your Authenticator app.", "Authenticator অ্যাপে MY ITTC-এর পাশে দেখানো কোডটি লিখুন।")}</p>
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="next" value={next} />
      <CodeInput />
      <SubmitButton pendingText={say("Checking…", "যাচাই হচ্ছে…")}>{say("Check", "যাচাই করুন")}</SubmitButton>
    </form>
  );
}

export function EnrollForm({ next }: { next: string }) {
  const [enroll, start] = useActionState(startEnroll, undefined);
  // verifyCode redirects once the code is right; otherwise it returns the error to show.
  const [confirm, action] = useActionState(verifyCode, undefined);
  const current = enroll;

  if (!current?.factorId) {
    return (
      <form action={start} className="flex flex-col gap-4">
        <p className="text-[15px] leading-relaxed text-muted">
          {say("The admin panel needs two-step sign-in (2FA). Put Google Authenticator, Microsoft Authenticator or a similar app on your phone, then press the button below.", "অ্যাডমিন প্যানেলে ঢুকতে দুই ধাপের লগইন (2FA) লাগবে। ফোনে Google Authenticator, Microsoft Authenticator বা এমন কোনো অ্যাপ রাখুন, তারপর নিচের বোতাম চাপুন।")}
        </p>
        {enroll?.error ? <Notice tone="bad">{enroll.error}</Notice> : null}
        <SubmitButton pendingText={say("Getting it ready…", "তৈরি হচ্ছে…")}>{say("Set up 2FA", "2FA সেট করুন")}</SubmitButton>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-[15px] text-muted">
        <li>{say("Add a new account in the app and scan this QR.", "অ্যাপে নতুন অ্যাকাউন্ট যোগ করে এই QR স্ক্যান করুন।")}</li>
        <li>{say("Enter below the 6-digit code that shows beside MY ITTC in the app.", "অ্যাপে MY ITTC-এর পাশে যে ৬ অঙ্কের কোড আসবে সেটি নিচে লিখুন।")}</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URI from Supabase */}
      <img src={current.qrCode} alt={say("QR code for setting up 2FA", "2FA সেট করার QR কোড")} width={200} height={200} className="self-center rounded-lg border border-line bg-white p-2" />
      <details className="text-sm text-muted">
        <summary className="cursor-pointer">{say("Can't scan the QR? Type this code instead", "QR স্ক্যান হচ্ছে না? কোডটি হাতে লিখুন")}</summary>
        <code className="mt-2 block break-all rounded bg-page p-2 text-ink">{current.secret}</code>
      </details>
      {confirm?.error ? <Notice tone="bad">{confirm.error}</Notice> : null}
      <input type="hidden" name="factorId" value={current.factorId} />
      <input type="hidden" name="next" value={next} />
      <CodeInput />
      <SubmitButton pendingText={say("Checking…", "যাচাই হচ্ছে…")}>{say("Turn on", "চালু করুন")}</SubmitButton>
    </form>
  );
}
