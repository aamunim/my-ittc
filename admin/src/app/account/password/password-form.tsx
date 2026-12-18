"use client";

import { useActionState } from "react";
import { AuthSubmit as SubmitButton } from "@/components/auth-fields";
import { Field, inputClass, Notice } from "@/components/ui";
import { setPassword } from "./actions";

export function PasswordForm() {
  const [state, action] = useActionState(setPassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      <Field label="নতুন পাসওয়ার্ড" hint="অন্তত ১০ অক্ষর">
        <input name="password" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
      </Field>
      <Field label="আবার লিখুন">
        <input name="again" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
      </Field>
      <SubmitButton pendingText="রাখা হচ্ছে…">পাসওয়ার্ড রাখুন</SubmitButton>
    </form>
  );
}
