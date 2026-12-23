"use server";

import { redirect } from "next/navigation";
import { checkSession, getUser } from "@/lib/auth";
import { lockoutUntil, recordAuthEvent } from "@/lib/auth-events";
import { mfaIsFresh } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

/** The browser's heartbeat while someone is working: keeps the session fresh, says if it is not. */
export async function pingSession(): Promise<{ ok: boolean }> {
  const user = await getUser();
  if (!user || user.aal !== "aal2") return { ok: false };
  const s = await checkSession();
  return { ok: s.state === "ok" };
}

/** The browser's idle timer ran out: lock now (the server would on the next visit anyway). */
export async function lockNow(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("lock_my_session");
}

/** Whether a risky change may go ahead without asking for a code. */
export async function stepUpStatus(): Promise<{ fresh: boolean }> {
  const supabase = await createClient();
  const [{ data: claims }, { data: settings }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("app_settings").select("step_up_enabled").maybeSingle(),
  ]);
  if (settings && settings.step_up_enabled === false) return { fresh: true };
  return { fresh: mfaIsFresh(claims?.claims as Record<string, unknown> | undefined) };
}

export type StepUpResult = { ok: true } | { ok: false; error: string };

/** A fresh authenticator code for risky changes in the next few minutes. */
export async function stepUpVerify(code: string): Promise<StepUpResult> {
  const clean = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return { ok: false, error: say("Enter the 6-digit code shown in the app.", "অ্যাপে দেখানো ৬ অঙ্কের কোড লিখুন।") };
  const user = await getUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  if (await lockoutUntil({ userId: user.id })) {
    await recordAuthEvent("locked_out", { userId: user.id, email: user.email });
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?reason=locked");
  }
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp[0];
  if (!totp) return { ok: false, error: say("This account has no authenticator set up.", "এই অ্যাকাউন্টে অথেনটিকেটর সেট করা নেই।") };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: clean });
  if (error) {
    if (error.status === 429) return { ok: false, error: say("Too many tries. Please try again after a while.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।") };
    await recordAuthEvent("step_up_failed", { userId: user.id, email: user.email });
    return { ok: false, error: say("The code does not match. Enter the code the app shows now.", "কোড মেলেনি। অ্যাপে এখনকার কোডটি আবার লিখুন।") };
  }
  await recordAuthEvent("step_up_ok", { userId: user.id, email: user.email });
  return { ok: true };
}
