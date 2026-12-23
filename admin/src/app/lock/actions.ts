"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { lockoutUntil, recordAuthEvent } from "@/lib/auth-events";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type UnlockState = { error?: string } | undefined;

// Unlock a session locked for being idle: a fresh authenticator code on this session.
export async function unlockSession(_prev: UnlockState, formData: FormData): Promise<UnlockState> {
  const next = safeNext(formData.get("next"));
  const factorId = String(formData.get("factorId") ?? "");
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: say("Enter the 6-digit code shown in the app.", "অ্যাপে দেখানো ৬ অঙ্কের কোড লিখুন।") };

  const user = await getUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  if (await lockoutUntil({ userId: user.id })) {
    await recordAuthEvent("locked_out", { userId: user.id, email: user.email });
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?reason=locked");
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) {
    if (error.status === 429) return { error: say("Too many tries. Please try again after a while.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।") };
    await recordAuthEvent("unlock_failed", { userId: user.id, email: user.email });
    return { error: say("The code does not match. Enter the code the app shows now.", "কোড মেলেনি। অ্যাপে এখনকার কোডটি আবার লিখুন।") };
  }
  // The client now holds the new token with the fresh code; the database checks it.
  const { error: unlockError } = await supabase.rpc("unlock_my_session");
  if (unlockError) return { error: say("It could not be unlocked. Enter the code again.", "লক খোলা যায়নি। আবার কোড দিন।") };
  redirect(next);
}

export async function signOutFromLock(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
