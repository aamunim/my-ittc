"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { lockoutUntil, recordAuthEvent } from "@/lib/auth-events";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { say } from "@/lib/say";

export type VerifyState = { error?: string } | undefined;
export type EnrollState =
  | { error?: string; factorId?: string; qrCode?: string; secret?: string }
  | undefined;

function readCode(formData: FormData): string | null {
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

// The 6-digit code from the authenticator app; on success the session becomes aal2.
export async function verifyCode(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const factorId = String(formData.get("factorId") ?? "");
  const code = readCode(formData);
  const next = safeNext(formData.get("next"));
  if (!code) return { error: say("Enter the 6-digit code shown in the app.", "অ্যাপে দেখানো ৬ অঙ্কের কোড লিখুন।") };

  const user = await getUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  // Five wrong codes in fifteen minutes: signed out, and the password is needed again.
  if (await lockoutUntil({ userId: user.id })) {
    await recordAuthEvent("locked_out", { userId: user.id, email: user.email });
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?reason=locked");
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) {
    if (error.status === 429) return { error: say("Too many tries. Please try again after a while.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।") };
    await recordAuthEvent("mfa_failed", { userId: user.id, email: user.email });
    return { error: say("The code does not match. Enter the code the app shows now.", "কোড মেলেনি। অ্যাপে এখনকার কোডটি আবার লিখুন।") };
  }
  await recordAuthEvent("mfa_ok", { userId: user.id, email: user.email });
  redirect(next);
}

// Starts setting up an authenticator app: drops any half-finished setup, then returns a new
// QR code. The factor counts only once confirmCode verifies a code from it.
export async function startEnroll(): Promise<EnrollState> {
  const supabase = await createClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { error: say("2FA cannot be set up right now. Please try again.", "এখন 2FA সেট করা যাচ্ছে না। আবার চেষ্টা করুন।") };
  if (factors.totp.length > 0) return { error: say("This account already has 2FA. Refresh the page.", "এই অ্যাকাউন্টে 2FA আগেই সেট করা আছে। পাতাটি রিফ্রেশ করুন।") };

  for (const f of factors.all) {
    if (f.factor_type === "totp" && f.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "MY ITTC",
    friendlyName: `MY ITTC ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) return { error: say("2FA cannot be set up right now. Please try again.", "এখন 2FA সেট করা যাচ্ছে না। আবার চেষ্টা করুন।") };
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}
