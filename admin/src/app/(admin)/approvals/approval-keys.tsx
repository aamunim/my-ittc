"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { say } from "@/lib/say";

// J and K move through the list, A approves after a confirm, R rejects (or puts the cursor in the note first,
// since a rejection needs one). Keys typed into a field are left alone.
export function ApprovalKeys({ prevHref, nextHref }: { prevHref: string | null; nextHref: string | null }) {
  const router = useRouter();
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
      const t = ev.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      const key = ev.key.toLowerCase();
      if (key === "j" && nextHref) router.push(nextHref, { scroll: false });
      else if (key === "k" && prevHref) router.push(prevHref, { scroll: false });
      else if (key === "a") {
        // One stray key must not approve money: ask first.
        const ok = document.getElementById("decide-approve");
        if (ok && window.confirm(say("Approve this request?", "অনুরোধটি অনুমোদন দেবেন?"))) ok.click();
      } else if (key === "r") {
        const note = document.getElementById("decide-note");
        if (note instanceof HTMLInputElement && note.value.trim()) document.getElementById("decide-reject")?.click();
        else note?.focus();
      } else return;
      ev.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, prevHref, nextHref]);
  return null;
}
