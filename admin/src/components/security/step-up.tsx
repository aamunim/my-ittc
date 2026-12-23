"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { stepUpStatus, stepUpVerify } from "@/app/(admin)/session-actions";
import { Notice, btn, inputClass } from "@/components/ui";
import { say } from "@/lib/say";

type Ensure = () => Promise<boolean>;
const StepUpContext = createContext<Ensure>(async () => true);

/** Before a risky change: true when it may go ahead (asks for a code first if needed). */
export function useStepUp(): Ensure {
  return useContext(StepUpContext);
}

/**
 * Risky changes (refunds, receipt cancels, staff roles, settings) need an authenticator code
 * from the last few minutes; the database refuses them otherwise. This asks for the code before
 * they are sent: through useStepUp(), and for any form inside an element marked data-step-up.
 */
export function StepUpProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const finish = useCallback((ok: boolean) => {
    setOpen(false);
    setError(null);
    resolver.current?.(ok);
    resolver.current = null;
  }, []);

  const ensure = useCallback<Ensure>(async () => {
    try {
      if ((await stepUpStatus()).fresh) return true;
    } catch {
      // Could not ask: let the change go; the database decides and says so.
      return true;
    }
    return new Promise<boolean>((resolve) => {
      resolver.current?.(false);
      resolver.current = resolve;
      setError(null);
      setOpen(true);
    });
  }, []);

  // Forms inside [data-step-up]: hold the submit until the code is given, then send it again.
  useEffect(() => {
    const passed = new WeakSet<HTMLFormElement>();
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement | null;
      if (!form || !form.closest("[data-step-up]") || form.closest("[data-step-up-skip]")) return;
      if (passed.has(form)) {
        passed.delete(form);
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      const submitter = event.submitter as HTMLElement | null;
      void ensure().then((ok) => {
        if (!ok || !form.isConnected) return;
        passed.add(form);
        form.requestSubmit(submitter && submitter.isConnected ? (submitter as HTMLButtonElement) : undefined);
      });
    };
    window.addEventListener("submit", onSubmit, true);
    return () => window.removeEventListener("submit", onSubmit, true);
  }, [ensure]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    const code = new FormData(e.currentTarget).get("code");
    setBusy(true);
    try {
      const r = await stepUpVerify(String(code ?? ""));
      if (r.ok) finish(true);
      else setError(r.error);
    } catch {
      setError(say("The server did not answer. Please try again.", "সার্ভারের উত্তর আসেনি। আবার চেষ্টা করুন।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <StepUpContext.Provider value={ensure}>
      {children}
      {open ? (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/45 p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="step-up-title">
          <form onSubmit={submit} data-step-up-skip className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-card p-5 shadow-xl">
            <h2 id="step-up-title" className="text-lg font-semibold">
              {say("Enter the code again", "আবার কোড দিন")}
            </h2>
            <p className="text-sm text-muted">{say("This is a risky action. To be sure, enter the code your authenticator app shows now.", "এটা ঝুঁকির কাজ। নিশ্চিত হতে অথেনটিকেটর অ্যাপের এখনকার কোডটি দিন।")}</p>
            {error ? <Notice tone="bad">{error}</Notice> : null}
            <input
              ref={inputRef}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              aria-label={say("6-digit code", "৬ অঙ্কের কোড")}
              className={`${inputClass} text-xl tracking-[0.3em]`}
            />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={`${btn.primary} flex-1`}>
                {busy ? say("Checking…", "যাচাই হচ্ছে…") : say("Confirm", "নিশ্চিত করুন")}
              </button>
              <button type="button" disabled={busy} onClick={() => finish(false)} className={btn.secondary}>
                {say("Cancel", "বাদ দিন")}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </StepUpContext.Provider>
  );
}
