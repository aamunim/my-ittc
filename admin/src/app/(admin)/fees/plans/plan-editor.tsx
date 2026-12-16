"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { MAX_INSTALLMENTS, rowTotal, type DueMode, type PlanDraft, type PlanErrors, type PlanRow } from "@/lib/fee-plan";
import { bnNumber, taka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import { useResponseKey } from "@/lib/use-response-key";
import type { PlanState } from "../actions";

export type HeadOption = { id: string; name: string; active: boolean };
export type CourseOption = { id: string; name: string };

// The plan editor. The whole plan travels as JSON in one hidden field, so the server checks
// and saves it in one go. After a failed save the editor comes back with what was typed.
export function PlanEditor({
  action,
  initial,
  heads,
  courses,
  studentsWithPlan,
}: {
  action: (prev: PlanState, formData: FormData) => Promise<PlanState>;
  initial: PlanDraft;
  heads: HeadOption[];
  courses: CourseOption[];
  studentsWithPlan: number;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const attempt = useResponseKey(state);
  const draft = state?.draft ?? initial;
  return (
    <EditorFields
      key={attempt}
      formAction={formAction}
      initial={draft}
      errors={state?.errors ?? {}}
      heads={heads}
      courses={courses}
      studentsWithPlan={studentsWithPlan}
    />
  );
}

function EditorFields({
  formAction,
  initial,
  errors,
  heads,
  courses,
  studentsWithPlan,
}: {
  formAction: (formData: FormData) => void;
  initial: PlanDraft;
  errors: PlanErrors;
  heads: HeadOption[];
  courses: CourseOption[];
  studentsWithPlan: number;
}) {
  const [draft, setDraft] = useState<PlanDraft>(initial);
  const headName = new Map(heads.map((h) => [h.id, h.name]));
  const addable = heads.filter((h) => h.active && !draft.heads.includes(h.id));
  const rowErrors = errors.rows ?? {};

  const set = (patch: Partial<PlanDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setRow = (i: number, patch: Partial<PlanRow>) =>
    setDraft((d) => ({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const setAmount = (i: number, head: string, value: string) =>
    setDraft((d) => ({
      ...d,
      rows: d.rows.map((r, j) => (j === i ? { ...r, amounts: { ...r.amounts, [head]: value } } : r)),
    }));
  const addRow = () =>
    setDraft((d) => ({
      ...d,
      rows: [...d.rows, { label: `কিস্তি ${bnNumber(d.rows.length + 1)}`, due: "", amounts: {} }],
    }));
  const removeRow = (i: number) => setDraft((d) => ({ ...d, rows: d.rows.filter((_, j) => j !== i) }));
  const moveRow = (i: number, by: -1 | 1) =>
    setDraft((d) => {
      const rows = [...d.rows];
      const j = i + by;
      if (j < 0 || j >= rows.length) return d;
      [rows[i], rows[j]] = [rows[j], rows[i]];
      return { ...d, rows };
    });
  const addHead = (id: string) => id && setDraft((d) => ({ ...d, heads: [...d.heads, id] }));
  const removeHead = (id: string) =>
    setDraft((d) => ({
      ...d,
      heads: d.heads.filter((h) => h !== id),
      rows: d.rows.map((r) => {
        const amounts = { ...r.amounts };
        delete amounts[id];
        return { ...r, amounts };
      }),
    }));
  const setMode = (mode: DueMode) =>
    setDraft((d) => (d.mode === mode ? d : { ...d, mode, rows: d.rows.map((r) => ({ ...r, due: "" })) }));

  const headTotal = (h: string) => draft.rows.reduce((s, r) => s + (parseAmount(r.amounts[h] ?? "") ?? 0), 0);
  const grand = draft.rows.reduce((s, r) => s + rowTotal(r, draft.heads), 0);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="draft" value={JSON.stringify(draft)} />
      {studentsWithPlan > 0 ? (
        <Notice tone="warn">
          এই প্ল্যান {bnNumber(studentsWithPlan)} জন স্টুডেন্টকে দেওয়া আছে। এখানে বদলালে শুধু এরপর যাদের দেওয়া হবে তাদের জন্য
          খাটবে; যাদের আগেই দেওয়া হয়েছে তাদের কিস্তি বদলাবে না।
        </Notice>
      ) : null}
      {errors.form ? <Notice tone="bad">{errors.form}</Notice> : null}

      <div className="grid gap-4 rounded-2xl border border-line bg-card p-5 md:grid-cols-3">
        <Field label="প্ল্যানের নাম" hint="যেমন নিয়মিত, এককালীন" error={errors.name}>
          <input value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} className={inputClass} />
        </Field>
        <Field label="কোর্স" error={errors.courseId}>
          <select value={draft.courseId} onChange={(e) => set({ courseId: e.target.value })} className={inputClass}>
            <option value="">— কোর্স বাছুন —</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="flex flex-col gap-1.5 text-sm">
          <legend className="pb-1.5 font-medium">কিস্তির তারিখ ঠিক হবে</legend>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input type="radio" checked={draft.mode === "offset"} onChange={() => setMode("offset")} className="size-4" />
            ভর্তির দিন থেকে কত দিন পর
          </label>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input type="radio" checked={draft.mode === "date"} onChange={() => setMode("date")} className="size-4" />
            নির্দিষ্ট তারিখে (সবার একই)
          </label>
        </fieldset>
      </div>

      <div className="rounded-2xl border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">কিস্তি</h2>
            <p className="text-sm text-muted">প্রতি কিস্তিতে কোন ফি-তে কত টাকা। খালি ঘর মানে ওই কিস্তিতে সেই ফি নেই।</p>
          </div>
          {addable.length > 0 ? (
            <label className="flex items-center gap-2 text-sm text-muted">
              ফি হেড যোগ করুন
              <select value="" onChange={(e) => addHead(e.target.value)} className={`${inputClass} h-10 w-auto`}>
                <option value="">— বাছুন —</option>
                {addable.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-2 [&_td]:py-2 [&_th]:border-b [&_th]:border-line [&_th]:bg-page [&_th]:px-2 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-[13px] [&_th]:font-semibold [&_th]:text-muted">
            <thead>
              <tr>
                <th className="w-8">#</th>
                <th className="min-w-40">কিস্তির নাম</th>
                <th className="min-w-28">{draft.mode === "offset" ? "ভর্তির পর (দিন)" : "শেষ তারিখ"}</th>
                {draft.heads.map((h) => (
                  <th key={h} className="min-w-28">
                    <span className="inline-flex items-center gap-1">
                      {headName.get(h) ?? "?"}
                      <button
                        type="button"
                        onClick={() => removeHead(h)}
                        aria-label={`${headName.get(h) ?? ""} কলাম সরান`}
                        className="rounded px-1 text-muted hover:text-bad"
                      >
                        ×
                      </button>
                    </span>
                  </th>
                ))}
                <th className="text-right">কিস্তির মোট</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {draft.rows.map((r, i) => (
                <FragmentRow key={i}>
                  <tr className={rowErrors[i] ? "bg-bad-soft/40" : undefined}>
                    <td className="text-muted">{bnNumber(i + 1)}</td>
                    <td>
                      <input
                        value={r.label}
                        onChange={(e) => setRow(i, { label: e.target.value })}
                        maxLength={80}
                        aria-label={`কিস্তি ${i + 1}-এর নাম`}
                        className={`${inputClass} h-10`}
                      />
                    </td>
                    <td>
                      {draft.mode === "offset" ? (
                        <input
                          value={r.due}
                          onChange={(e) => setRow(i, { due: e.target.value })}
                          inputMode="numeric"
                          maxLength={4}
                          aria-label={`কিস্তি ${i + 1}: ভর্তির কত দিন পর`}
                          className={`${inputClass} h-10 w-24`}
                        />
                      ) : (
                        <input
                          type="date"
                          value={r.due}
                          onChange={(e) => setRow(i, { due: e.target.value })}
                          aria-label={`কিস্তি ${i + 1}-এর শেষ তারিখ`}
                          className={`${inputClass} h-10`}
                        />
                      )}
                    </td>
                    {draft.heads.map((h) => (
                      <td key={h}>
                        <input
                          value={r.amounts[h] ?? ""}
                          onChange={(e) => setAmount(i, h, e.target.value)}
                          inputMode="decimal"
                          maxLength={14}
                          aria-label={`কিস্তি ${i + 1}: ${headName.get(h) ?? ""}`}
                          className={`${inputClass} h-10 w-28`}
                        />
                      </td>
                    ))}
                    <td className="text-right font-semibold whitespace-nowrap">{taka(rowTotal(r, draft.heads))}</td>
                    <td className="whitespace-nowrap">
                      <button type="button" onClick={() => moveRow(i, -1)} disabled={i === 0} aria-label={`কিস্তি ${i + 1} উপরে`} className="h-10 px-1.5 text-muted disabled:opacity-30">
                        ↑
                      </button>
                      <button type="button" onClick={() => moveRow(i, 1)} disabled={i === draft.rows.length - 1} aria-label={`কিস্তি ${i + 1} নিচে`} className="h-10 px-1.5 text-muted disabled:opacity-30">
                        ↓
                      </button>
                      <button type="button" onClick={() => removeRow(i)} className="h-10 px-2 text-bad">
                        সরান
                      </button>
                    </td>
                  </tr>
                  {rowErrors[i] ? (
                    <tr>
                      <td></td>
                      <td colSpan={draft.heads.length + 4} className="text-[13px] text-bad">
                        কিস্তি {bnNumber(i + 1)}: {rowErrors[i]}
                      </td>
                    </tr>
                  ) : null}
                </FragmentRow>
              ))}
              <tr className="bg-page font-semibold">
                <td></td>
                <td colSpan={2}>মোট</td>
                {draft.heads.map((h) => (
                  <td key={h}>{taka(headTotal(h))}</td>
                ))}
                <td className="text-right text-base whitespace-nowrap">{taka(grand)}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3">
          <button type="button" onClick={addRow} disabled={draft.rows.length >= MAX_INSTALLMENTS} className={btn.secondary}>
            + কিস্তি যোগ করুন
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <SubmitButton>সেভ করুন</SubmitButton>
        <Link href="/fees?tab=plans" className={btn.secondary}>
          বাতিল
        </Link>
      </div>
    </form>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
