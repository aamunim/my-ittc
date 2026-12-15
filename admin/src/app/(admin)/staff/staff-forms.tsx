"use client";

import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { ROLE_NAMES, type StaffRole } from "@/lib/roles";
import { ROLE_HINTS } from "@/lib/staff";
import { useResponseKey } from "@/lib/use-response-key";
import { type InviteState, type RowState, changeRole, copyLink, inviteStaff, resendInvite, resetMfa, setActive } from "./actions";

const ROLES = Object.keys(ROLE_NAMES) as StaffRole[];
const small = "inline-flex h-9 items-center rounded-lg border border-field bg-card px-3 text-sm hover:bg-page disabled:opacity-60";

function CopyBox({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <input readOnly value={link} aria-label="আমন্ত্রণ লিংক" onFocus={(e) => e.currentTarget.select()} className={`${inputClass} h-9 font-mono text-xs`} />
        <button
          type="button"
          className={small}
          onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? "কপি হয়েছে" : "কপি"}
        </button>
      </div>
      <span className="text-[13px] text-muted">লিংকটা শুধু ওই ব্যক্তিকে পাঠান। যে খুলবে সে-ই তাঁর অ্যাকাউন্টে ঢুকবে। একবারই কাজ করে।</span>
    </div>
  );
}

export function InviteForm({ disabled }: { disabled: boolean }) {
  const [state, formAction] = useActionState<InviteState, FormData>(inviteStaff, undefined);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [linkState, setLinkState] = useState<RowState>(undefined);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <form key={key} action={formAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_190px_auto] sm:items-start">
        <Field label="পুরো নাম" error={e.full_name}>
          <input name="full_name" defaultValue={v.full_name ?? ""} maxLength={100} className={inputClass} />
        </Field>
        <Field label="ইমেইল" error={e.email}>
          <input name="email" type="email" defaultValue={v.email ?? ""} maxLength={254} autoComplete="off" className={inputClass} />
        </Field>
        <Field label="ভূমিকা" error={e.role}>
          <select name="role" defaultValue={v.role ?? "cashier"} className={inputClass}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_NAMES[r]}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:pt-[26px]">
          <SubmitButton disabled={disabled}>আমন্ত্রণ পাঠান</SubmitButton>
        </div>
      </form>
      <p className="text-[13px] text-muted">{ROLES.map((r) => `${ROLE_NAMES[r]}: ${ROLE_HINTS[r]}`).join(" · ")}</p>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.sent ? (
        <Notice tone="ok">
          <div className="flex flex-col gap-2">
            <span>{state.sent.email}-এ আমন্ত্রণ গেছে। লিংকে ঢুকে তিনি 2FA চালু করবেন, তারপর পাসওয়ার্ড দেবেন।</span>
            {linkState?.link ? (
              <CopyBox link={linkState.link} />
            ) : (
              <span className="text-sm">
                ইমেইল না পৌঁছালে:{" "}
                <button
                  type="button"
                  disabled={pending}
                  className={small}
                  onClick={() => start(async () => setLinkState(await copyLink(state.sent!.userId)))}
                >
                  আমন্ত্রণ লিংক তৈরি করুন
                </button>
              </span>
            )}
            {linkState?.message ? <span className="text-bad">{linkState.message}</span> : null}
          </div>
        </Notice>
      ) : null}
    </div>
  );
}

type Confirm = { title: string; body: string; label: string; danger?: boolean; run: () => Promise<RowState> };

export function StaffRowActions({
  userId,
  name,
  role,
  active,
  invited,
  hasKey,
}: {
  userId: string;
  name: string;
  role: StaffRole;
  active: boolean;
  invited: boolean;
  hasKey: boolean;
}) {
  const [state, setState] = useState<RowState>(undefined);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<RowState>) =>
    start(async () => {
      setConfirm(null);
      try {
        setState(await fn());
      } catch {
        setState({ message: "সার্ভারের উত্তর আসেনি। পাতাটি আবার খুলে দেখুন কাজটা হয়েছে কি না।" });
      }
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {active ? (
          <select
            aria-label={`${name}-এর ভূমিকা`}
            defaultValue={role}
            disabled={pending}
            onChange={(ev) => {
              const next = ev.target.value;
              const select = ev.currentTarget;
              if (!window.confirm(`${name}-এর ভূমিকা "${ROLE_NAMES[next as StaffRole]}" করবেন?`)) {
                select.value = role;
                return;
              }
              run(() => changeRole(userId, next));
            }}
            className={`${small} pr-2`}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_NAMES[r]}
              </option>
            ))}
          </select>
        ) : null}
        {active && invited && hasKey ? (
          <>
            <button type="button" disabled={pending} className={small} onClick={() => run(() => resendInvite(userId))}>
              আবার পাঠান
            </button>
            <button type="button" disabled={pending} className={small} onClick={() => run(() => copyLink(userId))}>
              লিংক
            </button>
          </>
        ) : null}
        {active && !invited && hasKey ? (
          <button
            type="button"
            disabled={pending}
            className={small}
            onClick={() =>
              setConfirm({
                title: `${name}-এর 2FA রিসেট করবেন?`,
                body: "তাঁর Authenticator অ্যাপের কোড আর কাজ করবে না। পরের লগইনে তিনি নতুন করে 2FA চালু করবেন। ফোন হারালে এটা করুন।",
                label: "হ্যাঁ, রিসেট করুন",
                run: () => resetMfa(userId),
              })
            }
          >
            2FA রিসেট
          </button>
        ) : null}
        {active ? (
          <button
            type="button"
            disabled={pending}
            className={`${small} text-bad`}
            onClick={() =>
              setConfirm({
                title: `${name}-কে বন্ধ করবেন?`,
                body: "সাথে সাথে প্যানেলে আর কিছু দেখতে বা করতে পারবেন না। তাঁর আগের সব কাজ (রসিদ, অনুমোদন, অডিট) যেমন আছে থাকবে। পরে আবার চালু করা যাবে।",
                label: "হ্যাঁ, বন্ধ করুন",
                danger: true,
                run: () => setActive(userId, false),
              })
            }
          >
            বন্ধ করুন
          </button>
        ) : (
          <button type="button" disabled={pending} className={small} onClick={() => run(() => setActive(userId, true))}>
            আবার চালু করুন
          </button>
        )}
      </div>
      {confirm ? (
        <div role="alertdialog" aria-label={confirm.title} className="flex max-w-md flex-col gap-2 rounded-xl border border-line bg-page p-3 text-sm">
          <b>{confirm.title}</b>
          <p>{confirm.body}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(confirm.run)}
              className={confirm.danger ? `${btn.primary} h-9! bg-bad! px-3!` : `${btn.primary} h-9! px-3!`}
            >
              {confirm.label}
            </button>
            <button type="button" onClick={() => setConfirm(null)} className={`${btn.secondary} h-9! px-3!`}>
              থাক
            </button>
          </div>
        </div>
      ) : null}
      {state?.link ? <CopyBox link={state.link} /> : null}
      {state?.message ? (
        <span role="alert" className="text-[13px] text-bad">
          {state.message}
        </span>
      ) : state?.done ? (
        <span role="status" className="text-[13px] text-ok">
          {state.done}
        </span>
      ) : null}
    </div>
  );
}
