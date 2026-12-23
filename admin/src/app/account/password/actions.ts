"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type PasswordState = { error?: string } | undefined;

export async function setPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await getUser();
  if (!user) redirect("/login");
  // Supabase asks for 2FA before a password change on an account that has it.
  if (user.aal !== "aal2") redirect("/login/mfa?next=/account/password");

  const password = String(formData.get("password") ?? "");
  const again = String(formData.get("again") ?? "");
  if (password.length < 10) return { error: say("The password must have at least 10 characters.", "পাসওয়ার্ড অন্তত ১০ অক্ষরের হতে হবে।") };
  if (password !== again) return { error: say("The two passwords do not match.", "দুটো পাসওয়ার্ড মেলেনি।") };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: say("The new password cannot be the same as the old one.", "নতুন পাসওয়ার্ড আগেরটার মতো হতে পারবে না।") };
    if (error.code === "weak_password") return { error: say("The password is too simple. Use a longer one, or mix the characters.", "পাসওয়ার্ডটি সহজ। আরো লম্বা বা মিশ্র অক্ষরের পাসওয়ার্ড দিন।") };
    return { error: say("The password could not be changed. Please try again.", "পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন।") };
  }
  // A password a super admin set is now replaced: lift the "choose your own" mark, then take a
  // fresh token so the panel sees it gone.
  if (user.mustChangePassword) {
    const admin = createAdminClient();
    if (!admin) return { error: say("The password is changed, but the mark on it could not be removed because the server key is not set. Tell the super admin.", "পাসওয়ার্ড বদলেছে, কিন্তু সার্ভারের key না থাকায় চিহ্নটা সরানো যায়নি। সুপার অ্যাডমিনকে জানান।") };
    const { error: metaError } = await admin.auth.admin.updateUserById(user.id, { app_metadata: { must_change_password: null } });
    if (metaError) return { error: say("The password is changed, but the next step failed. Sign in again and see.", "পাসওয়ার্ড বদলেছে, কিন্তু পরের ধাপে সমস্যা হয়েছে। আবার লগইন করে দেখুন।") };
    await supabase.auth.refreshSession();
  }
  redirect("/");
}
