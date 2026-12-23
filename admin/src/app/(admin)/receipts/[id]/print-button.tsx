"use client";

import { btn } from "@/components/ui";
import { say } from "@/lib/say";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={btn.primary}>
      {say("Print", "প্রিন্ট করুন")}
    </button>
  );
}
