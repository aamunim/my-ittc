"use client";

import { useEffect } from "react";

// "/" goes to the search box. A letter typed with nothing focused goes there too, so a barcode
// scanner (which types the code and then Enter) works without a click first. Digits are left
// for picking installments.
export function CounterKeys() {
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      const box = document.getElementById("counter-search");
      if (!(box instanceof HTMLInputElement)) return;
      if (ev.key === "/") {
        ev.preventDefault();
        box.focus();
        box.select();
      } else if (/^\p{L}$/u.test(ev.key)) {
        box.value = "";
        box.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
