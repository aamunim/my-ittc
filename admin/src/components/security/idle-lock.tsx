"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { lockNow, pingSession } from "@/app/(admin)/session-actions";
import { bnNumber } from "@/lib/format";
import { say } from "@/lib/say";

const KEY = "ittc:last-activity";
const EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "mousemove", "scroll"] as const;

function lastActivity(): number {
  const v = Number(window.localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? v : Date.now();
}

/**
 * Locks the panel after `idleMinutes` with no mouse, keyboard or touch in any of this browser's
 * panel tabs, and keeps the session fresh on the server while someone is working. The server
 * locks the session the same way; this only makes it happen on time and on screen.
 */
export function IdleLock({ idleMinutes }: { idleMinutes: number }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const router = useRouter();

  useEffect(() => {
    const limit = idleMinutes * 60 * 1000;
    let lastWrite = 0;
    let lastPing = Date.now();
    let activeSincePing = false;
    let locking = false;
    window.localStorage.setItem(KEY, String(Date.now()));

    const onActivity = () => {
      const now = Date.now();
      activeSincePing = true;
      if (now - lastWrite > 5000) {
        lastWrite = now;
        window.localStorage.setItem(KEY, String(now));
      }
    };
    for (const e of EVENTS) window.addEventListener(e, onActivity, { passive: true });

    const goToLock = () => {
      const next = `${window.location.pathname}${window.location.search}`;
      router.replace(`/lock?next=${encodeURIComponent(next)}`);
    };

    const tick = async () => {
      if (locking) return;
      const idle = Date.now() - lastActivity();
      const left = Math.ceil((limit - idle) / 1000);
      setSecondsLeft(left <= 60 ? Math.max(left, 0) : null);
      if (idle >= limit) {
        locking = true;
        try {
          await lockNow();
        } finally {
          goToLock();
        }
        return;
      }
      if (activeSincePing && Date.now() - lastPing > 60_000) {
        activeSincePing = false;
        lastPing = Date.now();
        try {
          const r = await pingSession();
          // Locked or ended on the server (say, in another tab): the page itself will say where to go.
          if (!r.ok) window.location.reload();
        } catch {
          // Offline for a moment: try again on the next tick.
        }
      }
    };
    const timer = window.setInterval(tick, 5000);
    return () => {
      window.clearInterval(timer);
      for (const e of EVENTS) window.removeEventListener(e, onActivity);
    };
  }, [idleMinutes, router]);

  if (secondsLeft === null) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#13202b] px-4 py-2.5 text-sm text-white shadow-lg print:hidden"
    >
      {say(`The panel will lock in ${bnNumber(secondsLeft)} seconds if nothing happens. Move the mouse or press any key to stay in.`, `কাজ না করলে ${bnNumber(secondsLeft)} সেকেন্ডের মধ্যে প্যানেল লক হবে। মাউস নাড়ালে বা কোনো বোতাম চাপলেই চালু থাকবে।`)}
    </div>
  );
}
