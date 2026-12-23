"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/components/toast";
import { btn } from "@/components/ui";
import { say } from "@/lib/say";
import { signOutEverywhere } from "./actions";

export function SignOutButton({ userId, name, self }: { userId: string; name: string; self: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  function run() {
    const text = self
      ? say("Sign yourself out of all devices? You will have to sign in again in this browser too.", "নিজেকে সব ডিভাইস থেকে বের করবেন? এই ব্রাউজারেও আবার লগইন করতে হবে।")
      : say(`Sign ${name} out of all devices (computer, phone) now? They can sign in again with their password and code.`, `${name}-কে সব ডিভাইস (কম্পিউটার, ফোন) থেকে এখনই বের করবেন? তিনি পাসওয়ার্ড আর কোড দিয়ে আবার ঢুকতে পারবেন।`);
    if (!window.confirm(text)) return;
    start(async () => {
      try {
        const r = await signOutEverywhere(userId, name);
        if (r?.message) setError(r.message);
        else if (r?.done) {
          setError(null);
          toast(r.done);
          // One's own session ended too: the next page sends this browser to sign in.
          router.refresh();
        }
      } catch {
        setError(say("The server did not answer. Please try again.", "সার্ভারের উত্তর আসেনি। আবার চেষ্টা করুন।"));
      }
    });
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <button type="button" disabled={pending} onClick={run} className={`${btn.secondary} h-9! px-3! text-sm! text-bad`}>
        {pending ? "…" : say("Sign out of all devices", "সব ডিভাইস থেকে বের করুন")}
      </button>
      {error ? <span className="text-[12px] text-bad">{error}</span> : null}
    </span>
  );
}
