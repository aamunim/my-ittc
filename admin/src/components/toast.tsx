"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/ui";
import { say } from "@/lib/say";

const EVENT = "app-toast";
type Toast = { id: number; text: string };

/** Show a short message in the corner. Safe to call from any client code. */
export function toast(text: string) {
  if (typeof window === "undefined" || !text.trim()) return;
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: text.trim() }));
}

/** The corner where toasts appear; one per page, in the admin shell. */
export function Toaster() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => {
    let next = 1;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const onToast = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      const id = next++;
      setList((l) => [...l.filter((t) => t.text !== text), { id, text }].slice(-3));
      const timer = setTimeout(() => {
        timers.delete(timer);
        setList((l) => l.filter((t) => t.id !== id));
      }, 4500);
      timers.add(timer);
    };
    window.addEventListener(EVENT, onToast);
    return () => {
      window.removeEventListener(EVENT, onToast);
      for (const t of timers) clearTimeout(t);
    };
  }, []);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-24 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 md:bottom-28 print:hidden"
    >
      {list.map((t) => (
        <div
          key={t.id}
          role="status"
          className="toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border border-ok-line bg-card px-4 py-3 text-sm shadow-lg"
        >
          <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-ok text-[11px] text-white">
            ✓
          </span>
          <span className="line-clamp-3 flex-1">{t.text}</span>
          <button
            type="button"
            aria-label={say("Close", "বন্ধ করুন")}
            className="text-muted hover:text-ink"
            onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

/** A success message on the page that also pops up as a toast when it appears. */
export function SuccessNotice({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    toast(ref.current?.textContent ?? "");
  }, []);
  return (
    <div ref={ref}>
      <Notice tone="ok">{children}</Notice>
    </div>
  );
}
