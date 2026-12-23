"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { inputClass } from "@/components/ui";
import { say } from "@/lib/say";

const fieldClass = `${inputClass} h-12 pl-11`;

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-[#6366f1]"
    >
      {children}
    </svg>
  );
}

export function EmailInput({ label = say("Email", "ইমেইল") }: { label?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <span className="relative">
        <Icon>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="m4 7 8 6 8-6" />
        </Icon>
        <input name="email" type="email" autoComplete="username" required className={fieldClass} />
      </span>
    </label>
  );
}

// A password box with a show/hide switch and a Caps Lock warning.
export function PasswordInput({
  name = "password",
  label = say("Password", "পাসওয়ার্ড"),
  autoComplete = "current-password",
  minLength,
}: {
  name?: string;
  label?: string;
  autoComplete?: string;
  minLength?: number;
}) {
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const watchCaps = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState("CapsLock"));
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {label}
        <span className="relative">
          <Icon>
            <rect x="4" y="10" width="16" height="11" rx="3" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </Icon>
          <input
            name={name}
            type={shown ? "text" : "password"}
            autoComplete={autoComplete}
            minLength={minLength}
            required
            onKeyDown={watchCaps}
            onKeyUp={watchCaps}
            onBlur={() => setCaps(false)}
            className={`${fieldClass} pr-20`}
          />
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-pressed={shown}
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md px-2 py-1 text-[13px] font-semibold text-[#4f46e5] hover:bg-[#eef0ff] dark:text-[#a5b4fc] dark:hover:bg-white/10"
          >
            {shown ? say("Hide", "লুকান") : say("Show", "দেখুন")}
          </button>
        </span>
      </label>
      {caps ? (
        <p role="status" className="w-max rounded-lg bg-warn-soft px-2.5 py-1 text-xs text-warn">
          {say("⇪ Caps Lock is on", "⇪ Caps Lock চালু আছে")}
        </p>
      ) : null}
    </div>
  );
}

// The big gradient button, with a spinner while the form is being sent.
export function AuthSubmit({ children, pendingText }: { children: ReactNode; pendingText: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className="auth-go inline-flex w-full items-center justify-center gap-2.5 disabled:cursor-wait"
    >
      {pending ? (
        <>
          <span aria-hidden className="auth-spinner" />
          {pendingText}
        </>
      ) : (
        children
      )}
    </button>
  );
}

// Shakes its children once each time `error` comes back (a new answer from the server).
export function ShakeOnError({ error, children }: { error: unknown; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!error || !el) return;
    el.classList.remove("auth-shake");
    void el.offsetWidth; // restart the animation
    el.classList.add("auth-shake");
  }, [error]);
  return <div ref={ref}>{children}</div>;
}
