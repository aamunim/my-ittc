"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

// Who gets a scan. The global listener (components/scan) reads the scanner on every page and
// hands each scan to the newest handler a page registered; if none takes it, the scan popup
// opens. A page with its own use for the scanner (the receipt paper check, the test box)
// registers with useScanHandler.

export type Scan = {
  text: string;
  /** Average time between keys, in ms. */
  msPerKey: number;
  /** The computer's keyboard typed other characters than the keys (a Bangla layout, say). */
  otherLayout: boolean;
};

type Handler = (scan: Scan) => boolean;
const handlers: { current: Handler }[] = [];

export function dispatchScan(scan: Scan): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i].current(scan)) return true;
  return false;
}

/** While mounted, scans go to handler first; return false to pass one on. */
export function useScanHandler(handler: Handler): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const entry = { current: (s: Scan) => ref.current(s) };
    handlers.push(entry);
    return () => {
      const i = handlers.indexOf(entry);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, []);
}

// Preferences, kept in this browser.
const PREF = { sound: "scan-sound", counter: "scan-counter-direct" } as const;
export type ScanPref = keyof typeof PREF;

export function scanPref(name: ScanPref): boolean {
  try {
    return localStorage.getItem(PREF[name]) !== "off";
  } catch {
    return true;
  }
}

export function setScanPref(name: ScanPref, on: boolean): void {
  try {
    localStorage.setItem(PREF[name], on ? "on" : "off");
    window.dispatchEvent(new Event("scan-pref"));
  } catch {
    // Private mode: the default stays.
  }
}

/** A preference as React state, following changes in other tabs too. */
export function useScanPref(name: ScanPref): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("scan-pref", onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener("scan-pref", onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    () => scanPref(name),
    () => true,
  );
}

/** A short beep: ok rises, warn is two low notes. */
export function beep(tone: "ok" | "warn" | "bad"): void {
  if (!scanPref("sound")) return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = tone === "ok" ? [880, 1320] : tone === "warn" ? [440, 440] : [220, 180];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = tone === "ok" ? "sine" : "square";
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.13;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.12);
    });
    window.setTimeout(() => void ctx.close(), 600);
  } catch {
    // No sound is fine.
  }
}

// The last few scans in this tab, for the popup and the scanner page.
export type ScanHistoryItem = { raw: string; label: string; tone: "ok" | "warn" | "bad"; at: number };
const HISTORY = "scan-history";

export function scanHistory(): ScanHistoryItem[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(HISTORY) ?? "[]");
    return Array.isArray(v) ? (v as ScanHistoryItem[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function addScanHistory(item: ScanHistoryItem): void {
  try {
    const next = [item, ...scanHistory().filter((x) => x.raw !== item.raw)].slice(0, 8);
    sessionStorage.setItem(HISTORY, JSON.stringify(next));
    window.dispatchEvent(new Event("scan-history"));
  } catch {
    // Nothing kept.
  }
}
