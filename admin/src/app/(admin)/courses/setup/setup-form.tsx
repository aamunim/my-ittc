"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Notice, btn } from "@/components/ui";
import type { SetupState } from "./actions";

// A small form whose fields come from the page; shows the action's answer under them.
export function SetupForm({
  action,
  submit,
  children,
  className = "flex flex-col gap-2.5",
}: {
  action: (prev: SetupState, formData: FormData) => Promise<SetupState>;
  submit: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      {state?.ok ? <SuccessNotice>{state.ok}</SuccessNotice> : null}
      <div>
        <SubmitButton className={`${btn.secondary} h-10`}>{submit}</SubmitButton>
      </div>
    </form>
  );
}
