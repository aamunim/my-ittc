"use client";

import Link from "next/link";
import { useActionState, useState, type KeyboardEvent } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { MAX_INSTALLMENTS, rowTotal, type DueMode, type PlanDraft, type PlanErrors, type PlanRow } from "@/lib/fee-plan";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { parseAmount, parseDays } from "@/lib/money";
import { EVERY, MAX_BUILD, ROUNDS, buildRows, planWarnings, previewDates, type Every, type Round, instalmentName } from "@/lib/plan-builder";
import { useResponseKey } from "@/lib/use-response-key";
import { plural, say } from "@/lib/say";
import type { PlanState } from "../actions";

export type HeadOption = { id: string; code: string; name: string; active: boolean };
export type CourseOption = { id: string; name: string };
// "new" for a plan not saved yet; else the saved plan's state.
export type PlanEditState = "new" | "active" | "draft" | "off";
// A plan for one student only, started from one of the course's plans: no name or course to
// pick, but a reason and a start date, and the difference from the base plan is shown.
export type OwnPlanOptions = { baseName: string; baseTotal: number; defaultStart: string; cancelHref: string };

// The plan editor. The whole plan travels as JSON in one hidden field, so the server checks
// and saves it in one go. After a failed save the editor comes back with what was typed.
export function PlanEditor({
  action,
  initial,
  heads,
  courses,
  studentsWithPlan,
  today,
  state,
  own,
}: {
  action: (prev: PlanState, formData: FormData) => Promise<PlanState>;
  initial: PlanDraft;
  heads: HeadOption[];
  courses: CourseOption[];
  studentsWithPlan: number;
  today: string;
  state: PlanEditState;
  own?: OwnPlanOptions;
}) {
  const [result, formAction] = useActionState(action, undefined);
  const attempt = useResponseKey(result);
  const draft = result?.draft ?? initial;
  return (
    <EditorFields
      key={attempt}
      formAction={formAction}
      initial={draft}
      errors={result?.errors ?? {}}
      heads={heads}
      courses={courses}
      studentsWithPlan={studentsWithPlan}
      today={today}
      state={state}
      own={own}
      ownValues={result?.own}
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
  today,
  state,
  own,
  ownValues,
}: {
  formAction: (formData: FormData) => void;
  initial: PlanDraft;
  errors: PlanErrors;
  heads: HeadOption[];
  courses: CourseOption[];
  studentsWithPlan: number;
  today: string;
  state: PlanEditState;
  own?: OwnPlanOptions;
  ownValues?: { reason: string; start: string };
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
      rows: [...d.rows, { label: instalmentName(d.rows.length + 1), due: "", amounts: {} }],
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
  const setMode = (mode: DueMode) => setDraft((d) => (d.mode === mode ? d : { ...d, mode, rows: d.rows.map((r) => ({ ...r, due: "" })) }));

  // Copy a row's amounts onto the next row, adding one if it is the last.
  const copyDown = (i: number) =>
    setDraft((d) => {
      const rows = [...d.rows];
      if (i + 1 >= rows.length) {
        if (rows.length >= MAX_INSTALLMENTS) return d;
        rows.push({ label: instalmentName(rows.length + 1), due: "", amounts: {} });
      }
      rows[i + 1] = { ...rows[i + 1], amounts: { ...rows[i].amounts } };
      return { ...d, rows };
    });
  // Enter in an amount cell goes to the same cell one row down, instead of sending the form.
  const nextCell = (e: KeyboardEvent<HTMLInputElement>, i: number, h: string) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.currentTarget.form?.querySelector<HTMLInputElement>(`input[data-cell="${i + 1}:${h}"]`)?.focus();
  };
  const build = (rows: PlanRow[], add: string[]) =>
    setDraft((d) => ({ ...d, heads: [...d.heads, ...add.filter((h) => h && !d.heads.includes(h))], rows }));
  const warnings = planWarnings(draft, today);
  const preview = previewDates(draft, today);

  const headTotal = (h: string) => draft.rows.reduce((s, r) => s + (parseAmount(r.amounts[h] ?? "") ?? 0), 0);
  const grand = draft.rows.reduce((s, r) => s + rowTotal(r, draft.heads), 0);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="draft" value={JSON.stringify(draft)} />
      {studentsWithPlan > 0 ? (
        <Notice tone="warn">
          {say(`${bnNumber(studentsWithPlan)} ${plural(bnNumber(studentsWithPlan), "student has", "students have")} this plan. Changes here apply only to those who get it from now on; the instalments of those who already have it do not change.`, `এই প্ল্যান ${bnNumber(studentsWithPlan)} জন স্টুডেন্টকে দেওয়া আছে। এখানে বদলালে শুধু এরপর যাদের দেওয়া হবে তাদের জন্য খাটবে; যাদের আগেই দেওয়া হয়েছে তাদের কিস্তি বদলাবে না।`)}
        </Notice>
      ) : null}
      {state === "draft" ? (
        <Notice tone="warn">{say("This is a draft: it cannot be given to anyone until it is turned on. When it is ready, press “Save and turn on”.", "এটা খসড়া: চালু না করা পর্যন্ত কাউকে দেওয়া যাবে না। তৈরি হলে “সেভ ও চালু করুন” চাপুন।")}</Notice>
      ) : null}
      {errors.form ? <Notice tone="bad">{errors.form}</Notice> : null}

      <div className="grid gap-4 rounded-2xl border border-line bg-card p-5 md:grid-cols-3">
        {own ? (
          <>
            <Field label={say("Reason", "কারণ")} hint={say("For example scholarship, exam only, earlier agreement", "যেমন বৃত্তি, শুধু পরীক্ষা, আগের চুক্তি")} error={errors.reason}>
              <input name="reason" defaultValue={ownValues?.reason ?? ""} maxLength={300} required className={inputClass} />
            </Field>
            <Field label={say("Count instalments from", "কিস্তি গোনা শুরু")} hint={say("The days after admission are counted from this date", "ভর্তির পর কত দিন, এই তারিখ থেকে গোনা হবে")} error={errors.start}>
              <input type="date" name="start_on" defaultValue={ownValues?.start ?? own.defaultStart} className={inputClass} />
            </Field>
          </>
        ) : (
          <>
            <Field label={say("Name of the plan", "প্ল্যানের নাম")} hint={say("For example Regular, One payment", "যেমন নিয়মিত, এককালীন")} error={errors.name}>
              <input value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} className={inputClass} />
            </Field>
            <Field label={say("Course", "কোর্স")} error={errors.courseId}>
              <select value={draft.courseId} onChange={(e) => set({ courseId: e.target.value })} className={inputClass}>
                <option value="">{say("— Choose a course —", "— কোর্স বাছুন —")}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        <fieldset className="flex flex-col gap-1.5 text-sm">
          <legend className="pb-1.5 font-medium">{say("Instalment dates are set by", "কিস্তির তারিখ ঠিক হবে")}</legend>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input type="radio" checked={draft.mode === "offset"} onChange={() => setMode("offset")} className="size-4" />
            {say("Days after the admission day", "ভর্তির দিন থেকে কত দিন পর")}
          </label>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input type="radio" checked={draft.mode === "date"} onChange={() => setMode("date")} className="size-4" />
            {say("Fixed dates (the same for all)", "নির্দিষ্ট তারিখে (সবার একই)")}
          </label>
        </fieldset>
      </div>

      <QuickBuild
        key={draft.mode}
        mode={draft.mode}
        heads={heads}
        draftHeads={draft.heads}
        hasAmounts={grand > 0}
        today={today}
        onBuild={build}
      />

      <div className="rounded-2xl border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">{say("Instalments", "কিস্তি")}</h2>
            <p className="text-sm text-muted">{say("How much for which fee in each instalment. An empty box means that fee is not in that instalment.", "প্রতি কিস্তিতে কোন ফি-তে কত টাকা। খালি ঘর মানে ওই কিস্তিতে সেই ফি নেই।")}</p>
          </div>
          {addable.length > 0 ? (
            <label className="flex items-center gap-2 text-sm text-muted">
              {say("Add a fee head", "ফি হেড যোগ করুন")}
              <select value="" onChange={(e) => addHead(e.target.value)} className={`${inputClass} h-10 w-auto`}>
                <option value="">{say("— Choose —", "— বাছুন —")}</option>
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
                <th className="min-w-40">{say("Name of the instalment", "কিস্তির নাম")}</th>
                <th className="min-w-28">{draft.mode === "offset" ? say("After admission (days)", "ভর্তির পর (দিন)") : say("Due date", "শেষ তারিখ")}</th>
                {draft.heads.map((h) => (
                  <th key={h} className="min-w-28">
                    <span className="inline-flex items-center gap-1">
                      {headName.get(h) ?? "?"}
                      <button
                        type="button"
                        onClick={() => removeHead(h)}
                        aria-label={say(`Remove the column ${headName.get(h) ?? ""}`, `${headName.get(h) ?? ""} কলাম সরান`)}
                        className="rounded px-1 text-muted hover:text-bad"
                      >
                        ×
                      </button>
                    </span>
                  </th>
                ))}
                <th className="text-right">{say("Instalment total", "কিস্তির মোট")}</th>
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
                        aria-label={say(`Name of instalment ${i + 1}`, `কিস্তি ${i + 1}-এর নাম`)}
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
                          aria-label={say(`Instalment ${i + 1}: days after admission`, `কিস্তি ${i + 1}: ভর্তির কত দিন পর`)}
                          className={`${inputClass} h-10 w-24`}
                        />
                      ) : (
                        <input
                          type="date"
                          value={r.due}
                          onChange={(e) => setRow(i, { due: e.target.value })}
                          aria-label={say(`Due date of instalment ${i + 1}`, `কিস্তি ${i + 1}-এর শেষ তারিখ`)}
                          className={`${inputClass} h-10`}
                        />
                      )}
                    </td>
                    {draft.heads.map((h) => (
                      <td key={h}>
                        <input
                          value={r.amounts[h] ?? ""}
                          onChange={(e) => setAmount(i, h, e.target.value)}
                          onKeyDown={(e) => nextCell(e, i, h)}
                          data-cell={`${i}:${h}`}
                          inputMode="decimal"
                          maxLength={14}
                          aria-label={say(`Instalment ${i + 1}: ${headName.get(h) ?? ""}`, `কিস্তি ${i + 1}: ${headName.get(h) ?? ""}`)}
                          className={`${inputClass} h-10 w-28`}
                        />
                      </td>
                    ))}
                    <td className="text-right font-semibold whitespace-nowrap">{taka(rowTotal(r, draft.heads))}</td>
                    <td className="whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => moveRow(i, -1)}
                        disabled={i === 0}
                        aria-label={say(`Move instalment ${i + 1} up`, `কিস্তি ${i + 1} উপরে`)}
                        className="h-10 px-1.5 text-muted disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRow(i, 1)}
                        disabled={i === draft.rows.length - 1}
                        aria-label={say(`Move instalment ${i + 1} down`, `কিস্তি ${i + 1} নিচে`)}
                        className="h-10 px-1.5 text-muted disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => copyDown(i)}
                        disabled={i + 1 >= MAX_INSTALLMENTS}
                        title={say("Copy this instalment's amounts to those below", "এই কিস্তির টাকা নিচের কিস্তিতে কপি করুন")}
                        aria-label={say(`Copy the amounts of instalment ${i + 1} down`, `কিস্তি ${i + 1}-এর টাকা নিচে কপি`)}
                        className="h-10 px-1.5 text-muted hover:text-accent disabled:opacity-30"
                      >
                        ↧
                      </button>
                      <button type="button" onClick={() => removeRow(i)} className="h-10 px-2 text-bad">
                        {say("Remove", "সরান")}
                      </button>
                    </td>
                  </tr>
                  {rowErrors[i] ? (
                    <tr>
                      <td></td>
                      <td colSpan={draft.heads.length + 4} className="text-[13px] text-bad">
                        {say(`Instalment ${bnNumber(i + 1)}: ${rowErrors[i]}`, `কিস্তি ${bnNumber(i + 1)}: ${rowErrors[i]}`)}
                      </td>
                    </tr>
                  ) : null}
                </FragmentRow>
              ))}
              <tr className="bg-page font-semibold">
                <td></td>
                <td colSpan={2}>{say("Total", "মোট")}</td>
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
            {say("+ Add an instalment", "+ কিস্তি যোগ করুন")}
          </button>
          <span className="ml-3 text-xs text-muted">{say("Enter goes to the box below; ↧ copies the amounts to the instalments below.", "টাকার ঘরে Enter চাপলে নিচের ঘরে যায়; ↧ দিয়ে টাকা নিচের কিস্তিতে কপি হয়।")}</span>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section aria-label={say("What the student will see", "স্টুডেন্ট কী দেখবে")} className="rounded-2xl border border-line bg-card p-5">
          <h2 className="font-semibold">{say("What the student will see", "স্টুডেন্ট কী দেখবে")}</h2>
          <p className="text-[13px] text-muted">
            {draft.mode === "offset" ? say(`If someone is admitted or gets the plan today (${bnDate(today)}):`, `আজ (${bnDate(today)}) কেউ ভর্তি হলে বা প্ল্যান পেলে:`) : say("The same dates for all:", "সবার জন্য একই তারিখ:")}
          </p>
          <ol className="mt-2 flex flex-col text-sm">
            {preview.map((p, i) => (
              <li key={i} className="flex gap-3 border-b border-line py-1.5 last:border-0">
                <span className={`w-36 flex-none ${p.date && p.date < today ? "text-warn" : "text-muted"}`}>
                  {p.date ? bnDate(p.date) : say("No date", "তারিখ নেই")}
                </span>
                <span className="min-w-0 flex-1 truncate">{p.label}</span>
                <b className="whitespace-nowrap">{taka(p.total)}</b>
              </li>
            ))}
          </ol>
          {preview.length > 0 ? (
            <p className="mt-2 text-sm">
              {say("Total ", "মোট ")}<b>{taka(grand)}</b>
              {draft.mode === "offset" && preview.at(-1)?.date ? (
                <span className="text-muted">{say(` · last instalment ${bnDate(preview.at(-1)?.date)}`, ` · শেষ কিস্তি ${bnDate(preview.at(-1)?.date)}`)}</span>
              ) : null}
            </p>
          ) : null}
        </section>
        <section aria-label={say("Check", "যাচাই")} className="rounded-2xl border border-line bg-card p-5">
          <h2 className="font-semibold">{say("Check", "যাচাই")}</h2>
          {warnings.length === 0 ? (
            <p className="mt-2 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{say("✓ The dates are in order and every instalment has an amount.", "✓ তারিখ ক্রমানুসারে আছে, প্রতিটি কিস্তিতে টাকা আছে।")}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1.5">
              {warnings.map((w) => (
                <li key={w} className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
                  {w}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted">{say("These are only warnings; everything is checked again when you save.", "এগুলো সতর্কতা; সেভ করার সময় পুরো যাচাই আবার হবে।")}</p>
        </section>
      </div>

      {own ? (
        <Notice tone={grand < own.baseTotal ? "warn" : "info"}>
          {say(`Usual plan (${own.baseName}) ${taka(own.baseTotal)} · this student's plan `, `মূল প্ল্যান (${own.baseName}) ${taka(own.baseTotal)} · এই স্টুডেন্টের প্ল্যান `)}<b>{taka(grand)}</b>
          {grand < own.baseTotal
            ? say(` · ${taka(Math.round((own.baseTotal - grand) * 100) / 100)} less. If it is less by more than the discount limit, the plan goes for approval and applies after that.`, ` · ${taka(Math.round((own.baseTotal - grand) * 100) / 100)} কম। ছাড়ের সীমার বেশি কম হলে প্ল্যানটি অনুমোদনে যাবে, অনুমোদনের পর বসবে।`)
            : grand > own.baseTotal
              ? say(` · ${taka(Math.round((grand - own.baseTotal) * 100) / 100)} more.`, ` · ${taka(Math.round((grand - own.baseTotal) * 100) / 100)} বেশি।`)
              : say(" · the same.", " · সমান।")}
        </Notice>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {own ? (
          <SubmitButton>{say("Give a plan", "প্ল্যান দিন")}</SubmitButton>
        ) : state === "new" ? (
          <>
            <SubmitButton name="as" value="activate">
              {say("Save and turn on", "সেভ ও চালু করুন")}
            </SubmitButton>
            <SubmitButton name="as" value="draft" className={btn.secondary}>
              {say("Save as a draft", "খসড়া হিসেবে সেভ")}
            </SubmitButton>
          </>
        ) : state === "draft" ? (
          <>
            <SubmitButton name="as" value="activate">
              {say("Save and turn on", "সেভ ও চালু করুন")}
            </SubmitButton>
            <SubmitButton name="as" value="draft" className={btn.secondary}>
              {say("Save (stays a draft)", "সেভ (খসড়া থাকবে)")}
            </SubmitButton>
          </>
        ) : (
          <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
        )}
        <Link href={own?.cancelHref ?? "/fees?tab=plans"} className={btn.secondary}>
          {say("Cancel", "বাতিল")}
        </Link>
      </div>
    </form>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

// "Quick build": a total spread over some installments fills the table; the rows can be changed
// by hand afterwards. It replaces the rows there are, after asking if they have amounts.
function QuickBuild({
  mode,
  heads,
  draftHeads,
  hasAmounts,
  today,
  onBuild,
}: {
  mode: DueMode;
  heads: HeadOption[];
  draftHeads: string[];
  hasAmounts: boolean;
  today: string;
  onBuild: (rows: PlanRow[], addHeads: string[]) => void;
}) {
  const usable = heads.filter((h) => h.active);
  const byCode = (code: string) => usable.find((h) => h.code === code)?.id;
  const [total, setTotal] = useState("");
  const [totalHead, setTotalHead] = useState(byCode("TUITION") ?? draftHeads[0] ?? usable[0]?.id ?? "");
  const [count, setCount] = useState("4");
  const [every, setEvery] = useState<Every>("1m");
  const [start, setStart] = useState(today);
  const [firstHead, setFirstHead] = useState(byCode("ADMISSION") ?? "");
  const [firstAmount, setFirstAmount] = useState("");
  const [round, setRound] = useState<Round>(100);
  const [error, setError] = useState("");

  const apply = () => {
    const n = parseDays(count);
    const t = parseAmount(total);
    const extra = firstAmount.trim() ? parseAmount(firstAmount) : 0;
    if (t === null) return setError(say("Enter the total amount correctly.", "মোট টাকা ঠিক করে লিখুন।"));
    if (n === null || n < 1 || n > MAX_BUILD) return setError(say(`Enter from 1 to ${bnNumber(MAX_BUILD)} instalments.`, `কিস্তি ১ থেকে ${bnNumber(MAX_BUILD)}টি দিন।`));
    if (extra === null) return setError(say("Enter the first instalment's amount correctly, or leave it empty.", "প্রথম কিস্তির টাকা ঠিক করে লিখুন, বা খালি রাখুন।"));
    const rows = buildRows({ mode, count: n, every, start, total: t, totalHead, firstHead, firstAmount: extra, round });
    if (!rows) return setError(mode === "date" ? say("Enter the date of the first instalment.", "প্রথম কিস্তির তারিখ দিন।") : say("Choose a fee head.", "ফি হেড বাছুন।"));
    if (hasAmounts && !window.confirm(say("The present instalments will be cleared and a new table made. Go on?", "এখনকার কিস্তিগুলো মুছে নতুন ছক বসবে। চালিয়ে যাবেন?"))) return;
    setError("");
    onBuild(rows, [firstHead && extra ? firstHead : "", totalHead]);
  };

  const field = `${inputClass} h-10`;
  return (
    <details open={!hasAmounts} className="rounded-2xl border border-dashed border-accent bg-accent-soft p-4 [&[open]>summary]:mb-3">
      <summary className="cursor-pointer font-semibold">
        {say("⚡ Make it quickly ", "⚡ দ্রুত বানান ")}
        <span className="text-sm font-normal text-muted">{say("Give the total and the number of instalments and the table fills itself; you can change it by hand after that.", "মোট টাকা আর কিস্তি দিলে ছক নিজে ভরে যাবে, পরে হাতে বদলাতে পারবেন।")}</span>
      </summary>
      <div className="flex flex-wrap items-end gap-3 text-[13px] text-muted">
        <label className="flex flex-col gap-1">
          {say("Total amount", "মোট টাকা")}
          <input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" maxLength={14} className={`${field} w-32!`} />
        </label>
        <label className="flex flex-col gap-1">
          {say("For which fee", "কোন ফি-তে")}
          <select value={totalHead} onChange={(e) => setTotalHead(e.target.value)} className={`${field} w-auto!`}>
            {usable.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {say("Instalments", "কিস্তি")}
          <input value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" maxLength={2} className={`${field} w-16!`} />
        </label>
        <label className="flex flex-col gap-1">
          {say("Gap", "ব্যবধান")}
          <select value={every} onChange={(e) => setEvery(e.target.value as Every)} className={`${field} w-auto!`}>
            {(Object.keys(EVERY) as Every[]).map((k) => (
              <option key={k} value={k}>
                {EVERY[k]}
              </option>
            ))}
          </select>
        </label>
        {mode === "date" ? (
          <label className="flex flex-col gap-1">
            {say("Date of the first instalment", "প্রথম কিস্তির তারিখ")}
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${field} w-auto!`} />
          </label>
        ) : null}
        <label className="flex flex-col gap-1">
          {say("Extra in the first instalment", "প্রথম কিস্তিতে আলাদা")}
          <span className="flex gap-1">
            <select
              value={firstHead}
              onChange={(e) => setFirstHead(e.target.value)}
              aria-label={say("Fee in the first instalment", "প্রথম কিস্তির ফি")}
              className={`${field} w-auto!`}
            >
              <option value="">{say("— None —", "— নেই —")}</option>
              {usable.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
            <input
              value={firstAmount}
              onChange={(e) => setFirstAmount(e.target.value)}
              disabled={!firstHead}
              inputMode="decimal"
              maxLength={14}
              placeholder={say("Amount", "টাকা")}
              aria-label={say("Extra amount in the first instalment", "প্রথম কিস্তির আলাদা টাকা")}
              className={`${field} w-28!`}
            />
          </span>
        </label>
        <label className="flex flex-col gap-1">
          {say("Round to", "রাউন্ড")}
          <select value={round} onChange={(e) => setRound(Number(e.target.value) as Round)} className={`${field} w-auto!`}>
            {ROUNDS.map((r) => (
              <option key={r} value={r}>
                {r === 1 ? say("৳1", "১ টাকায়") : say(`৳${bnNumber(r)}`, `${bnNumber(r)} টাকায়`)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={apply} className={`${btn.primary} h-10`}>
          {say("Fill the table", "ছক ভরুন")}
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">
        {say(`If it does not divide evenly, the rest goes to the last instalment.${mode === "offset" ? " The first instalment is on the admission day; 1 month means 30 days." : ""}`, `ভাগ সমান না হলে বাড়তি টাকা শেষ কিস্তিতে যায়।${mode === "offset" ? " প্রথম কিস্তি ভর্তির দিন; ১ মাস মানে ৩০ দিন।" : ""}`)}
      </p>
      {error ? <p className="mt-1 text-sm text-bad">{error}</p> : null}
    </details>
  );
}
