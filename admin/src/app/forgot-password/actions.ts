"use server";

import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type ResetState = { error?: string; sent?: boolean } | undefined;

export async function sendReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email.includes("@")) return { error: say("Enter a correct email.", "সঠিক ইমেইল লিখুন।") };

  // No redirectTo: the link comes from the project's "Reset password" email template, which
  // points at {{ .SiteURL }}/auth/confirm (admin/README.md), never at a host from the request.
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error?.status === 429) return { error: say("Too many tries. Please try again after a while.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।") };
  // Same answer whether or not the address has an account.
  return { sent: true };
}
