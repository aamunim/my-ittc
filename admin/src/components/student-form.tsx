"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { StudentFormState } from "@/app/(admin)/students/actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { BLOOD_GROUPS } from "@/lib/student-form";
import { plural, say } from "@/lib/say";

export type CourseOption = { id: string; name: string };
export type BatchOption = { id: string; name: string; course_id: string };
/** A course's plan, for choosing one when adding a student. */
export type PlanChoice = { id: string; name: string; course_id: string; total: number; installments: number };

export type StudentDefaults = {
  student_code?: string;
  full_name?: string;
  phone?: string | null;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  admitted_on?: string | null;
  blood_group?: string | null;
  status?: string;
  fee_plan?: string;
};

export function StudentForm({
  action,
  courses,
  batches,
  defaults: initial = {},
  showStatus = false,
  cancelHref,
  submitLabel,
  plans,
}: {
  action: (prev: StudentFormState, formData: FormData) => Promise<StudentFormState>;
  courses: CourseOption[];
  batches: BatchOption[];
  /** New students only: the plans to choose from (each course's own). */
  plans?: PlanChoice[];
  defaults?: StudentDefaults;
  showStatus?: boolean;
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // After a failed save, show what was typed rather than the saved values. React resets a form
  // after its action, and selects only take their default when mounted, so the fields mount
  // afresh with the typed values. Every field is uncontrolled (defaultValue) for the same reason:
  // the reset puts a field back to its default, and would blank a controlled select.
  const defaults: StudentDefaults = state?.values ? { ...initial, ...state.values } : initial;
  const attempt = state?.values ? JSON.stringify(state.values) : "initial";

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      {state?.message ? (
        <div className="sm:col-span-2">
          <Notice tone="bad">{state.message}</Notice>
        </div>
      ) : null}
      <StudentFields
        key={attempt}
        defaults={defaults}
        errors={state?.errors ?? {}}
        courses={courses}
        batches={batches}
        showStatus={showStatus}
        plans={plans}
      />
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <SubmitButton pendingText={say("Saving…", "সেভ হচ্ছে…")}>{submitLabel}</SubmitButton>
        <Link href={cancelHref} className={btn.secondary}>
          {say("Cancel", "বাতিল")}
        </Link>
      </div>
    </form>
  );
}

function StudentFields({
  defaults,
  errors: e,
  courses,
  batches,
  showStatus,
  plans,
}: {
  defaults: StudentDefaults;
  errors: NonNullable<NonNullable<StudentFormState>["errors"]>;
  courses: CourseOption[];
  batches: BatchOption[];
  showStatus: boolean;
  plans?: PlanChoice[];
}) {
  const [courseId, setCourseId] = useState(defaults.course_id ?? "");
  const courseBatches = batches.filter((b) => b.course_id === courseId);
  const coursePlans = (plans ?? []).filter((p) => p.course_id === courseId);
  const planDefault =
    defaults.fee_plan === "own" || coursePlans.some((p) => p.id === defaults.fee_plan) ? (defaults.fee_plan ?? "") : "";

  return (
    <>
      <Field label="Student ID" hint={say("As on the card and barcode, such as ITTC-24-0153", "কার্ড আর বারকোডে যেটা থাকে, যেমন ITTC-24-0153")} error={e.student_code}>
        {/* New IDs are saved in capitals, so they are shown so; on edit (showStatus) the ID is saved as typed. */}
        <input
          name="student_code"
          defaultValue={defaults.student_code}
          required
          maxLength={40}
          className={showStatus ? inputClass : `${inputClass} uppercase`}
        />
      </Field>
      <Field label={say("Name", "নাম")} error={e.full_name}>
        <input name="full_name" defaultValue={defaults.full_name} required maxLength={120} className={inputClass} />
      </Field>
      <Field label={say("Mobile", "মোবাইল")} hint={say("The student enters the app with this number", "এই নম্বরে স্টুডেন্ট অ্যাপে ঢুকবেন")} error={e.phone}>
        <input name="phone" type="tel" inputMode="tel" defaultValue={defaults.phone ?? ""} placeholder="01XXXXXXXXX" className={inputClass} />
      </Field>
      <Field label={say("Guardian's name", "অভিভাবকের নাম")} error={e.guardian_name}>
        <input name="guardian_name" defaultValue={defaults.guardian_name ?? ""} maxLength={120} className={inputClass} />
      </Field>
      <Field label={say("Guardian's mobile", "অভিভাবকের মোবাইল")} hint={say("SMS about dues goes here first. Only the student's own number signs in to the app", "বকেয়ার SMS আগে এই নম্বরে যায়। অ্যাপে ঢোকা যায় শুধু স্টুডেন্টের নিজের নম্বরে")} error={e.guardian_phone}>
        <input
          name="guardian_phone"
          type="tel"
          inputMode="tel"
          defaultValue={defaults.guardian_phone ?? ""}
          placeholder="01XXXXXXXXX"
          className={inputClass}
        />
      </Field>
      <Field label={say("Admission date", "ভর্তির তারিখ")} error={e.admitted_on}>
        <input name="admitted_on" type="date" defaultValue={defaults.admitted_on ?? ""} className={inputClass} />
      </Field>
      <Field label={say("Blood group", "রক্তের গ্রুপ")} error={e.blood_group}>
        <select name="blood_group" defaultValue={defaults.blood_group ?? ""} className={inputClass}>
          <option value="">{say("— Not known —", "— জানা নেই —")}</option>
          {BLOOD_GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </Field>
      <Field label={say("Course", "কোর্স")} error={e.course_id}>
        <select name="course_id" defaultValue={defaults.course_id ?? ""} onChange={(ev) => setCourseId(ev.target.value)} className={inputClass}>
          <option value="">{say("— No course —", "— কোর্স নেই —")}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={say("Batch", "ব্যাচ")} error={e.batch_id}>
        <select
          key={courseId}
          name="batch_id"
          defaultValue={courseBatches.some((b) => b.id === defaults.batch_id) ? (defaults.batch_id ?? "") : ""}
          disabled={!courseId}
          className={inputClass}
        >
          <option value="">{say("— No batch —", "— ব্যাচ নেই —")}</option>
          {courseBatches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>
      {plans ? (
        <Field
          label={say("Fee plan", "ফি প্ল্যান")}
          hint={
            courseId
              ? say("Plans of this course. Students of the same batch can have different plans.", "এই কোর্সের প্ল্যান। একই ব্যাচে একেকজনকে একেক প্ল্যান দেওয়া যায়।")
              : say("Choose the course first.", "আগে কোর্স বাছুন।")
          }
          error={e.fee_plan}
        >
          <select key={courseId} name="fee_plan" defaultValue={planDefault} disabled={!courseId} className={inputClass}>
            <option value="">{say("— Later —", "— পরে দেব —")}</option>
            {coursePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {say(`${p.name} · ${taka(p.total)} · ${bnNumber(p.installments)} ${plural(bnNumber(p.installments), "instalment", "instalments")}`, `${p.name} · ${taka(p.total)} · ${bnNumber(p.installments)} কিস্তি`)}
              </option>
            ))}
            <option value="own">{say("Own plan… (only for this student)", "নিজস্ব প্ল্যান… (শুধু এই স্টুডেন্টের জন্য)")}</option>
          </select>
        </Field>
      ) : null}
      {showStatus ? (
        <Field label={say("Status", "অবস্থা")} error={e.status}>
          <select name="status" defaultValue={defaults.status ?? "active"} className={inputClass}>
            {Object.entries(STUDENT_STATUS_NAMES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
    </>
  );
}
