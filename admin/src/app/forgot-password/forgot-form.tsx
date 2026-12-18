"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthSubmit, EmailInput } from "@/components/auth-fields";
import { Notice, btn } from "@/components/ui";
import { sendReset } from "./actions";

export function ForgotForm() {
  const [state, action] = useActionState(sendReset, undefined);
  return (
    <>
      {state?.sent ? (
        <Notice tone="ok">এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক পাঠানো হয়েছে। ইমেইল দেখুন।</Notice>
      ) : (
        <form action={action} className="flex flex-col gap-4">
          {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
          <EmailInput />
          <AuthSubmit pendingText="পাঠানো হচ্ছে…">লিংক পাঠান</AuthSubmit>
        </form>
      )}
      <Link href="/login" className={`${btn.link} mt-4 inline-block text-sm`}>
        লগইনে ফিরে যান
      </Link>
    </>
  );
}
