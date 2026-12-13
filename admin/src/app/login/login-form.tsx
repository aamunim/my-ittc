"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/app/login/actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, inputClass, Notice, btn } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      <Field label="ইমেইল">
        <input name="email" type="email" autoComplete="username" required className={inputClass} />
      </Field>
      <Field label="পাসওয়ার্ড">
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </Field>
      <SubmitButton pendingText="ঢুকছে…">লগইন</SubmitButton>
      <Link href="/forgot-password" className={`${btn.link} text-sm`}>
        পাসওয়ার্ড ভুলে গেছেন?
      </Link>
    </form>
  );
}
