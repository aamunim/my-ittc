"use client";

import Link from "next/link";
import { useState } from "react";
import type { MoneyFormState } from "@/app/(admin)/fees/money-actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { discountNeedsApproval } from "@/lib/approvals";
import { ruleValueText, suggestedAmount, type DiscountRule } from "@/lib/discount-rules";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { addDays, parseAmount, parseDate } from "@/lib/money";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import { SuccessNotice } from "@/components/toast";
import { plural, say } from "@/lib/say";

type Action = (prev: MoneyFormState, formData: FormData) => Promise<MoneyFormState>;

function useMoneyAction(action: Action) {
  return useSafeAction<MoneyFormState>(action);
}

export type PlanOption = {
  id: string;
  name: string;
  total: number;
  rows: { label: string; due_offset_days: number | null; due_on: string | null; total: number }[];
};
// amount: the head's usual amount, filled in when it is picked (charge forms only).
export type HeadOption = { id: string; name: string; amount?: number | null };

function dueOf(row: PlanOption["rows"][number], start: string): string {
  return row.due_on ?? addDays(start, row.due_offset_days ?? 0);
}

function Preview({ plan, start, today }: { plan: PlanOption; start: string; today: string }) {
  const late = plan.rows.filter((r) => dueOf(r, start) < today).length;
  return (
    <div className="flex flex-col gap-2">
      <div className="font-medium">{say("What will be made", "যা তৈরি হবে")}</div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_th]:border-b [&_th]:border-line [&_th]:bg-page [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-[13px] [&_th]:text-muted">
          <thead>
            <tr>
              <th>{say("Instalment", "কিস্তি")}</th>
              <th>{say("Due date", "শেষ তারিখ")}</th>
              <th className="text-right">{say("Amount", "টাকা")}</th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((r, i) => {
              const due = dueOf(r, start);
              return (
                <tr key={i}>
                  <td>{r.label}</td>
                  <td>
                    {bnDate(due)} {due < today ? <span className="text-[13px] text-bad">{say("· overdue", "· মেয়াদ পার")}</span> : null}
                  </td>
                  <td className="text-right">{taka(r.total)}</td>
                </tr>
              );
            })}
            <tr className="font-semibold">
              <td colSpan={2}>{say("The total due will rise by", "মোট বাকি বাড়বে")}</td>
              <td className="text-right">{taka(plan.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {late > 0 ? (
        <Notice tone="warn">
          {say(`${bnNumber(late)} ${plural(bnNumber(late), "instalment has a date", "instalments have dates")} before today; ${plural(bnNumber(late), "it", "they")} will show as overdue at once.`, `${bnNumber(late)}টি কিস্তির তারিখ আজকের আগে; দেওয়ার সাথে সাথে মেয়াদ পার দেখাবে।`)}
        </Notice>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One student: a plan
// ---------------------------------------------------------------------------

export function StudentPlanForm({
  action,
  plans,
  defaultStart,
  today,
  cancelHref,
}: {
  action: Action;
  plans: PlanOption[];
  defaultStart: string;
  today: string;
  cancelHref: string;
}) {
  const [state, formAction] = useMoneyAction(action);
  const key = useResponseKey(state);
  return (
    <StudentPlanFields
      key={key}
      formAction={formAction}
      state={state}
      plans={plans}
      defaultStart={defaultStart}
      today={today}
      cancelHref={cancelHref}
    />
  );
}

function StudentPlanFields({
  formAction,
  state,
  plans,
  defaultStart,
  today,
  cancelHref,
}: {
  formAction: (fd: FormData) => void;
  state: MoneyFormState;
  plans: PlanOption[];
  defaultStart: string;
  today: string;
  cancelHref: string;
}) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [planId, setPlanId] = useState(v.plan_id ?? (plans.length === 1 ? plans[0].id : ""));
  const [start, setStart] = useState(v.start_on ?? defaultStart);
  const plan = plans.find((p) => p.id === planId);
  const startDate = parseDate(start) ?? defaultStart;
  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-4">
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={say("Plan", "প্ল্যান")} error={e.plan_id}>
          <select name="plan_id" value={planId} onChange={(ev) => setPlanId(ev.target.value)} className={inputClass}>
            <option value="">{say("— Choose a plan —", "— প্ল্যান বাছুন —")}</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {taka(p.total)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={say("Start date", "শুরুর তারিখ")} hint={say("Taken from the admission date; you can change it", "ভর্তির তারিখ থেকে নেওয়া; বদলানো যায়")} error={e.start_on}>
          <input type="date" name="start_on" value={start} onChange={(ev) => setStart(ev.target.value)} className={inputClass} />
        </Field>
      </div>
      {plan ? <Preview plan={plan} start={startDate} today={today} /> : null}
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{say("Give a plan", "প্ল্যান দিন")}</SubmitButton>
        <Link href={cancelHref} className={btn.secondary}>
          {say("Cancel", "বাতিল")}
        </Link>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// One student: a charge
// ---------------------------------------------------------------------------

export function StudentChargeForm({
  action,
  heads,
  installments,
  requestId,
  cancelHref,
}: {
  action: Action;
  heads: HeadOption[];
  installments: { id: string; label: string; due_on: string }[];
  requestId: string;
  cancelHref: string;
}) {
  const [state, formAction] = useMoneyAction(action);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  return (
    <ChargeFields key={key} formAction={formAction} v={v} e={e} message={state?.message} heads={heads} requestId={requestId}>
      {(amount) => ({
        fields: <WhereFields v={v} e={e} installments={installments} />,
        actions: (
          <>
            <SubmitButton>{amount ? say(`Charge ${taka(amount)}`, `${taka(amount)} চার্জ করুন`) : say("Charge", "চার্জ করুন")}</SubmitButton>
            <Link href={cancelHref} className={btn.secondary}>
              {say("Cancel", "বাতিল")}
            </Link>
          </>
        ),
      })}
    </ChargeFields>
  );
}

function WhereFields({
  v,
  e,
  installments,
}: {
  v: Record<string, string>;
  e: Record<string, string>;
  installments: { id: string; label: string; due_on: string }[];
}) {
  const [where, setWhere] = useState(v.where === "existing" ? "existing" : "new");
  return (
    <>
      <fieldset className="flex flex-col gap-1.5 text-sm sm:col-span-2">
        <legend className="pb-1.5 font-medium">{say("Where to add it", "কোথায় যোগ হবে")}</legend>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input type="radio" name="where" value="new" checked={where === "new"} onChange={() => setWhere("new")} className="size-4" />
          {say("As a new, separate instalment", "নতুন আলাদা কিস্তি হিসেবে")}
        </label>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input
            type="radio"
            name="where"
            value="existing"
            checked={where === "existing"}
            onChange={() => setWhere("existing")}
            disabled={installments.length === 0}
            className="size-4"
          />
          {say("With an earlier instalment ", "আগের একটি কিস্তির সাথে ")}{installments.length === 0 ? <span className="text-muted">{say("(no instalments)", "(কোনো কিস্তি নেই)")}</span> : null}
        </label>
      </fieldset>
      {where === "existing" ? (
        <Field label={say("Instalment", "কিস্তি")} error={e.installment_id}>
          <select name="installment_id" defaultValue={v.installment_id ?? ""} className={inputClass}>
            <option value="">{say("— Choose an instalment —", "— কিস্তি বাছুন —")}</option>
            {installments.map((i) => (
              <option key={i.id} value={i.id}>
                {i.label} · {bnDate(i.due_on)}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <NewLineFields v={v} e={e} />
      )}
    </>
  );
}

function NewLineFields({ v, e }: { v: Record<string, string>; e: Record<string, string> }) {
  return (
    <>
      <Field label={say("Name of the instalment", "কিস্তির নাম")} hint={say("The student's account will show this name", "স্টুডেন্টের হিসাবে এই নামে দেখাবে")} error={e.label}>
        <input name="label" defaultValue={v.label ?? ""} maxLength={80} className={inputClass} />
      </Field>
      <Field label={say("Due date", "শেষ তারিখ")} error={e.due_on}>
        <input type="date" name="due_on" defaultValue={v.due_on ?? ""} className={inputClass} />
      </Field>
    </>
  );
}

// Head, amount and note, shared by one student and a batch. `children` gets the amount typed.
function ChargeFields({
  formAction,
  v,
  e,
  message,
  heads,
  requestId,
  children,
  confirm,
}: {
  formAction: (fd: FormData) => void;
  v: Record<string, string>;
  e: Record<string, string>;
  message?: string;
  heads: HeadOption[];
  requestId: string;
  children: (amount: number | null) => { fields: React.ReactNode; actions: React.ReactNode };
  confirm?: (amount: number | null) => string;
}) {
  const [amount, setAmount] = useState(v.amount ?? "");
  const [rid, setRid] = useState(v.request_id ?? requestId);
  const parts = children(parseAmount(amount));
  // Picking a head with a usual amount fills it in, unless an amount of one's own was typed.
  const [filled, setFilled] = useState("");
  const pickHead = (id: string) => {
    const usual = heads.find((h) => h.id === id)?.amount;
    if (usual && (amount.trim() === "" || amount === filled)) {
      setAmount(String(usual));
      setFilled(String(usual));
    }
  };
  return (
    <form
      action={formAction}
      // A changed form is a new request: only an unchanged resend may count as the same one.
      onChange={() => setRid(newRequestId())}
      onSubmit={confirm ? (ev) => !window.confirm(confirm(parseAmount(amount))) && ev.preventDefault() : undefined}
      className="grid max-w-2xl gap-4 sm:grid-cols-2"
    >
      <input type="hidden" name="request_id" value={rid} />
      {message ? (
        <div className="sm:col-span-2">
          <Notice tone="bad">{message}</Notice>
        </div>
      ) : null}
      <Field label={say("Fee head", "ফি হেড")} error={e.fee_head_id}>
        <select name="fee_head_id" defaultValue={v.fee_head_id ?? ""} onChange={(ev) => pickHead(ev.target.value)} className={inputClass}>
          <option value="">{say("— Choose —", "— বাছুন —")}</option>
          {heads.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={say("Amount", "টাকা")} error={e.amount}>
        <input
          name="amount"
          value={amount}
          onChange={(ev) => setAmount(ev.target.value)}
          inputMode="decimal"
          maxLength={14}
          className={inputClass}
        />
      </Field>
      {parts.fields}
      <div className="sm:col-span-2">
        <Field label={say("Note (optional)", "নোট (ঐচ্ছিক)")} hint={say("Why, and who said so", "কেন, কার কথায়")} error={e.note}>
          <input name="note" defaultValue={v.note ?? ""} maxLength={300} className={inputClass} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">{parts.actions}</div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// A whole batch: a plan
// ---------------------------------------------------------------------------

export type BatchStudent = { id: string; code: string; name: string; status: string; plans: string[] };

export function BatchPlanForm({
  action,
  plans,
  students,
  requestId,
  cancelHref,
}: {
  action: Action;
  plans: PlanOption[];
  students: BatchStudent[];
  requestId: string;
  cancelHref: string;
}) {
  const [state, formAction] = useMoneyAction(action);
  const key = useResponseKey(state);
  return (
    <BatchPlanFields
      key={key}
      formAction={formAction}
      state={state}
      plans={plans}
      students={students}
      requestId={requestId}
      cancelHref={cancelHref}
    />
  );
}

function BatchPlanFields({
  formAction,
  state,
  plans,
  students,
  requestId,
  cancelHref,
}: {
  formAction: (fd: FormData) => void;
  state: MoneyFormState;
  plans: PlanOption[];
  students: BatchStudent[];
  requestId: string;
  cancelHref: string;
}) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [planId, setPlanId] = useState(v.plan_id ?? (plans.length === 1 ? plans[0].id : ""));
  const [mode, setMode] = useState(v.start_mode === "one" ? "one" : "own");
  const plan = plans.find((p) => p.id === planId);
  const [rid, setRid] = useState(v.request_id ?? requestId);

  const skipped: { s: BatchStudent; why: string }[] = [];
  let count = 0;
  for (const s of students) {
    if (s.status !== "active") skipped.push({ s, why: `${STUDENT_STATUS_NAMES[s.status as keyof typeof STUDENT_STATUS_NAMES] ?? s.status}` });
    else if (plan && s.plans.includes(plan.id)) skipped.push({ s, why: say("Already has this plan", "আগে থেকেই এই প্ল্যান দেওয়া") });
    else count += 1;
  }
  const done = state?.done;

  return (
    <form
      action={formAction}
      onChange={() => setRid(newRequestId())}
      onSubmit={(ev) =>
        plan && !window.confirm(say(`${bnNumber(count)} ${plural(bnNumber(count), "student", "students")} will get the plan "${plan.name}". Are you sure?`, `${bnNumber(count)} জনকে "${plan.name}" প্ল্যান দেওয়া হবে। নিশ্চিত?`)) && ev.preventDefault()
      }
      className="flex max-w-2xl flex-col gap-4"
    >
      <input type="hidden" name="request_id" value={rid} />
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {done ? (
        <SuccessNotice>
          {say(`${bnNumber(done.assigned ?? 0)} ${plural(bnNumber(done.assigned ?? 0), "student", "students")} got the plan${done.skipped ? `; ${bnNumber(done.skipped)} already had it and were left out` : ""}. `, `${bnNumber(done.assigned ?? 0)} জনকে প্ল্যান দেওয়া হয়েছে${done.skipped ? `; ${bnNumber(done.skipped)} জন আগে থেকেই পেয়েছিলেন, বাদ গেছেন` : ""}। `)}
          <Link href={cancelHref} className={btn.link}>
            {say("See the students", "স্টুডেন্টদের দেখুন")}
          </Link>
        </SuccessNotice>
      ) : null}
      <Field label={say("Plan", "প্ল্যান")} error={e.plan_id}>
        <select name="plan_id" value={planId} onChange={(ev) => setPlanId(ev.target.value)} className={inputClass}>
          <option value="">{say("— Choose a plan —", "— প্ল্যান বাছুন —")}</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {taka(p.total)}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="pb-1.5 font-medium">{say("Start date", "শুরুর তারিখ")}</legend>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input type="radio" name="start_mode" value="own" checked={mode === "own"} onChange={() => setMode("own")} className="size-4" />
          {say("Each one's own admission date", "প্রত্যেকের নিজের ভর্তির তারিখ")}
        </label>
        <label className="flex min-h-8 items-center gap-2 text-[15px]">
          <input type="radio" name="start_mode" value="one" checked={mode === "one"} onChange={() => setMode("one")} className="size-4" />
          {say("One date for all", "সবার জন্য একটি তারিখ")}
        </label>
      </fieldset>
      {mode === "one" ? (
        <Field label={say("Date", "তারিখ")} error={e.start_on}>
          <input type="date" name="start_on" defaultValue={v.start_on ?? ""} className={inputClass} />
        </Field>
      ) : null}
      {plan ? (
        <>
          <div className="grid grid-cols-1 rounded-xl border border-line sm:grid-cols-3">
            <div className="border-b border-line p-3 sm:border-r sm:border-b-0">
              <div className="text-[13px] text-muted">{say("Will get it", "পাবেন")}</div>
              <div className="text-2xl font-bold text-ok">{say(`${bnNumber(count)}`, `${bnNumber(count)} জন`)}</div>
            </div>
            <div className="border-b border-line p-3 sm:border-r sm:border-b-0">
              <div className="text-[13px] text-muted">{say("Left out", "বাদ যাবেন")}</div>
              <div className="text-2xl font-bold text-warn">{say(`${bnNumber(skipped.length)}`, `${bnNumber(skipped.length)} জন`)}</div>
            </div>
            <div className="p-3">
              <div className="text-[13px] text-muted">{say("The total due will rise by", "মোট বাকি বাড়বে")}</div>
              <div className="text-2xl font-bold">{taka(plan.total * count)}</div>
            </div>
          </div>
          {skipped.length > 0 ? (
            <details>
              <summary className="min-h-8 cursor-pointer font-medium">{say("Who is left out, and why", "কারা বাদ যাবেন, কেন")}</summary>
              <ul className="mt-2 list-disc pl-5 text-sm leading-7 text-muted">
                {skipped.slice(0, 50).map(({ s, why }) => (
                  <li key={s.id}>
                    <span className="font-mono">{s.code}</span> · {s.name}: {why}
                  </li>
                ))}
                {skipped.length > 50 ? <li>{say(`${bnNumber(skipped.length - 50)} more…`, `আরও ${bnNumber(skipped.length - 50)} জন…`)}</li> : null}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton disabled={!plan || count === 0}>
          {plan && count > 0 ? say(`Give the plan to ${bnNumber(count)} ${plural(bnNumber(count), "student", "students")}`, `${bnNumber(count)} জনকে প্ল্যান দিন`) : say("Give a plan", "প্ল্যান দিন")}
        </SubmitButton>
        <Link href={cancelHref} className={btn.secondary}>
          {say("Go back", "ফিরে যান")}
        </Link>
        <span className="text-sm text-muted">{say("It is done for all at once, or for nobody.", "একবারে সবার হয়, না হলে কারও হয় না।")}</span>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// A whole batch: a charge
// ---------------------------------------------------------------------------

export function BatchChargeForm({
  action,
  heads,
  activeCount,
  otherCount,
  requestId,
  cancelHref,
}: {
  action: Action;
  heads: HeadOption[];
  activeCount: number;
  otherCount: number;
  requestId: string;
  cancelHref: string;
}) {
  const [state, formAction] = useMoneyAction(action);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const done = state?.done;
  return (
    <div className="flex flex-col gap-4">
      {done ? (
        <SuccessNotice>
          {say(`The charge has been added to ${bnNumber(done.charged ?? 0)} ${plural(bnNumber(done.charged ?? 0), "student", "students")}. `, `${bnNumber(done.charged ?? 0)} জনের উপর চার্জ যোগ হয়েছে। `)}
          <Link href={cancelHref} className={btn.link}>
            {say("See the students", "স্টুডেন্টদের দেখুন")}
          </Link>
        </SuccessNotice>
      ) : null}
      <ChargeFields
        key={key}
        formAction={formAction}
        v={v}
        e={e}
        message={state?.message}
        heads={heads}
        requestId={requestId}
        confirm={(amount) => say(`${bnNumber(activeCount)} ${plural(bnNumber(activeCount), "student", "students")} will each be charged ${taka(amount ?? 0)}. Are you sure?`, `${bnNumber(activeCount)} জনের প্রত্যেকের উপর ${taka(amount ?? 0)} চার্জ হবে। নিশ্চিত?`)}
      >
        {(amount) => ({
          fields: (
            <>
              <NewLineFields v={v} e={e} />
              <div className="grid grid-cols-1 rounded-xl border border-line sm:col-span-2 sm:grid-cols-2">
                <div className="border-b border-line p-3 sm:border-r sm:border-b-0">
                  <div className="text-[13px] text-muted">{say("Will be charged", "চার্জ হবে")}</div>
                  <div className="text-2xl font-bold">{say(`${bnNumber(activeCount)} ${plural(bnNumber(activeCount), "student", "students")}`, `${bnNumber(activeCount)} জনের`)}</div>
                  {otherCount > 0 ? (
                    <div className="text-[13px] text-muted">{say(`${bnNumber(otherCount)} who ${plural(bnNumber(otherCount), "is", "are")} not active: left out`, `চলমান নয় এমন ${bnNumber(otherCount)} জন বাদ`)}</div>
                  ) : null}
                </div>
                <div className="p-3">
                  <div className="text-[13px] text-muted">{say("The total due will rise by", "মোট বাকি বাড়বে")}</div>
                  <div className="text-2xl font-bold">{taka((amount ?? 0) * activeCount)}</div>
                </div>
              </div>
            </>
          ),
          actions: (
            <>
              <SubmitButton>{say(`Charge ${bnNumber(activeCount)} ${plural(bnNumber(activeCount), "student", "students")}`, `${bnNumber(activeCount)} জনকে চার্জ করুন`)}</SubmitButton>
              <Link href={cancelHref} className={btn.secondary}>
                {say("Go back", "ফিরে যান")}
              </Link>
              <span className="text-sm text-muted">{say("Even if the form is sent twice, the charge is made only once.", "একই ফর্ম দুবার জমা পড়লেও চার্জ একবারই হবে।")}</span>
            </>
          ),
        })}
      </ChargeFields>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One student: a discount
// ---------------------------------------------------------------------------

export function DiscountForm({
  action,
  installments,
  heads,
  rules,
  dues,
  balance,
  threshold,
  recentDirect,
  requestId,
  cancelHref,
}: {
  action: Action;
  installments: { id: string; label: string; due_on: string; balance: number }[];
  heads: HeadOption[];
  rules: DiscountRule[];
  dues: Record<string, number>;
  balance: number;
  threshold: number;
  recentDirect: number;
  requestId: string;
  cancelHref: string;
}) {
  const [state, formAction] = useMoneyAction(action);
  const key = useResponseKey(state);
  return (
    <DiscountFields
      key={key}
      formAction={formAction}
      state={state}
      installments={installments}
      heads={heads}
      rules={rules}
      dues={dues}
      balance={balance}
      threshold={threshold}
      recentDirect={recentDirect}
      requestId={requestId}
      cancelHref={cancelHref}
    />
  );
}

function DiscountFields({
  formAction,
  state,
  installments,
  heads,
  rules,
  dues,
  balance,
  threshold,
  recentDirect,
  requestId,
  cancelHref,
}: {
  formAction: (fd: FormData) => void;
  state: MoneyFormState;
  installments: { id: string; label: string; due_on: string; balance: number }[];
  heads: HeadOption[];
  rules: DiscountRule[];
  dues: Record<string, number>;
  balance: number;
  threshold: number;
  recentDirect: number;
  requestId: string;
  cancelHref: string;
}) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const open = installments.filter((i) => i.balance > 0);
  const [where, setWhere] = useState(v.where === "installment" || v.where === "head" ? v.where : "all");
  const [amount, setAmount] = useState(v.amount ?? "");
  const [rid, setRid] = useState(v.request_id ?? requestId);
  const [ruleId, setRuleId] = useState(rules.some((r) => r.id === v.rule_id) ? (v.rule_id ?? "") : "");
  const rule = rules.find((r) => r.id === ruleId) ?? null;
  const ruleDue = rule ? (rule.fee_head_id ? (dues[rule.fee_head_id] ?? 0) : balance) : 0;
  const ruleHead = rule?.fee_head_id ? (heads.find((h) => h.id === rule.fee_head_id)?.name ?? say("One fee head", "একটি ফি হেড")) : null;
  const n = parseAmount(amount);
  const needsApproval = n !== null && (rule?.always_approve || discountNeedsApproval(n, recentDirect, threshold));
  function pickRule(id: string) {
    setRuleId(id);
    const r = rules.find((x) => x.id === id);
    if (!r) return;
    const due = r.fee_head_id ? (dues[r.fee_head_id] ?? 0) : balance;
    const suggested = suggestedAmount(r, due);
    setAmount(suggested > 0 ? String(suggested) : "");
  }
  return (
    <form action={formAction} onChange={() => setRid(newRequestId())} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <input type="hidden" name="request_id" value={rid} />
      {state?.message ? (
        <div className="sm:col-span-2">
          <Notice tone="bad">{state.message}</Notice>
        </div>
      ) : null}
      {rules.length > 0 ? (
        <div className="sm:col-span-2">
          <Field label={say("Discount rule (optional)", "ছাড়ের নিয়ম (ঐচ্ছিক)")} hint={say("If you choose one, the amount is worked out and the rule's name goes in the reason; you can change the amount", "বাছলে টাকা আপনা থেকে হিসাব হবে, কারণে নিয়মের নাম বসবে; টাকা বদলানো যায়")}>
            <select name="rule_id" value={ruleId} onChange={(ev) => pickRule(ev.target.value)} className={inputClass}>
              <option value="">{say("— No rule, I will write it —", "— নিয়ম ছাড়া, নিজে লিখব —")}</option>
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {ruleValueText(r.kind, r.value)}
                  {r.always_approve ? say(" · always needs approval", " · সবসময় অনুমোদনে") : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : null}
      {rule ? (
        <div className="rounded-lg bg-page px-3.5 py-2.5 text-sm sm:col-span-2">
          {say(`${ruleHead ? `Taken off the dues of ${ruleHead}` : "Taken off the whole balance"} · due there now ${taka(ruleDue)} · ${ruleValueText(rule.kind, rule.value)} makes ${taka(suggestedAmount(rule, ruleDue))}`, `${ruleHead ? `${ruleHead}-এর বাকি থেকে কমবে` : "পুরো বাকি থেকে কমবে"} · সেখানে এখন বাকি ${taka(ruleDue)} · ${ruleValueText(rule.kind, rule.value)} হিসাবে ${taka(suggestedAmount(rule, ruleDue))}`)}
          {ruleDue <= 0 ? <span className="block text-bad">{say("Nothing is due on this rule's head, so this rule cannot be used.", "এই নিয়মের হেডে কোনো বাকি নেই, তাই এই নিয়মে ছাড় দেওয়া যাবে না।")}</span> : null}
        </div>
      ) : null}
      {rule ? null : (
        <fieldset className="flex flex-col gap-1.5 text-sm sm:col-span-2">
          <legend className="pb-1.5 font-medium">{say("Where to take it off", "কোথা থেকে কমবে")}</legend>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input type="radio" name="where" value="all" checked={where === "all"} onChange={() => setWhere("all")} className="size-4" />
            {say("From the whole balance ", "পুরো বাকি থেকে ")}<span className="text-muted">{say("(the last instalments go down first)", "(শেষের কিস্তি থেকে আগে কমে)")}</span>
          </label>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input
              type="radio"
              name="where"
              value="installment"
              checked={where === "installment"}
              onChange={() => setWhere("installment")}
              disabled={open.length === 0}
              className="size-4"
            />
            {say("One instalment", "একটি কিস্তি থেকে")}
          </label>
          <label className="flex min-h-8 items-center gap-2 text-[15px]">
            <input type="radio" name="where" value="head" checked={where === "head"} onChange={() => setWhere("head")} className="size-4" />
            {say("One fee head", "একটি ফি হেড থেকে")}
          </label>
        </fieldset>
      )}
      {!rule && where === "installment" ? (
        <Field label={say("Instalment", "কিস্তি")} error={e.installment_id}>
          <select name="installment_id" defaultValue={v.installment_id ?? ""} className={inputClass}>
            <option value="">{say("— Choose an instalment —", "— কিস্তি বাছুন —")}</option>
            {open.map((i) => (
              <option key={i.id} value={i.id}>
                {say(`${i.label} · ${bnDate(i.due_on)} · due ${taka(i.balance)}`, `${i.label} · ${bnDate(i.due_on)} · বাকি ${taka(i.balance)}`)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {!rule && where === "head" ? (
        <Field label={say("Fee head", "ফি হেড")} error={e.fee_head_id}>
          <select name="fee_head_id" defaultValue={v.fee_head_id ?? ""} className={inputClass}>
            <option value="">{say("— Choose —", "— বাছুন —")}</option>
            {heads.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={say("Amount", "টাকা")} hint={say(`Total due now ${taka(balance)}`, `এখন মোট বাকি ${taka(balance)}`)} error={e.amount}>
        <input
          name="amount"
          value={amount}
          onChange={(ev) => setAmount(ev.target.value)}
          inputMode="decimal"
          maxLength={14}
          className={inputClass}
        />
      </Field>
      <div className="sm:col-span-2">
        <Field
          label={rule ? say("Note (optional)", "নোট (ঐচ্ছিক)") : say("Reason", "কারণ")}
          hint={
            rule
              ? say(`The reason will say "Discount rule: ${rule.name}" and then this note. For example which brother or sister, or which paper was seen.`, `কারণে বসবে "ছাড়ের নিয়ম: ${rule.name}", পরে এই নোট। যেমন কোন ভাই/বোন, কোন কাগজ দেখা হয়েছে।`)
              : say("Why, and who said so. The approver and the audit log will show it.", "কেন, কার কথায়। অনুমোদনকারী আর অডিটে দেখাবে।")
          }
          error={e.reason}
        >
          <input name="reason" defaultValue={v.reason ?? ""} maxLength={rule ? 200 : 300} className={inputClass} />
        </Field>
      </div>
      {needsApproval ? (
        <div className="sm:col-span-2">
          <Notice tone="warn">
            {rule?.always_approve ? (
              <>{say("Discounts by this rule always go for approval.", "এই নিয়মে ছাড় সবসময় অনুমোদনে যায়।")}</>
            ) : (
              <>
                {say(`More than ${taka(threshold)}${recentDirect > 0 ? ` (with ${taka(recentDirect)} of discounts in the last 30 days)` : ""}.`, `${taka(threshold)}-এর বেশি${recentDirect > 0 ? ` (গত ৩০ দিনের ${taka(recentDirect)} ডিসকাউন্ট মিলিয়ে)` : ""}।`)}
              </>
            )}{say(" It will not apply now: it applies once someone else approves.", " এটা এখনই বসবে না: অন্য একজন অনুমোদন দিলে বসবে।")}
          </Notice>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton>{needsApproval ? say("Send for approval", "অনুমোদনে পাঠান") : n ? say(`Give a discount of ${taka(n)}`, `${taka(n)} ডিসকাউন্ট দিন`) : say("Give a discount", "ডিসকাউন্ট দিন")}</SubmitButton>
        <Link href={cancelHref} className={btn.secondary}>
          {say("Cancel", "বাতিল")}
        </Link>
      </div>
    </form>
  );
}

/** Cancel one ledger entry: only the reason is asked. */
export function CancelEntryForm({
  action,
  needsApproval,
  threshold,
  requestId,
  cancelHref,
}: {
  action: Action;
  needsApproval: boolean;
  threshold: number;
  requestId: string;
  cancelHref: string;
}) {
  const [state, formAction] = useMoneyAction(action);
  const key = useResponseKey(state);
  return (
    <CancelEntryFields
      key={key}
      formAction={formAction}
      state={state}
      needsApproval={needsApproval}
      threshold={threshold}
      requestId={requestId}
      cancelHref={cancelHref}
    />
  );
}

function CancelEntryFields({
  formAction,
  state,
  needsApproval,
  threshold,
  requestId,
  cancelHref,
}: {
  formAction: (fd: FormData) => void;
  state: MoneyFormState;
  needsApproval: boolean;
  threshold: number;
  requestId: string;
  cancelHref: string;
}) {
  const v = state?.values ?? {};
  const [rid, setRid] = useState(v.request_id ?? requestId);
  return (
    <form action={formAction} onChange={() => setRid(newRequestId())} className="flex max-w-2xl flex-col gap-4">
      <input type="hidden" name="request_id" value={rid} />
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <Field
        label={say("Reason", "কারণ")}
        hint={say("Why, and who said so. The ledger and the audit log will show it.", "কেন, কার কথায়। হিসাবের খাতা আর অডিটে দেখাবে।")}
        error={state?.errors?.reason}
      >
        <input name="reason" defaultValue={v.reason ?? ""} maxLength={300} className={inputClass} />
      </Field>
      {needsApproval ? (
        <Notice tone="warn">
          {say(
            `With the discounts and cancelled charges of the last 30 days this is more than ${taka(threshold)}, so it will not apply now: it applies once someone else approves.`,
            `গত ৩০ দিনের ছাড় ও বাতিল চার্জ মিলিয়ে এটা ${taka(threshold)}-এর বেশি, তাই এখনই বসবে না: অন্য একজন অনুমোদন দিলে বসবে।`,
          )}
        </Notice>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{needsApproval ? say("Send for approval", "অনুমোদনে পাঠান") : say("Cancel this entry", "এন্ট্রি বাতিল করুন")}</SubmitButton>
        <Link href={cancelHref} className={btn.secondary}>
          {say("Go back", "ফিরে যান")}
        </Link>
      </div>
    </form>
  );
}
