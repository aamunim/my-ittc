"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { say } from "@/lib/say";

export type MoreLink = { href: string; label: string };

/** The hero's "আরও" button: the less used jobs, in a small menu that closes on Esc or a click outside. */
export function MoreMenu({ links }: { links: MoreLink[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (links.length === 0) return null;
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 text-[14.5px] text-white hover:bg-white/20"
      >
        {say("More ", "আরও ")}<span aria-hidden>▾</span>
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute top-12 left-0 z-20 grid min-w-52 rounded-2xl bg-card p-1.5 text-ink shadow-[0_12px_30px_#0003]"
        >
          {links.map((l) => (
            <Link
              key={l.href}
              role="menuitem"
              href={l.href}
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2 text-[14px] hover:bg-page"
            >
              {l.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
