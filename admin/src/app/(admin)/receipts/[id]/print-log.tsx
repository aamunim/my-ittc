"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { logReceiptPrint } from "./print-actions";

// Every print of the receipt (the button, Ctrl+P, or printing by itself) is noted when the print
// window closes; the page then refreshes so the next print carries the duplicate stamp. The
// browser cannot tell a finished print from a cancelled one, so opening the window counts.
export function PrintLog({ receiptId }: { receiptId: string }) {
  const router = useRouter();
  useEffect(() => {
    const done = () => {
      void logReceiptPrint(receiptId).then(() => router.refresh());
    };
    window.addEventListener("afterprint", done);
    return () => window.removeEventListener("afterprint", done);
  }, [receiptId, router]);
  return null;
}
