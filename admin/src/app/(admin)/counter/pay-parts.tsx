"use client";

import { useSyncExternalStore } from "react";
import { changeDue, nextRound } from "@/lib/counter";
import { taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { parseAmount } from "@/lib/money";
import { say } from "@/lib/say";

// Parts of the counter's "take payment" card, the same for course fees and other payments.

const MAIN_METHODS = ["cash", "bkash", "nagad", "bank"] as const;
const MORE_METHODS = ["rocket", "card", "other"] as const;
const KEY_OF: Record<string, string> = { cash: "F1", bkash: "F2", nagad: "F3", bank: "F4" };

// "After the receipt prints, straight back for the next student", kept per browser.
const NEXT_KEY = "counter-auto-next";
function subscribe(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener(NEXT_KEY, fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener(NEXT_KEY, fn);
  };
}
export function useAutoNext(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(NEXT_KEY) === "1",
    () => false,
  );
  const set = (v: boolean) => {
    localStorage.setItem(NEXT_KEY, v ? "1" : "0");
    window.dispatchEvent(new Event(NEXT_KEY));
  };
  return [on, set];
}

export function typing(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

// The amount box shows Bangla digits with commas, as the rest of the panel; parseAmount reads both.
export const money = (n: number) => (n > 0 ? taka(n).replace("৳", "").trim() : "");

export function MethodPicker({ method, onPick, error }: { method: string; onPick: (m: string) => void; error?: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] text-muted">{say("Method", "মাধ্যম")}</legend>
      <div className="grid grid-cols-4 gap-1.5">
        {MAIN_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={method === m}
            onClick={() => onPick(m)}
            className={`rounded-xl border-[1.5px] px-1 py-1.5 text-[13px] leading-tight ${
              method === m ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line hover:border-accent"
            }`}
          >
            {METHOD_NAMES[m]}
            <kbd className="block font-sans text-[10px] text-muted">{KEY_OF[m]}</kbd>
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {MORE_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={method === m}
            onClick={() => onPick(m)}
            className={`flex-1 rounded-lg border px-1 py-1 text-[12.5px] ${
              method === m ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line text-muted hover:border-accent"
            }`}
          >
            {METHOD_NAMES[m]}
          </button>
        ))}
      </div>
      {error ? <span className="text-[13px] text-bad">{error}</span> : null}
    </fieldset>
  );
}

/** What the student gave and what goes back. */
export function CashGiven({ given, onGiven, amount, children }: { given: string; onGiven: (v: string) => void; amount: number | null; children?: React.ReactNode }) {
  const change = changeDue(parseAmount(given), amount);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <label className="rounded-xl border border-line px-3 py-1.5">
          <span className="block text-[12.5px] text-muted">{say("Student gave", "স্টুডেন্ট দিলেন")}</span>
          <input
            value={given}
            onChange={(ev) => onGiven(ev.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder="—"
            className="w-full bg-transparent text-lg font-bold"
            style={{ outline: "none" }}
          />
        </label>
        <div aria-live="polite" className={`rounded-xl border px-3 py-1.5 ${change !== null ? "border-ok-line bg-ok-soft text-ok" : "border-line text-muted"}`}>
          <span className="block text-[12.5px]">{say("Give back", "ফেরত দিন")}</span>
          <b className="text-lg">{change !== null ? taka(change) : "—"}</b>
        </div>
      </div>
      {children}
      {amount !== null ? (
        <div className="mt-1.5 flex gap-1.5">
          {[...new Set([amount, nextRound(amount, 500), nextRound(amount, 1000)])].map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => onGiven(String(x))}
              className="flex-1 rounded-lg border border-dashed border-field py-0.5 text-[12.5px] hover:border-accent"
            >
              {x === amount ? say("Exact", "ঠিক ঠিক") : taka(x)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
