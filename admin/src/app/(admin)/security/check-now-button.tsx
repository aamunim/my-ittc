"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/components/toast";
import { btn } from "@/components/ui";
import { checkIntegrityNow } from "./actions";

export function CheckNowButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  function run() {
    start(async () => {
      try {
        const r = await checkIntegrityNow();
        if (r?.message) setError(r.message);
        else if (r?.done) {
          setError(null);
          toast(r.done);
          router.refresh();
        }
      } catch {
        setError("সার্ভারের উত্তর আসেনি। আবার চেষ্টা করুন।");
      }
    });
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <button type="button" disabled={pending} onClick={run} className={btn.secondary}>
        {pending ? "যাচাই হচ্ছে…" : "এখনই যাচাই করুন"}
      </button>
      {error ? <span className="text-[12px] text-bad">{error}</span> : null}
    </span>
  );
}
