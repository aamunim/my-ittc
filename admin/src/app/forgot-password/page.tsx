"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthShell } from "@/components/auth-shell";
import { SubmitButton } from "@/components/submit-button";
import { Field, inputClass, Notice, btn } from "@/components/ui";
import { sendReset } from "./actions";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(sendReset, undefined);
  return (
    <AuthShell title="পাসওয়ার্ড ভুলে গেছেন">
      {state?.sent ? (
        <Notice tone="ok">এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক পাঠানো হয়েছে। ইমেইল দেখুন।</Notice>
      ) : (
        <form action={action} className="flex flex-col gap-4">
          {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
          <Field label="ইমেইল">
            <input name="email" type="email" autoComplete="username" required className={inputClass} />
          </Field>
          <SubmitButton pendingText="পাঠানো হচ্ছে…">লিংক পাঠান</SubmitButton>
        </form>
      )}
      <Link href="/login" className={`${btn.link} mt-4 inline-block text-sm`}>
        লগইনে ফিরে যান
      </Link>
    </AuthShell>
  );
}
