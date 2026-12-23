"use client";

import { useActionState } from "react";
import { AuthSubmit as SubmitButton } from "@/components/auth-fields";
import { Field, Notice, inputClass } from "@/components/ui";
import { say } from "@/lib/say";
import { unlockSession } from "./actions";

export function UnlockForm({ factorId, next }: { factorId: string; next: string }) {
  const [state, action] = useActionState(unlockSession, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-[15px] text-muted">
        {say("Nothing happened for a while, so the panel locked itself for safety. Enter the code from your authenticator app to open it.", "কিছুক্ষণ কোনো কাজ হয়নি, তাই নিরাপত্তার জন্য প্যানেল লক হয়েছে। খুলতে অথেনটিকেটর অ্যাপের কোড দিন।")}
      </p>
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="next" value={next} />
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
      <SubmitButton pendingText={say("Checking…", "যাচাই হচ্ছে…")}>{say("Open", "খুলুন")}</SubmitButton>
    </form>
  );
}
