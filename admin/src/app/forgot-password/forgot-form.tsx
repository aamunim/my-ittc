"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthSubmit, EmailInput } from "@/components/auth-fields";
import { Notice, btn } from "@/components/ui";
import { say } from "@/lib/say";
import { sendReset } from "./actions";

export function ForgotForm() {
  const [state, action] = useActionState(sendReset, undefined);
  return (
    <>
      {state?.sent ? (
        <Notice tone="ok">{say("If there is an account with this email, a link to change the password has been sent. Check your email.", "এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক পাঠানো হয়েছে। ইমেইল দেখুন।")}</Notice>
      ) : (
        <form action={action} className="flex flex-col gap-4">
          {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
          <EmailInput />
          <AuthSubmit pendingText={say("Sending…", "পাঠানো হচ্ছে…")}>{say("Send the link", "লিংক পাঠান")}</AuthSubmit>
        </form>
      )}
      <Link href="/login" className={`${btn.link} mt-4 inline-block text-sm`}>
        {say("Back to sign-in", "লগইনে ফিরে যান")}
      </Link>
    </>
  );
}
