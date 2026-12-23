"use client";

import { useActionState } from "react";
import { AuthSubmit as SubmitButton } from "@/components/auth-fields";
import { Field, inputClass, Notice } from "@/components/ui";
import { say } from "@/lib/say";
import { setPassword } from "./actions";

export function PasswordForm() {
  const [state, action] = useActionState(setPassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      <Field label={say("New password", "নতুন পাসওয়ার্ড")} hint={say("At least 10 characters", "অন্তত ১০ অক্ষর")}>
        <input name="password" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
      </Field>
      <Field label={say("Write it again", "আবার লিখুন")}>
        <input name="again" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
      </Field>
      <SubmitButton pendingText={say("Saving…", "রাখা হচ্ছে…")}>{say("Save the password", "পাসওয়ার্ড রাখুন")}</SubmitButton>
    </form>
  );
}
