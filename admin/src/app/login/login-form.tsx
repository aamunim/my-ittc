"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/app/login/actions";
import { AuthSubmit, EmailInput, PasswordInput, ShakeOnError } from "@/components/auth-fields";
import { Notice } from "@/components/ui";
import { say } from "@/lib/say";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <ShakeOnError error={state?.error ? state : null}>
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
        <EmailInput />
        <PasswordInput />
        <div className="-mt-1 text-right">
          <Link href="/forgot-password" className="text-sm font-semibold text-[#4f46e5] hover:underline dark:text-[#a5b4fc]">
            {say("Forgot your password?", "পাসওয়ার্ড ভুলে গেছেন?")}
          </Link>
        </div>
        <AuthSubmit pendingText={say("Signing in…", "ঢুকছে…")}>{say("Sign in →", "লগইন →")}</AuthSubmit>
      </form>
    </ShakeOnError>
  );
}
