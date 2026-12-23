"use server";

import { redirect } from "next/navigation";
import { lockoutUntil, recordAuthEvent } from "@/lib/auth-events";
import { bnTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { say } from "@/lib/say";

export type FormState = { error?: string; ok?: string } | undefined;

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));
  if (!email || !password) return { error: say("Enter both the email and the password.", "ইমেইল আর পাসওয়ার্ড দুটোই লিখুন।") };

  // Too many wrong passwords for this address, or from this place: wait.
  const until = await lockoutUntil({ email });
  if (until) {
    await recordAuthEvent("locked_out", { email });
    return { error: say(`Too many wrong tries. For safety, sign-in is closed until ${bnTime(until)}.`, `অনেকবার ভুল হয়েছে। নিরাপত্তার জন্য ${bnTime(until)} পর্যন্ত লগইন বন্ধ থাকবে।`) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code !== "email_not_confirmed" && error.status !== 429) await recordAuthEvent("login_failed", { email });
    if (error.code === "email_not_confirmed") return { error: say("The email has not been confirmed yet. Click the link in the email.", "ইমেইল এখনো নিশ্চিত করা হয়নি। ইমেইলের লিংকে ক্লিক করুন।") };
    if (error.status === 429) return { error: say("Too many tries. Please try again after a while.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।") };
    return { error: say("The email or password is wrong.", "ইমেইল বা পাসওয়ার্ড ভুল।") };
  }
  await recordAuthEvent("login_ok", { email, userId: data.user?.id });
  redirect(`/login/mfa?next=${encodeURIComponent(next)}`);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
