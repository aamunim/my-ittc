"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { StudentFormState } from "@/app/(admin)/students/actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { BLOOD_GROUPS } from "@/lib/student-form";

export type CourseOption = { id: string; name: string };
export type BatchOption = { id: string; name: string; course_id: string };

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
};

export function StudentForm({
  action,
  courses,
  batches,
  defaults: initial = {},
  showStatus = false,
  cancelHref,
  submitLabel,
}: {
  action: (prev: StudentFormState, formData: FormData) => Promise<StudentFormState>;
  courses: CourseOption[];
  batches: BatchOption[];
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
      />
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <SubmitButton pendingText="সেভ হচ্ছে…">{submitLabel}</SubmitButton>
        <Link href={cancelHref} className={btn.secondary}>
          বাতিল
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
}: {
  defaults: StudentDefaults;
  errors: NonNullable<NonNullable<StudentFormState>["errors"]>;
  courses: CourseOption[];
  batches: BatchOption[];
  showStatus: boolean;
}) {
  const [courseId, setCourseId] = useState(defaults.course_id ?? "");
  const courseBatches = batches.filter((b) => b.course_id === courseId);

  return (
    <>
      <Field label="Student ID" hint="কার্ড আর বারকোডে যেটা থাকে, যেমন ITTC-24-0153" error={e.student_code}>
        {/* New IDs are saved in capitals, so they are shown so; on edit (showStatus) the ID is saved as typed. */}
        <input
          name="student_code"
          defaultValue={defaults.student_code}
          required
          maxLength={40}
          className={showStatus ? inputClass : `${inputClass} uppercase`}
        />
      </Field>
      <Field label="নাম" error={e.full_name}>
        <input name="full_name" defaultValue={defaults.full_name} required maxLength={120} className={inputClass} />
      </Field>
      <Field label="মোবাইল" hint="এই নম্বরে স্টুডেন্ট অ্যাপে ঢুকবেন" error={e.phone}>
        <input name="phone" type="tel" inputMode="tel" defaultValue={defaults.phone ?? ""} placeholder="01XXXXXXXXX" className={inputClass} />
      </Field>
      <Field label="অভিভাবকের নাম" error={e.guardian_name}>
        <input name="guardian_name" defaultValue={defaults.guardian_name ?? ""} maxLength={120} className={inputClass} />
      </Field>
      <Field label="অভিভাবকের মোবাইল" hint="এই নম্বরেও অ্যাপে হিসাব দেখা যাবে" error={e.guardian_phone}>
        <input
          name="guardian_phone"
          type="tel"
          inputMode="tel"
          defaultValue={defaults.guardian_phone ?? ""}
          placeholder="01XXXXXXXXX"
          className={inputClass}
        />
      </Field>
      <Field label="ভর্তির তারিখ" error={e.admitted_on}>
        <input name="admitted_on" type="date" defaultValue={defaults.admitted_on ?? ""} className={inputClass} />
      </Field>
      <Field label="রক্তের গ্রুপ" error={e.blood_group}>
        <select name="blood_group" defaultValue={defaults.blood_group ?? ""} className={inputClass}>
          <option value="">— জানা নেই —</option>
          {BLOOD_GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </Field>
      <Field label="কোর্স" error={e.course_id}>
        <select name="course_id" defaultValue={defaults.course_id ?? ""} onChange={(ev) => setCourseId(ev.target.value)} className={inputClass}>
          <option value="">— কোর্স নেই —</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="ব্যাচ" error={e.batch_id}>
        <select
          key={courseId}
          name="batch_id"
          defaultValue={courseBatches.some((b) => b.id === defaults.batch_id) ? (defaults.batch_id ?? "") : ""}
          disabled={!courseId}
          className={inputClass}
        >
          <option value="">— ব্যাচ নেই —</option>
          {courseBatches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>
      {showStatus ? (
        <Field label="অবস্থা" error={e.status}>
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
