"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Counter mode with "print by itself" on: print the new receipt once, then back to the counter
// for the next student.
export function AutoPrint({ receiptId }: { receiptId: string }) {
  const router = useRouter();
  useEffect(() => {
    // Once per receipt: going back to this page must not print it again.
    const key = `printed:${receiptId}`;
    if (sessionStorage.getItem(key)) return;
    let done = false;
    const back = () => {
      if (done) return;
      done = true;
      router.push("/counter");
    };
    window.addEventListener("afterprint", back);
    // Give the page a moment to lay out (fonts, QR code) before the print dialog.
    const t = window.setTimeout(() => {
      sessionStorage.setItem(key, "1");
      window.print();
    }, 400);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", back);
    };
  }, [receiptId, router]);
  return null;
}
