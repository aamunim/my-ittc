"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Card, Field, Notice, btn, inputClass } from "@/components/ui";
import type { Exam } from "@/lib/exams";
import { bnDate } from "@/lib/format";
import { addDays, parseDate } from "@/lib/money";
import { useResponseKey } from "@/lib/use-response-key";
import { useSafeAction } from "@/lib/use-safe-action";
import { say } from "@/lib/say";
import { type ExamFormState, lmsOfBatch, saveExam } from "./actions";

type Props = { batches: { id: string; label: string }[]; today: string; exam: Exam | null };

// A new exam, or the settings of one. Once its list is finished the batch and the fee stay.
export function ExamForm(props: Props) {
  const [state, action] = useSafeAction<ExamFormState>(saveExam);
  const key = useResponseKey(state);
  return <Fields key={key} {...props} state={state} action={action} />;
}

function valuesOf(e: Exam | null): Record<string, string> {
  if (!e) return { opens_before: "5", min_attendance: "75", need_fee: "on", need_dues: "on" };
  return {
    name: e.name,
    batch_id: e.batch_id,
    starts_on: e.starts_on,
    fee: Number(e.fee) ? String(Number(e.fee)) : "",
    fee_due_on: e.fee_due_on ?? "",
    opens_before: String(e.opens_before),
    min_attendance: e.min_attendance === null ? "" : String(e.min_attendance),
    classes_from: e.classes_from ?? "",
    routine_url: e.routine_url ?? "",
    ...(e.need_fee ? { need_fee: "on" } : {}),
    ...(e.need_dues ? { need_dues: "on" } : {}),
    ...(e.need_photo ? { need_photo: "on" } : {}),
  };
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-5">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

function Tick({ name, on, label, hint }: { name: string; on: boolean; label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3 text-[15px]">
      <input type="checkbox" name={name} defaultChecked={on} className="mt-1 size-4 shrink-0" />
      <span>
        {label}
        {hint ? <span className="block text-[13px] text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

function Fields({ batches, today, exam, state, action }: Props & { state: ExamFormState; action: (f: FormData) => void }) {
  const v = state?.values ?? valuesOf(exam);
  const e = state?.errors ?? {};
  const fixed = exam?.status === "open";
  const [batch, setBatch] = useState(v.batch_id ?? "");
  const [chosen, setChosen] = useState<string[]>(state?.subjects ?? exam?.subjects ?? []);
  const [found, setFound] = useState<string[]>([]);
  const [asking, setAsking] = useState<"" | "asking" | "none" | "failed">("");
  const [extra, setExtra] = useState("");
  const [starts, setStarts] = useState(v.starts_on ?? "");
  const [before, setBefore] = useState(v.opens_before ?? "5");
  const latest = useRef("");
  // A new exam starts with all the batch's subjects ticked; after that the choice is the office's.
  const touched = useRef(Boolean(exam || state?.subjects?.length));

  useEffect(() => {
    if (!batch) return;
    latest.current = batch;
    lmsOfBatch(batch)
      .catch(() => null)
      .then((lms) => {
        if (latest.current !== batch) return;
        setFound(lms?.subjects ?? []);
        setAsking(!lms ? "failed" : lms.subjects.length ? "" : "none");
        if (!touched.current && lms) setChosen(lms.subjects);
      });
  }, [batch]);

  const names = [...found, ...chosen.filter((s) => !found.includes(s))];
  const toggle = (s: string) => {
    touched.current = true;
    setChosen((c) => (c.includes(s) ? c.filter((x) => x !== s) : names.filter((x) => x === s || c.includes(x))));
  };
  const add = () => {
    const s = extra.trim();
    if (!s) return;
    touched.current = true;
    setChosen((c) => (c.includes(s) ? c : [...c, s]));
    setExtra("");
  };
  const first = parseDate(starts);
  const opens = first && /^\d{1,2}$/.test(before) ? addDays(first, -Number(before)) : null;

  return (
    <form action={action} className="flex flex-col gap-5">
      {exam ? <input type="hidden" name="id" value={exam.id} /> : null}
      {chosen.map((s) => (
        <input key={s} type="hidden" name="subject" value={s} />
      ))}
      {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {Object.keys(e).length ? <Notice tone="bad">{say("Some boxes need a look.", "কয়েকটা ঘর ঠিক করতে হবে।")}</Notice> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Part title={say("The exam", "পরীক্ষা")}>
            <Field label={say("Name of the exam", "পরীক্ষার নাম")} error={e.name}>
              <input name="name" defaultValue={v.name ?? ""} maxLength={120} placeholder={say("For example: In-course exam, 1st semester", "যেমন: In-course exam, 1st semester")} className={inputClass} required />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={say("Batch", "ব্যাচ")} error={e.batch_id}>
                {fixed ? (
                  <>
                    <input type="hidden" name="batch_id" value={batch} />
                    <span className="py-2.5 text-[15px] text-ink">{batches.find((b) => b.id === batch)?.label}</span>
                  </>
                ) : (
                  <select
                    name="batch_id"
                    value={batch}
                    onChange={(x) => {
                      setBatch(x.target.value);
                      setAsking("asking");
                    }}
                    className={inputClass}
                    required
                  >
                    <option value="">{say("Choose", "বেছে নিন")}</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={say("Exam starts", "পরীক্ষা শুরু")} error={e.starts_on}>
                <input type="date" name="starts_on" value={starts} min={exam ? undefined : today} onChange={(x) => setStarts(x.target.value)} className={inputClass} required />
              </Field>
            </div>
          </Part>
          <Part title={say("Fee and admit card", "ফি ও প্রবেশপত্র")}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={say("Exam fee, each student", "পরীক্ষার ফি, প্রতি জন")} error={e.fee} hint={fixed ? say("Already asked for", "আগেই চাওয়া হয়েছে") : undefined}>
                <input name="fee" inputMode="decimal" defaultValue={v.fee ?? ""} readOnly={fixed} placeholder={say("For example 500", "যেমন ৫০০")} className={`${inputClass} read-only:bg-page`} />
              </Field>
              <Field label={say("Last day to pay", "টাকা দেওয়ার শেষ দিন")} error={e.fee_due_on}>
                <input type="date" name="fee_due_on" defaultValue={v.fee_due_on ?? ""} readOnly={fixed} max={starts || undefined} className={`${inputClass} read-only:bg-page`} />
              </Field>
              <Field label={say("Cards open, days before", "কার্ড খোলে, কত দিন আগে")} error={e.opens_before} hint={opens ? say(`Opens on ${bnDate(opens)}`, `খুলবে ${bnDate(opens)}`) : undefined}>
                <input name="opens_before" inputMode="numeric" value={before} onChange={(x) => setBefore(x.target.value)} className={inputClass} required />
              </Field>
            </div>
            <Field label={say("Address of the routine's notice (if any)", "রুটিনের নোটিশের ঠিকানা (যদি থাকে)")} error={e.routine_url} hint={say("The app shows it as “Exam routine”. No dates are printed on the card.", "অ্যাপে “পরীক্ষার রুটিন” হিসেবে দেখাবে। কার্ডে কোনো তারিখ ছাপা হয় না।")}>
              <input type="url" name="routine_url" defaultValue={v.routine_url ?? ""} maxLength={500} placeholder="https://ittc.edu.bd/notices/…" className={inputClass} />
            </Field>
          </Part>
          <Part title={say("What a student needs for the card", "কার্ড পেতে যা যা লাগবে")}>
            <Tick name="need_fee" on={v.need_fee === "on"} label={say("Exam fee paid", "পরীক্ষার ফি পরিশোধ")} />
            <Tick name="need_dues" on={v.need_dues === "on"} label={say("Older dues clear", "আগের বকেয়া পরিশোধ")} hint={say("Every instalment due on or before the first exam day. Later ones do not count.", "পরীক্ষার প্রথম দিন পর্যন্ত যত কিস্তির তারিখ। পরেরগুলো ধরা হয় না।")} />
            <Tick name="need_photo" on={v.need_photo === "on"} label={say("Photo needed", "ছবি লাগবে")} hint={say("When off, a card without a photo leaves a space to paste one.", "বন্ধ থাকলে ছবি ছাড়া কার্ডে আঠা দিয়ে লাগানোর জায়গা থাকে।")} />
          </Part>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Part title={say("Subjects on the card", "কার্ডের বিষয়")}>
            {names.length ? (
              <div className="flex flex-col gap-3">
                {names.map((s) => (
                  <label key={s} className="flex items-start gap-3 text-[15px]">
                    <input type="checkbox" checked={chosen.includes(s)} onChange={() => toggle(s)} className="mt-1 size-4 shrink-0" />
                    <span className="min-w-0 break-words">{s}</span>
                  </label>
                ))}
              </div>
            ) : null}
            <p className="text-[13px] text-muted" aria-live="polite">
              {!batch
                ? say("Choose a batch: its LMS subjects come here.", "ব্যাচ বেছে নিন: LMS-এর বিষয়গুলো এখানে আসবে।")
                : asking === "asking"
                  ? say("Asking the LMS…", "LMS থেকে আনা হচ্ছে…")
                  : asking === "failed"
                    ? say("The college website did not answer. Write the subjects below.", "কলেজের ওয়েবসাইট সাড়া দেয়নি। নিচে বিষয় লিখে দিন।")
                    : asking === "none"
                      ? say("This batch has no subjects in the LMS. Write them below.", "LMS-এ এই ব্যাচের কোনো বিষয় নেই। নিচে লিখে দিন।")
                      : found.length
                        ? say("These come from the LMS subjects of this batch.", "LMS-এর এই ব্যাচের বিষয় থেকে এসেছে।")
                        : null}
            </p>
            <Field label={say("Another subject", "আরেকটা বিষয়")} error={e.subjects}>
              <span className="flex gap-2">
                <input
                  value={extra}
                  maxLength={150}
                  onChange={(x) => setExtra(x.target.value)}
                  onKeyDown={(x) => {
                    if (x.key === "Enter") {
                      x.preventDefault();
                      add();
                    }
                  }}
                  className={inputClass}
                />
                <button type="button" onClick={add} className={btn.secondary}>
                  {say("Add", "যোগ")}
                </button>
              </span>
            </Field>
          </Part>
          <Part title={say("Who may sit", "কে বসতে পারবে")}>
            <Field label={say("Class attendance, at least (%)", "ক্লাসে হাজিরা, অন্তত (%)")} error={e.min_attendance} hint={say("The list starts from this; you have the last word for each student. Empty: attendance is not looked at.", "তালিকা এটা দিয়ে শুরু হয়; প্রতি জনের শেষ সিদ্ধান্ত আপনার। খালি রাখলে হাজিরা দেখা হয় না।")}>
              <input name="min_attendance" inputMode="numeric" defaultValue={v.min_attendance ?? ""} className={inputClass} />
            </Field>
            <Field label={say("Count classes from (if any)", "যে দিন থেকে ক্লাস গোনা হবে (যদি থাকে)")} error={e.classes_from} hint={say("Empty: all classes so far.", "খালি রাখলে এ পর্যন্ত সব ক্লাস।")}>
              <input type="date" name="classes_from" defaultValue={v.classes_from ?? ""} max={today} className={inputClass} />
            </Field>
          </Part>
        </div>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText={say("Saving…", "সেভ হচ্ছে…")}>{exam ? say("Save", "সেভ করুন") : say("Next: who may sit", "পরের ধাপ: কে বসতে পারবে")}</SubmitButton>
      </div>
    </form>
  );
}
