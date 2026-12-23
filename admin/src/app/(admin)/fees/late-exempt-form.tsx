"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, inputClass } from "@/components/ui";
import { EXEMPT_KINDS, type ExemptKind } from "@/lib/late-fee";
import { useResponseKey } from "@/lib/use-response-key";
import { addExemption, type ExemptState } from "./actions";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

type Option = { id: string; name: string };

export function ExemptForm({ plans, courses, rules }: { plans: Option[]; courses: Option[]; rules: Option[] }) {
  const [state, formAction] = useActionState<ExemptState, FormData>(addExemption, undefined);
  const key = useResponseKey(state);
  const [kind, setKind] = useState<ExemptKind>("student");
  const options = kind === "plan" ? plans : kind === "course" ? courses : kind === "rule" ? rules : [];
  return (
    <form key={key} action={formAction} className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <div className="text-sm font-medium">{say("Add to the left-out list", "বাদের তালিকায় যোগ করুন")}</div>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr_1fr]">
        <Field label={say("What", "কী")}>
          <select name="kind" value={kind} onChange={(ev) => setKind(ev.target.value as ExemptKind)} className={`${inputClass} w-auto!`}>
            {(Object.keys(EXEMPT_KINDS) as ExemptKind[]).map((k) => (
              <option key={k} value={k}>
                {EXEMPT_KINDS[k]}
              </option>
            ))}
          </select>
        </Field>
        {kind === "student" ? (
          <Field label={say("The student's ID", "স্টুডেন্টের আইডি")}>
            <input name="target" required maxLength={40} placeholder={say("For example ITTC-26-0012", "যেমন ITTC-26-0012")} className={`${inputClass} font-mono uppercase`} />
          </Field>
        ) : (
          <Field label={EXEMPT_KINDS[kind]}>
            <select name="target" required defaultValue="" className={inputClass}>
              <option value="">{say("— Choose —", "— বাছুন —")}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={say("Reason (optional)", "কারণ (ঐচ্ছিক)")}>
          <input name="reason" maxLength={200} className={inputClass} />
        </Field>
      </div>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.done ? <SuccessNotice>{say("Added to the left-out list.", "বাদের তালিকায় যোগ হয়েছে।")}</SuccessNotice> : null}
      <div>
        <SubmitButton>{say("Add", "যোগ করুন")}</SubmitButton>
      </div>
    </form>
  );
}
