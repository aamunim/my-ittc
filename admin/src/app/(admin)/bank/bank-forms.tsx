"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { taka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import { useTypedEarly } from "@/lib/use-typed-early";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import { say } from "@/lib/say";
import { type BankFormState, cancelDeposit, recordDeposit, saveBankAccount, saveCashBookStart } from "./actions";

type Account = { id: string; name: string; account_hint: string | null };

// A new deposit slip. The request id stays the same until the form changes, so a lost answer
// sent again does not record the deposit twice.
export function DepositForm(props: { accounts: Account[]; today: string; minDate: string; inHand: number }) {
  const [state, action] = useSafeAction<BankFormState>(recordDeposit);
  const key = useResponseKey(state);
  return <DepositFields key={key} {...props} state={state} action={action} />;
}

function DepositFields({
  accounts,
  today,
  minDate,
  inHand,
  state,
  action,
}: {
  accounts: Account[];
  today: string;
  minDate: string;
  inHand: number;
  state: BankFormState;
  action: (formData: FormData) => void;
}) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  // After a saved deposit there are no values: the form starts empty with a fresh id.
  const [rid, setRid] = useState(() => v.request_id ?? newRequestId());
  const [amount, setAmount] = useState(v.amount ?? "");
  const amountBox = useTypedEarly<HTMLInputElement>(amount, setAmount);
  const typed = parseAmount(amount);
  const over = typed !== null && typed > inHand;
  return (
    <form action={action} onChange={() => setRid(newRequestId())} className="flex flex-col gap-3">
      <input type="hidden" name="request_id" value={rid} />
      {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <Field label={say("Account", "অ্যাকাউন্ট")} error={e.account}>
        <select name="account" defaultValue={v.account ?? (accounts.length === 1 ? accounts[0].id : "")} className={inputClass} required>
          <option value="">{say("Choose", "বেছে নিন")}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.account_hint ? ` (${a.account_hint})` : ""}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={say("Date of deposit", "জমার তারিখ")} error={e.date}>
          <input type="date" name="date" defaultValue={v.date ?? today} min={minDate} max={today} className={inputClass} required />
        </Field>
        <Field label={say("Amount", "টাকা")} error={e.amount}>
          <input ref={amountBox} name="amount" inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value)} placeholder={say("For example 25000", "যেমন ২৫০০০")} className={inputClass} required />
        </Field>
      </div>
      {over ? (
        <label key={amount} className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          <input type="checkbox" required className="mt-0.5 size-4 shrink-0" />
          {say(`Yes, ${taka(typed)} is right, though only ${taka(inHand)} should be in hand`, `হ্যাঁ, ${taka(typed)} ঠিক আছে, যদিও হাতে থাকার কথা ${taka(inHand)}`)}
        </label>
      ) : null}
      <Field label={say("Number of the deposit slip (if any)", "জমা স্লিপের নম্বর (যদি থাকে)")} error={e.slip_no}>
        <input name="slip_no" defaultValue={v.slip_no ?? ""} maxLength={60} className={inputClass} />
      </Field>
      <Field label={say("Note (if any)", "নোট (যদি থাকে)")} error={e.note}>
        <input name="note" defaultValue={v.note ?? ""} maxLength={300} placeholder={say("For example: who took it to the bank", "যেমন: কে ব্যাংকে নিয়ে গেছেন")} className={inputClass} />
      </Field>
      <div>
        <SubmitButton pendingText={say("Saving…", "লেখা হচ্ছে…")}>{say("Enter the deposit", "ব্যাংকে জমা লিখুন")}</SubmitButton>
      </div>
    </form>
  );
}

export function CancelDeposit({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<BankFormState, FormData>(cancelDeposit, undefined);
  if (state?.saved) return <SuccessNotice>{state.saved}</SuccessNotice>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btn.link} text-[13px] text-bad`}>
        {say("Cancel", "বাতিল")}
      </button>
    );
  return (
    <form action={action} className="flex min-w-60 flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <input name="reason" defaultValue={state?.values?.reason ?? ""} placeholder={say("Why cancel it (for example: wrong amount)", "কেন বাতিল (যেমন: অঙ্ক ভুল)")} className={inputClass} autoFocus />
      {state?.errors?.reason ? <span className="text-[13px] text-bad">{state.errors.reason}</span> : null}
      <div className="flex gap-2">
        <SubmitButton className={`${btn.secondary} h-9 text-bad`}>{say("Cancel it", "বাতিল করুন")}</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={`${btn.secondary} h-9`}>
          {say("Leave it", "থাক")}
        </button>
      </div>
    </form>
  );
}

export function AccountForm({ account }: { account?: Account & { active: boolean } }) {
  const [state, action] = useActionState<BankFormState, FormData>(saveBankAccount, undefined);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  return (
    <form key={key} action={action} className="flex flex-col gap-2.5">
      {account ? <input type="hidden" name="id" value={account.id} /> : null}
      {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <div className="grid gap-2.5 sm:grid-cols-[1.4fr_1fr]">
        <Field label={say("Name of the account", "অ্যাকাউন্টের নাম")} error={e.name}>
          <input name="name" defaultValue={v.name ?? account?.name ?? ""} maxLength={80} placeholder={say("For example: Sonali Bank, current account", "যেমন: সোনালী ব্যাংক, চলতি হিসাব")} className={inputClass} />
        </Field>
        <Field label={say("Last part of the account number", "অ্যাকাউন্ট নম্বরের শেষ অংশ")} error={e.account_hint}>
          <input name="account_hint" defaultValue={v.account_hint ?? account?.account_hint ?? ""} maxLength={40} placeholder={say("For example: …4567", "যেমন: …৪৫৬৭")} className={inputClass} />
        </Field>
      </div>
      {account ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" value="on" defaultChecked={v.id ? v.active === "on" : account.active} className="size-4" />
          {say("In use (new deposits cannot be entered in a closed account)", "চালু (বন্ধ অ্যাকাউন্টে নতুন জমা লেখা যায় না)")}
        </label>
      ) : null}
      <div>
        <SubmitButton className={btn.secondary}>{account ? say("Save", "সংরক্ষণ") : say("Add the account", "অ্যাকাউন্ট যোগ করুন")}</SubmitButton>
      </div>
    </form>
  );
}

export function CashBookStartForm({ from, opening }: { from: string | null; opening: number }) {
  const [state, action] = useActionState<BankFormState, FormData>(saveCashBookStart, undefined);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  return (
    <form key={key} action={action} data-step-up className="flex flex-col gap-2.5">
      {state?.saved ? <SuccessNotice>{state.saved}</SuccessNotice> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label={say("Count from this day", "যে দিন থেকে হিসাব")} hint={say("If empty, all cash is counted from the first day.", "খালি রাখলে প্রথম দিন থেকে সব নগদ গোনা হবে।")} error={e.from}>
          <input type="date" name="from" defaultValue={v.from ?? from ?? ""} className={inputClass} />
        </Field>
        <Field label={say("Cash in hand that morning", "সেদিন সকালে হাতে নগদ")} error={e.opening}>
          <input name="opening" inputMode="decimal" defaultValue={v.opening ?? (opening ? String(opening) : "")} placeholder={say("0", "০")} className={inputClass} />
        </Field>
      </div>
      <div>
        <SubmitButton className={btn.secondary}>{say("Save", "সংরক্ষণ")}</SubmitButton>
      </div>
    </form>
  );
}
