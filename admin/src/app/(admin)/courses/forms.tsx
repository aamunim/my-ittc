"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Notice, btn, inputClass } from "@/components/ui";
import { addBatch, addCourse } from "./actions";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

// After an error React resets the form; the name comes back as its default so it is not lost.
export function AddCourseForm({ campuses }: { campuses: { id: string; name: string }[] }) {
  const [state, action] = useActionState(addCourse, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {campuses.length > 1 ? (
          <select name="campus_id" aria-label={say("Campus", "ক্যাম্পাস")} defaultValue={campuses[0].id} className={`${inputClass} w-auto`}>
            {campuses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
        <label className="sr-only" htmlFor="course-name">
          {say("Name of the new course", "নতুন কোর্সের নাম")}
        </label>
        <input id="course-name" name="name" defaultValue={state?.value} required maxLength={120} placeholder={say("Name of the new course", "নতুন কোর্সের নাম")} className={`${inputClass} flex-1`} />
        <SubmitButton className={btn.primary}>{say("Add the course", "কোর্স যোগ করুন")}</SubmitButton>
      </div>
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
      {state?.ok ? <SuccessNotice>{state.ok}</SuccessNotice> : null}
    </form>
  );
}

export function AddBatchForm({ courseId, courseName }: { courseId: string; courseName: string }) {
  const [state, action] = useActionState(addBatch, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="course_id" value={courseId} />
      <div className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor={`batch-${courseId}`}>
          {say(`New batch in ${courseName}`, `${courseName}-এ নতুন ব্যাচ`)}
        </label>
        <input id={`batch-${courseId}`} name="name" defaultValue={state?.value} required maxLength={60} placeholder={say("New batch, such as Batch 3", "নতুন ব্যাচ, যেমন ব্যাচ ৩")} className={`${inputClass} h-10 flex-1`} />
        <SubmitButton className={`${btn.secondary} h-10`}>{say("Add the batch", "ব্যাচ যোগ করুন")}</SubmitButton>
      </div>
      {state?.error ? <Notice tone="bad">{state.error}</Notice> : null}
    </form>
  );
}
