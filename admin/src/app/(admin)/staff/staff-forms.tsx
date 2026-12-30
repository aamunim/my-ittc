"use client";

import { useActionState, useState, useTransition } from "react";
import { useStepUp } from "@/components/security/step-up";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { ROLE_NAMES, type StaffRole } from "@/lib/roles";
import { ROLE_HINTS, generatePassword } from "@/lib/staff";
import { useResponseKey } from "@/lib/use-response-key";
import {
  type InviteState,
  type PasswordState,
  type RowState,
  changeRole,
  copyLink,
  emailPasswordReset,
  inviteStaff,
  passwordResetLink,
  resendInvite,
  resetMfa,
  setActive,
  setStaffPassword,
} from "./actions";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

const ROLES = Object.keys(ROLE_NAMES) as StaffRole[];
const small = "inline-flex h-9 items-center rounded-lg border border-field bg-card px-3 text-sm hover:bg-page disabled:opacity-60";

function CopyBox({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <input readOnly value={link} aria-label={say("Link", "লিংক")} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} h-9 font-mono text-xs`} />
        <button
          type="button"
          className={small}
          onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? say("Copied", "কপি হয়েছে") : say("Copy", "কপি")}
        </button>
      </div>
      <span className="text-[13px] text-muted">{say("Send the link only to that person. Whoever opens it enters their account. It works only once.", "লিংকটা শুধু ওই ব্যক্তিকে পাঠান। যে খুলবে সে-ই তাঁর অ্যাকাউন্টে ঢুকবে। একবারই কাজ করে।")}</span>
    </div>
  );
}

export function InviteForm({ disabled }: { disabled: boolean }) {
  const [state, formAction] = useActionState<InviteState, FormData>(inviteStaff, undefined);
  const key = useResponseKey(state);
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  // A link opens one person's account: it goes away with the invitation it was made for.
  const [made, setMade] = useState<{ userId: string; state: RowState }>();
  const linkState = made?.userId === state?.sent?.userId ? made?.state : undefined;
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <form key={key} action={formAction} data-step-up className="grid gap-3 sm:grid-cols-[1fr_1fr_190px_auto] sm:items-start">
        <Field label={say("Full name", "পুরো নাম")} error={e.full_name}>
          <input name="full_name" defaultValue={v.full_name ?? ""} maxLength={100} className={inputClass} />
        </Field>
        <Field label={say("Email", "ইমেইল")} error={e.email}>
          <input name="email" type="email" defaultValue={v.email ?? ""} maxLength={254} autoComplete="off" className={inputClass} />
        </Field>
        <Field label={say("Role", "ভূমিকা")} error={e.role}>
          <select name="role" defaultValue={v.role ?? "cashier"} className={inputClass}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_NAMES[r]}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:pt-[26px]">
          <SubmitButton disabled={disabled}>{say("Send the invitation", "আমন্ত্রণ পাঠান")}</SubmitButton>
        </div>
      </form>
      <p className="text-[13px] text-muted">{ROLES.map((r) => `${ROLE_NAMES[r]}: ${ROLE_HINTS[r]}`).join(" · ")}</p>
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {state?.sent ? (
        <SuccessNotice>
          <div className="flex flex-col gap-2">
            <span>{say(`The invitation has gone to ${state.sent.email}. They follow the link, set up 2FA and then choose a password.`, `${state.sent.email}-এ আমন্ত্রণ গেছে। লিংকে ঢুকে তিনি 2FA চালু করবেন, তারপর পাসওয়ার্ড দেবেন।`)}</span>
            {linkState?.link ? (
              <CopyBox link={linkState.link} />
            ) : (
              <span className="text-sm">
                {say("If the email does not arrive: ", "ইমেইল না পৌঁছালে: ")}
                <button
                  type="button"
                  disabled={pending}
                  className={small}
                  onClick={() => {
                    const userId = state.sent!.userId;
                    start(async () => setMade({ userId, state: await copyLink(userId) }));
                  }}
                >
                  {say("Make an invitation link", "আমন্ত্রণ লিংক তৈরি করুন")}
                </button>
              </span>
            )}
            {linkState?.message ? <span className="text-bad">{linkState.message}</span> : null}
          </div>
        </SuccessNotice>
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
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [pending, start] = useTransition();
  const stepUp = useStepUp();
  // Every change to someone's access needs a fresh authenticator code first.
  const run = (fn: () => Promise<RowState>, undo?: () => void) =>
    start(async () => {
      setConfirm(null);
      if (!(await stepUp())) return undo?.();
      try {
        const now = await fn();
        setState(now);
        if (!now?.done) undo?.();
      } catch {
        undo?.();
        setState({ message: say("The server did not answer. Open the page again to see whether it was done.", "সার্ভারের উত্তর আসেনি। পাতাটি আবার খুলে দেখুন কাজটা হয়েছে কি না।") });
      }
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {active ? (
          <select
            aria-label={say(`Role of ${name}`, `${name}-এর ভূমিকা`)}
            defaultValue={role}
            disabled={pending}
            onChange={(ev) => {
              const next = ev.target.value;
              const select = ev.currentTarget;
              if (!window.confirm(say(`Change the role of ${name} to "${ROLE_NAMES[next as StaffRole]}"?`, `${name}-এর ভূমিকা "${ROLE_NAMES[next as StaffRole]}" করবেন?`))) {
                select.value = role;
                return;
              }
              // Not done: the box shows the role they still have.
              run(() => changeRole(userId, next), () => {
                select.value = role;
              });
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
              {say("Send again", "আবার পাঠান")}
            </button>
            <button type="button" disabled={pending} className={small} onClick={() => run(() => copyLink(userId))}>
              {say("Link", "লিংক")}
            </button>
          </>
        ) : null}
        {active && !invited && hasKey ? (
          <button
            type="button"
            disabled={pending}
            aria-expanded={passwordOpen}
            className={small}
            onClick={() => {
              setConfirm(null);
              setState(undefined);
              setPasswordOpen((o) => !o);
            }}
          >
            {say("Password", "পাসওয়ার্ড")}
          </button>
        ) : null}
        {active && !invited && hasKey ? (
          <button
            type="button"
            disabled={pending}
            className={small}
            onClick={() =>
              setConfirm({
                title: say(`Reset the 2FA of ${name}?`, `${name}-এর 2FA রিসেট করবেন?`),
                body: say("The code of their Authenticator app will no longer work. They will set up 2FA again at the next sign-in. Do this if they lost the phone.", "তাঁর Authenticator অ্যাপের কোড আর কাজ করবে না। পরের লগইনে তিনি নতুন করে 2FA চালু করবেন। ফোন হারালে এটা করুন।"),
                label: say("Yes, reset it", "হ্যাঁ, রিসেট করুন"),
                run: () => resetMfa(userId),
              })
            }
          >
            {say("Reset 2FA", "2FA রিসেট")}
          </button>
        ) : null}
        {active ? (
          <button
            type="button"
            disabled={pending}
            className={`${small} text-bad`}
            onClick={() =>
              setConfirm({
                title: say(`Turn off ${name}?`, `${name}-কে বন্ধ করবেন?`),
                body: say("They can see and do nothing in the panel from that moment. All their earlier work (receipts, approvals, audit) stays. You can turn them on again later.", "সাথে সাথে প্যানেলে আর কিছু দেখতে বা করতে পারবেন না। তাঁর আগের সব কাজ (রসিদ, অনুমোদন, অডিট) যেমন আছে থাকবে। পরে আবার চালু করা যাবে।"),
                label: say("Yes, turn off", "হ্যাঁ, বন্ধ করুন"),
                danger: true,
                run: () => setActive(userId, false),
              })
            }
          >
            {say("Turn off", "বন্ধ করুন")}
          </button>
        ) : (
          <button type="button" disabled={pending} className={small} onClick={() => run(() => setActive(userId, true))}>
            {say("Turn on again", "আবার চালু করুন")}
          </button>
        )}
      </div>
      {passwordOpen && !confirm ? (
        <PasswordPanel
          userId={userId}
          name={name}
          pending={pending}
          onLink={(fn) => run(fn)}
          onClose={() => setPasswordOpen(false)}
        />
      ) : null}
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
              {say("Leave it", "থাক")}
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

// Two ways to give someone a new password: set one now (and tell them), or send the reset link
// so only they ever know it. Either way 2FA still guards the account.
function PasswordPanel({
  userId,
  name,
  pending,
  onLink,
  onClose,
}: {
  userId: string;
  name: string;
  pending: boolean;
  onLink: (fn: () => Promise<RowState>) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"set" | "link">("set");
  const [state, action, saving] = useActionState<PasswordState, FormData>(setStaffPassword.bind(null, userId), undefined);
  const key = useResponseKey(state);
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);
  const busy = pending || saving;
  const choice = "flex cursor-pointer gap-2 rounded-lg border border-line p-2.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft";

  return (
    <div role="group" aria-label={say(`Password of ${name}`, `${name}-এর পাসওয়ার্ড`)} className="flex max-w-md flex-col gap-2.5 rounded-xl border border-line bg-page p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <b>{say(`Password of ${name}`, `${name}-এর পাসওয়ার্ড`)}</b>
        <button type="button" onClick={onClose} aria-label={say("Close the password part", "পাসওয়ার্ডের অংশ বন্ধ করুন")} className="px-1 text-muted hover:text-ink">
          ✕
        </button>
      </div>
      <label className={choice}>
        <input type="radio" name={`pw-mode-${userId}`} checked={mode === "set"} onChange={() => setMode("set")} />
        <span>
          <b className="block">{say("Set a new password", "নতুন পাসওয়ার্ড বসান")}</b>
          <span className="text-[13px] text-muted">{say("Give a temporary password and tell them in person or by phone.", "অস্থায়ী একটা পাসওয়ার্ড দিন, মুখে বা ফোনে জানিয়ে দিন।")}</span>
        </span>
      </label>
      {mode === "set" ? (
        state?.done ? (
          <p role="status" className="text-ok">
            {state.done}
          </p>
        ) : (
          <form key={key} action={action} data-step-up className="flex flex-col gap-2">
            <label className="text-[13px]" htmlFor={`pw-${userId}`}>
              {say("New password (at least 10 characters)", "নতুন পাসওয়ার্ড (অন্তত ১০ অক্ষর)")}
            </label>
            <div className="flex gap-1.5">
              <input
                id={`pw-${userId}`}
                name="password"
                type="text"
                autoComplete="off"
                spellCheck={false}
                required
                minLength={10}
                maxLength={72}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setCopied(false);
                }}
                className={`${inputClass} h-9 font-mono`}
              />
              <button
                type="button"
                className={small}
                onClick={() => {
                  setPassword(generatePassword((b) => crypto.getRandomValues(b)));
                  setCopied(false);
                }}
              >
                {say("Make one", "বানান")}
              </button>
              <button
                type="button"
                className={small}
                disabled={!password}
                onClick={() => navigator.clipboard.writeText(password).then(() => setCopied(true), () => setCopied(false))}
              >
                {copied ? say("Copied", "কপি হয়েছে") : say("Copy", "কপি")}
              </button>
            </div>
            <label className="flex items-start gap-2 text-[13px]">
              <input type="checkbox" name="must" defaultChecked={state?.values?.must ?? true} className="mt-1" />
              <span>{say("They must choose their own password at the next sign-in (recommended)", "পরের লগইনে নিজের পাসওয়ার্ড বসাতে বাধ্য করুন (সুপারিশকৃত)")}</span>
            </label>
            <p className="rounded-lg bg-warn-soft px-2.5 py-2 text-[13px] text-warn">
              {say("They are signed out of all devices at once (an open page may work for an hour at most). The 2FA stays as it is. It is written in the audit log.", "বসানোর সাথে সাথে উনি সব ডিভাইস থেকে লগআউট হবেন (খোলা পাতা বড়জোর এক ঘণ্টা চলতে পারে)। 2FA আগের মতোই থাকবে। অডিট লগে লেখা থাকবে।")}
            </p>
            {state?.message ? (
              <p role="alert" className="text-[13px] text-bad">
                {state.message}
              </p>
            ) : null}
            <SubmitButton className={`${btn.primary} h-9! self-start px-3!`} pendingText={say("Setting it…", "বসানো হচ্ছে…")}>
              {say("Set the password", "পাসওয়ার্ড বসান")}
            </SubmitButton>
          </form>
        )
      ) : null}
      <label className={choice}>
        <input type="radio" name={`pw-mode-${userId}`} checked={mode === "link"} onChange={() => setMode("link")} />
        <span>
          <b className="block">{say("Send a reset link", "রিসেট লিংক পাঠান")}</b>
          <span className="text-[13px] text-muted">{say("They open the link and choose a new password. You will not know the password.", "লিংক খুলে উনি নিজেই নতুন পাসওয়ার্ড বসাবেন। পাসওয়ার্ড আপনি জানবেন না।")}</span>
        </span>
      </label>
      {mode === "link" ? (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} className={small} onClick={() => onLink(() => emailPasswordReset(userId))}>
            {say("Send by email", "ইমেইলে পাঠান")}
          </button>
          <button type="button" disabled={busy} className={small} onClick={() => onLink(() => passwordResetLink(userId))}>
            {say("Make a link (to send by WhatsApp)", "লিংক তৈরি করুন (WhatsApp-এ দিতে)")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
