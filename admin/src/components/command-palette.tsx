"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { say } from "@/lib/say";

export type PaletteItem = { href: string; label: string; icon: IconName };

// Ctrl K (⌘K on a Mac) from any page: jump to a page, or search students by ID, name or phone.
export function CommandPalette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    const pages = t ? items.filter((i) => i.label.toLowerCase().includes(t)) : items;
    const list: { key: string; label: string; icon: IconName; href: string }[] = [];
    if (t) list.push({ key: "search", label: say(`Find students: “${q.trim()}”`, `স্টুডেন্ট খুঁজুন: “${q.trim()}”`), icon: "search", href: `/students?q=${encodeURIComponent(q.trim())}` });
    // Text with a digit may be a receipt number.
    if (/[0-9০-৯]/.test(t)) list.push({ key: "receipt", label: say(`Find receipt: “${q.trim()}”`, `রসিদ খুঁজুন: “${q.trim()}”`), icon: "receipt", href: `/receipts?q=${encodeURIComponent(q.trim())}` });
    for (const p of pages) list.push({ key: p.href, label: p.label, icon: p.icon, href: p.href });
    return list;
  }, [q, items]);

  useEffect(() => input.current?.focus(), []);

  function go(href: string) {
    onClose();
    router.push(href);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-nav/40 p-4 pt-[12vh] backdrop-blur-[2px] print:hidden" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={say("Quick search", "দ্রুত খোঁজা")}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Icon name="search" className="size-5 text-muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setAt((a) => Math.min(a + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAt((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && results[at]) {
                e.preventDefault();
                go(results[at].href);
              }
            }}
            placeholder={say("Page name, student ID, name, phone or receipt no.", "পাতার নাম, স্টুডেন্টের ID, নাম, ফোন বা রসিদ নং")}
            aria-label={say("Search", "খুঁজুন")}
            className="h-13 w-full bg-transparent text-[15px] placeholder:text-muted"
            // The box itself is the focus mark here; the page-wide focus ring would cut it in half.
            style={{ outline: "none" }}
          />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-muted">Esc</kbd>
        </div>
        <ul role="listbox" className="max-h-80 overflow-y-auto p-2">
          {results.map((r, i) => (
            <li key={r.key} role="option" aria-selected={i === at}>
              <button
                type="button"
                onMouseEnter={() => setAt(i)}
                onClick={() => go(r.href)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] ${i === at ? "bg-accent-soft text-accent-dark" : "text-ink"}`}
              >
                <Icon name={r.icon} className="size-4.5 shrink-0" />
                {r.label}
              </button>
            </li>
          ))}
          {results.length === 0 ? <li className="px-3 py-3 text-sm text-muted">{say("Nothing found.", "কিছু পাওয়া যায়নি।")}</li> : null}
        </ul>
      </div>
    </div>
  );
}
