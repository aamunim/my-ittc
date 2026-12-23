"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { lookupScan } from "@/app/(admin)/scan/actions";
import { ScanDetector, SCAN_GAP_MS, usKey } from "@/lib/scan";
import { type Scan, addScanHistory, beep, dispatchScan, scanPref } from "@/lib/scan-bus";
import type { ScanReply } from "@/lib/scan-types";
import { say } from "@/lib/say";
import { ScanPopup, scanTone, scanLabel } from "./scan-popup";

const REPLAYED = new WeakSet<Event>();

const TEXT_TYPES = new Set(["text", "search", "email", "tel", "url", "number", "password"]);

// A box a scan could be typed into; false for ones to leave alone; null for no box at all
// (checkboxes and buttons count as none: keys typed there type nothing).
function editableOf(t: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null | false {
  if (!(t instanceof HTMLElement)) return null;
  if (t instanceof HTMLTextAreaElement) return t;
  if (t instanceof HTMLInputElement) return TEXT_TYPES.has(t.type) ? t : t.type === "date" || t.type === "time" ? false : null;
  if (t.isContentEditable || t instanceof HTMLSelectElement) return false;
  return null;
}

// Puts a value back in a box React controls, so its state follows.
function restoreValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Reads the scanner on every admin page. Keys typed on no box are held for a moment: if more
 * come at a scanner's pace they are a scan, otherwise they are sent on as typed (so page
 * shortcuts still work). In a text box a scan is taken out of the box again.
 */
export function ScanListener() {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const [reply, setReply] = useState<ScanReply | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const open = useCallback(
    async (raw: string) => {
      const n = ++seq.current;
      setReply(null);
      setPending(raw);
      let r: ScanReply;
      try {
        r = await lookupScan(raw);
      } catch {
        r = { raw, result: { type: "error" }, canTake: false, canApprove: false, canCards: false };
      }
      if (n !== seq.current) return;
      setPending(null);
      const tone = scanTone(r.result);
      beep(tone);
      addScanHistory({ raw, label: scanLabel(r.result), tone, at: Date.now() });
      // At the counter a good card or code opens the student straight away.
      const res = r.result;
      if (pathRef.current === "/counter" && r.canTake && scanPref("counter") && res.type === "student" && tone === "ok") {
        setReply(null);
        setToast(`${res.student.name} · ${res.student.code}`);
        router.push(`/counter?id=${res.student.id}`);
        return;
      }
      setReply(r);
    },
    [router],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const det = new ScanDetector();
    let held: KeyboardEvent[] = [];
    let timer = 0;
    let other = 0;
    let box: { el: HTMLInputElement | HTMLTextAreaElement; before: string } | null = null;
    let firstAt = 0;

    function replay() {
      window.clearTimeout(timer);
      const keys = held;
      held = [];
      for (const k of keys) {
        const copy = new KeyboardEvent("keydown", {
          key: k.key,
          code: k.code,
          shiftKey: k.shiftKey,
          bubbles: true,
          cancelable: true,
        });
        REPLAYED.add(copy);
        (k.target instanceof Node && k.target.isConnected ? k.target : document.body).dispatchEvent(copy);
      }
    }

    function onKey(ev: KeyboardEvent) {
      if (REPLAYED.has(ev) || ev.isComposing) return;
      const now = ev.timeStamp || performance.now();
      if (ev.ctrlKey || ev.metaKey || ev.altKey) {
        replay();
        det.reset();
        return;
      }
      const target = editableOf(ev.target);
      if (target === false) return; // select boxes and rich text: leave alone

      if (ev.key === "Enter" || ev.key === "Tab") {
        const length = det.length;
        const elapsed = now - firstAt;
        const text = det.length ? det.finish(now) : null;
        if (text) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          window.clearTimeout(timer);
          held = [];
          if (box && box.el === target) restoreValue(box.el, box.before);
          box = null;
          const scan: Scan = { text, msPerKey: Math.round(elapsed / Math.max(1, length - 1)), otherLayout: other > 0 };
          other = 0;
          if (!dispatchScan(scan)) void open(text);
          return;
        }
        replay();
        box = null;
        other = 0;
        return;
      }

      // An English character is taken as typed; anything else (a Bangla layout) from the key.
      const ascii = ev.key.length === 1 && ev.key.charCodeAt(0) < 128 ? ev.key : null;
      const ch = ascii ?? usKey(ev.code, ev.shiftKey, ev.getModifierState?.("CapsLock") ?? false) ?? (ev.key.length === 1 ? ev.key : null);
      if (ch === null) return;
      if (!det.active(now)) {
        // A new run: remember the box as it was, to take a scan back out of it.
        replay();
        box = target ? { el: target, before: target.value } : null;
        firstAt = now;
        other = 0;
      }
      det.push(ch, now);
      if (!ascii && ev.key.length === 1) other++;

      // On no box, hold the key until it is clear whether a scan is coming. Space is left
      // alone (it scrolls the page).
      if (!target && ev.key !== " ") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        held.push(ev);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          // A long run with no Enter is a scanner without one: take it as a scan.
          if (det.length >= 8) {
            const text = det.finish(performance.now() - 1);
            held = [];
            if (text) {
              if (!dispatchScan({ text, msPerKey: 0, otherLayout: other > 0 })) void open(text);
              return;
            }
          }
          det.reset();
          replay();
        }, SCAN_GAP_MS + 20);
      }
    }

    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.clearTimeout(timer);
    };
  }, [open]);

  // Others (the scanner page's history) can ask to open a code again.
  useEffect(() => {
    const onAgain = (e: Event) => {
      const raw = (e as CustomEvent<string>).detail;
      if (typeof raw === "string" && raw) void open(raw);
    };
    window.addEventListener("scan-open", onAgain);
    return () => window.removeEventListener("scan-open", onAgain);
  }, [open]);

  return (
    <>
      {pending !== null || reply ? (
        <ScanPopup
          reply={reply}
          pending={pending}
          onClose={() => {
            seq.current++;
            setReply(null);
            setPending(null);
          }}
          onOpen={(raw) => void open(raw)}
        />
      ) : null}
      {toast ? (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-nav px-4 py-2 text-[14px] text-white shadow-xl md:bottom-28 print:hidden"
        >
          <span className="size-2 rounded-full bg-[#3ddc84]" />{say(` Scan: ${toast}`, ` স্ক্যান: ${toast}`)}
        </div>
      ) : null}
    </>
  );
}
