"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type PasswordState = { error?: string } | undefined;

export async function setPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await getUser();
  if (!user) redirect("/login");
  // Supabase asks for 2FA before a password change on an account that has it.
  if (user.aal !== "aal2") redirect("/login/mfa?next=/account/password");

  const password = String(formData.get("password") ?? "");
  const again = String(formData.get("again") ?? "");
  if (password.length < 10) return { error: "পাসওয়ার্ড অন্তত ১০ অক্ষরের হতে হবে।" };
  if (password !== again) return { error: "দুটো পাসওয়ার্ড মেলেনি।" };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "নতুন পাসওয়ার্ড আগেরটার মতো হতে পারবে না।" };
    if (error.code === "weak_password") return { error: "পাসওয়ার্ডটি সহজ। আরো লম্বা বা মিশ্র অক্ষরের পাসওয়ার্ড দিন।" };
    return { error: "পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন।" };
  }
  redirect("/");
}
