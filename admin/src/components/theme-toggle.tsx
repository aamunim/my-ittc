"use client";

import { useSyncExternalStore } from "react";
import { say } from "@/lib/say";

// Light or dark look, kept in this browser only. The root layout sets it before the page paints.
const KEY = "theme";

function read(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

export function ThemeToggle({ className = "", withLabel = false }: { className?: string; withLabel?: boolean }) {
  const dark = useSyncExternalStore(subscribe, read, () => false);
  function flip() {
    const next = !dark;
    if (next) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(KEY, next ? "dark" : "light");
    } catch {
      // private mode: the choice lasts until the page is closed
    }
  }
  const label = dark ? say("Light colours", "হালকা রং") : say("Dark colours", "গাঢ় রং (ডার্ক মোড)");
  return (
    <button type="button" onClick={flip} title={label} aria-label={withLabel ? undefined : label} aria-pressed={dark} className={className}>
      <svg
        viewBox="0 0 24 24"
        className="size-4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {dark ? (
          <path d="M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        )}
      </svg>
      {withLabel ? <span>{label}</span> : null}
    </button>
  );
}

/** Runs before the first paint so a dark page never flashes light. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
