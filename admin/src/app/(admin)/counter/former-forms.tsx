"use client";

import Link from "next/link";
import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";
import { useSafeAction } from "@/lib/use-safe-action";
import { type OtherState, correctFormer, saveFormer } from "./other-actions";

type Inner = { state: OtherState; formAction: (fd: FormData) => void };
type Start = { name: string; phone: string; course?: string | null; session?: string | null; roll?: string | null };

/** A former student who is not in the database: name and mobile are enough. */
export function FormerForm({ phone, name, requestId }: { phone: string; name: string; requestId: string }) {
  const [state, formAction] = useSafeAction<OtherState>(saveFormer);
  const key = useResponseKey(state);
  return <Former key={key} start={{ name, phone }} requestId={requestId} state={state} formAction={formAction} />;
}

/** A former student's name, number and details, corrected. */
export function FormerDetailsForm({ id, start }: { id: string; start: Start }) {
  const [state, formAction] = useSafeAction<OtherState>(correctFormer.bind(null, id));
  const key = useResponseKey(state);
  return <Former key={key} start={start} state={state} formAction={formAction} />;
}

function Former({ start, requestId, state, formAction }: { start: Start; requestId?: string } & Inner) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const known = state?.known ?? [];
  return (
    <form action={formAction} className="flex flex-col gap-3.5">
      {requestId ? <input type="hidden" name="request_id" value={requestId} /> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {known.length > 0 ? (
        <div className="rounded-2xl border border-warn-line bg-warn-soft p-3.5">
          <b className="text-[14.5px] text-warn">{say("Is it one of them?", "ইনি কি এঁদের কেউ?")}</b>
          <ul className="mt-2 flex flex-col gap-1.5">
            {known.map((k) => (
              <li key={k.id}>
                <Link href={`/counter?id=${k.id}&for=service`} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-3 py-2 hover:border-accent">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{k.name}</span>
                    <span className="text-[12.5px] text-muted">
                      <span className="font-mono">{k.code}</span> · {k.former ? say("Former student", "পুরোনো ছাত্র") : say("Student", "স্টুডেন্ট")}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13.5px] font-semibold text-accent">{say("Yes, open →", "হ্যাঁ, খুলুন →")}</span>
                </Link>
              </li>
            ))}
          </ul>
          <label className="mt-2.5 flex items-start gap-2 text-[13.5px]">
            <input type="checkbox" name="another" className="mt-0.5 size-4 accent-accent" />
            {say("No, this is somebody else with the same number (a brother or a sister)", "না, ইনি একই নম্বরের অন্য একজন (ভাই বা বোন)")}
          </label>
        </div>
      ) : null}
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label={say("Name", "নাম")} error={e.name}>
          <input name="name" required maxLength={120} defaultValue={v.name ?? start.name} autoComplete="off" className={inputClass} />
        </Field>
        <Field label={say("Mobile number", "মোবাইল নম্বর")} error={known.length ? undefined : e.phone}>
          <input name="phone" required inputMode="tel" maxLength={20} defaultValue={v.phone ?? start.phone} autoComplete="off" className={inputClass} />
        </Field>
      </div>
      <fieldset className="grid gap-3.5 sm:grid-cols-3">
        <legend className="mb-1 text-[13px] text-muted">{say("If known", "জানা থাকলে")}</legend>
        <Field label={say("Course", "কোর্স")}>
          <input name="course" maxLength={80} defaultValue={v.course ?? start.course ?? ""} autoComplete="off" className={inputClass} />
        </Field>
        <Field label={say("Session", "সেশন")}>
          <input name="session" maxLength={40} defaultValue={v.session ?? start.session ?? ""} autoComplete="off" className={inputClass} />
        </Field>
        <Field label={say("Roll", "রোল")}>
          <input name="roll" maxLength={40} defaultValue={v.roll ?? start.roll ?? ""} autoComplete="off" className={inputClass} />
        </Field>
      </fieldset>
      <div>
        <SubmitButton>{requestId ? say("Save and go to the payment", "সেভ করে টাকা নেওয়ার ঘরে যান") : say("Save", "সেভ করুন")}</SubmitButton>
      </div>
    </form>
  );
}

/** What they still owed, and where that was read. */
export function OldDueForm({ action, total, source }: { action: (prev: OtherState, fd: FormData) => Promise<OtherState>; total?: string; source?: string }) {
  const [state, formAction] = useSafeAction<OtherState>(action);
  const key = useResponseKey(state);
  return <DueFields key={key} total={total} source={source} state={state} formAction={formAction} />;
}

function DueFields({ total, source, state, formAction }: { total?: string; source?: string } & Inner) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [amount, setAmount] = useState(v.total ?? total ?? "");
  return (
    <form action={formAction} className="flex flex-col gap-3.5">
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <div className="grid gap-3.5 sm:grid-cols-[10rem_1fr]">
        <Field label={say("Total earlier dues (৳)", "পূর্বের মোট বকেয়া (৳)")} error={e.total}>
          <input name="total" required inputMode="decimal" autoComplete="off" value={amount} onChange={(ev) => setAmount(ev.target.value)} className={inputClass} />
        </Field>
        <Field label={say("Where it was found", "কোথায় পেলেন")} hint={say("The register's page or the old receipt's number", "রেজিস্টারের পাতা বা পুরোনো রসিদ নম্বর")} error={e.source}>
          <input name="source" required maxLength={200} defaultValue={v.source ?? source ?? ""} autoComplete="off" className={inputClass} />
        </Field>
      </div>
      <div>
        <SubmitButton>{say("Save the dues", "বকেয়া লিখে রাখুন")}</SubmitButton>
      </div>
    </form>
  );
}

/** Dues written for the wrong person: nobody has paid of them yet. */
export function RemoveDueForm({ action }: { action: (prev: OtherState, fd: FormData) => Promise<OtherState> }) {
  const [state, formAction] = useSafeAction<OtherState>(action);
  return (
    <form action={formAction} className="mt-3 flex flex-col items-start gap-2 border-t border-line pt-3">
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <SubmitButton className={btn.secondary}>{say("Nothing was due: remove it", "বকেয়া ছিল না: মুছে দিন")}</SubmitButton>
    </form>
  );
}
