"use server";

import { stepUpMessage, isStepUpError, mfaIsFresh } from "@/lib/security";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { CAN, type StaffRole } from "@/lib/roles";
import { isStaffRole, normalizeEmail } from "@/lib/staff";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noKey = () => say("The server key is not set, so this cannot be done. See the message at the top of the page.", "সার্ভারের key বসানো নেই, তাই এটা করা যাচ্ছে না। পাতার ওপরের বার্তা দেখুন।");
const failed = () => say("That did not work. Please try again.", "করা যায়নি। আবার চেষ্টা করুন।");

export type InviteState =
  | { errors?: Record<string, string>; message?: string; values?: Record<string, string>; sent?: { email: string; userId: string } }
  | undefined;
export type RowState = { message?: string; done?: string; link?: string } | undefined;

// Auth's admin API skips the database's own step-up check, so these ask for it here.
async function mfaIsFreshNow(): Promise<boolean> {
  const supabase = await createClient();
  const [{ data }, { data: settings }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("app_settings").select("step_up_enabled").maybeSingle(),
  ]);
  if (settings && settings.step_up_enabled === false) return true;
  return mfaIsFresh(data?.claims as Record<string, unknown> | undefined);
}

function tableError(error: { code?: string; message?: string }): string {
  if (isStepUpError(error.message)) return stepUpMessage();
  if (error.code === "42501" || error.message?.includes("row-level security")) return say("You are not allowed to do this (you cannot change your own row).", "এটা করার অনুমতি আপনার নেই (নিজের সারি বদলানো যায় না)।");
  return failed();
}

// The link from Auth's invite email, built on the panel's own address so it can
// be sent by hand when the email does not arrive. It lands on /auth/confirm, then 2FA, then
// choosing a password, the same as the email's link.
async function confirmLink(tokenHash: string, type: "invite" | "recovery"): Promise<string> {
  const h = await headers();
  const site = publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"));
  return `${site}/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=${type}`;
}

// An invited staff member who has never signed in, with their email. Links and invites are
// only ever made for these: never for other accounts (students'), and never a sign-in link
// for someone already using the panel.
async function invitedStaff(userId: string): Promise<{ email: string } | { message: string }> {
  if (!UUID.test(userId)) return { message: failed() };
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  const supabase = await createClient();
  const { data: row } = await supabase.from("staff").select("active").eq("user_id", userId).maybeSingle();
  if (!row) return { message: say("The staff member was not found.", "স্টাফকে পাওয়া যায়নি।") };
  if (!row.active) return { message: say("Staff who are turned off cannot be invited. Turn them on again first.", "বন্ধ করা স্টাফকে আমন্ত্রণ পাঠানো যায় না। আগে আবার চালু করুন।") };
  const { data: u } = await admin.auth.admin.getUserById(userId);
  if (!u.user?.email) return { message: say("This account has no email.", "এই অ্যাকাউন্টে কোনো ইমেইল নেই।") };
  if (u.user.last_sign_in_at)
    return { message: say("They have signed in before. If they forget the password, they can use \"Forgot your password?\" on the sign-in page.", "ইনি আগেই লগইন করেছেন। পাসওয়ার্ড ভুলে গেলে লগইন পাতার \"পাসওয়ার্ড ভুলে গেছেন\" ব্যবহার করবেন।") };
  return { email: u.user.email };
}

export async function inviteStaff(_prev: InviteState, formData: FormData): Promise<InviteState> {
  await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  const fullName = String(formData.get("full_name") ?? "").trim().replace(/\s+/g, " ");
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const role = String(formData.get("role") ?? "");
  const values = { full_name: fullName, email: String(formData.get("email") ?? ""), role };
  const errors: Record<string, string> = {};
  if (!fullName) errors.full_name = say("Enter the name.", "নাম লিখুন।");
  else if (fullName.length > 100) errors.full_name = say("Keep it within 100 characters.", "১০০ অক্ষরের মধ্যে রাখুন।");
  if (!email) errors.email = say("Enter a correct email.", "সঠিক ইমেইল লিখুন।");
  if (!isStaffRole(role)) errors.role = say("Choose a role.", "ভূমিকা বাছুন।");
  if (Object.keys(errors).length || !email || !isStaffRole(role)) return { errors, values };

  const admin = createAdminClient();
  if (!admin) return { message: noKey(), values };

  // No redirectTo: the invite email's link comes from the project's template
  // ({{ .SiteURL }}/auth/confirm, admin/README.md).
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email);
  if (error || !data.user) {
    if (error?.status === 429) return { message: say("Too many emails have been sent. Please try again after a while.", "এখন অনেক ইমেইল গেছে। কিছুক্ষণ পর আবার চেষ্টা করুন।"), values };
    if (error?.code === "email_exists" || error?.status === 422)
      return { message: say("An account with this email already exists. If they were staff before, turn them on again from the list.", "এই ইমেইলে আগে থেকেই একটা অ্যাকাউন্ট আছে। পুরনো স্টাফ হলে তালিকা থেকে আবার চালু করুন।"), values };
    return { message: failed(), values };
  }
  const userId = data.user.id;

  const supabase = await createClient();
  const { data: existing } = await supabase.from("staff").select("user_id").eq("user_id", userId).maybeSingle();
  if (existing) return { message: say("This email is already on the staff list. The invitation has been sent again.", "এই ইমেইল আগেই স্টাফের তালিকায় আছে। আমন্ত্রণ আবার পাঠানো হয়েছে।"), values };

  const { error: insertError } = await supabase.from("staff").insert({ user_id: userId, full_name: fullName, role });
  if (insertError) {
    // Do not leave an account behind that has no staff row; only one this call just made.
    if (!data.user.last_sign_in_at) await admin.auth.admin.deleteUser(userId);
    return { message: tableError(insertError), values };
  }
  revalidatePath("/staff");
  return { sent: { email, userId } };
}

// The invite link, to send by hand when the email does not arrive.
export async function copyLink(userId: string): Promise<RowState> {
  await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  const who = await invitedStaff(userId);
  if ("message" in who) return who;
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email: who.email });
  if (error || !data.properties?.hashed_token) return { message: failed() };
  return { link: await confirmLink(data.properties.hashed_token, "invite"), done: say("The link has been made.", "লিংক তৈরি হয়েছে।") };
}

// Send the invite email again to someone who has not signed in yet.
export async function resendInvite(userId: string): Promise<RowState> {
  await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  const who = await invitedStaff(userId);
  if ("message" in who) return who;
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  const { error } = await admin.auth.admin.inviteUserByEmail(who.email);
  if (error?.status === 429) return { message: say("Too many emails have been sent. Try again after a while, or copy the link and send it.", "এখন অনেক ইমেইল গেছে। কিছুক্ষণ পর আবার চেষ্টা করুন, বা লিংক কপি করে পাঠান।") };
  if (error) return { message: failed() };
  return { done: say("The invitation has been sent again.", "আমন্ত্রণ আবার পাঠানো হয়েছে।") };
}

export async function changeRole(userId: string, role: string): Promise<RowState> {
  const me = await requireRole(CAN.manageStaff);
  if (!UUID.test(userId) || !isStaffRole(role)) return { message: failed() };
  if (userId === me.id) return { message: say("You cannot change your own role.", "নিজের ভূমিকা বদলানো যায় না।") };
  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").update({ role: role as StaffRole }).eq("user_id", userId).select("user_id");
  if (error) return { message: tableError(error) };
  if (!data?.length) return { message: say("You are not allowed to do this.", "এটা করার অনুমতি আপনার নেই।") };
  revalidatePath("/staff");
  return { done: say("The role has been changed.", "ভূমিকা বদলানো হয়েছে।") };
}

// Turning someone off stops them at once: every page and every database call checks that the
// staff row is active. Their past work stays as it is.
export async function setActive(userId: string, active: boolean): Promise<RowState> {
  const me = await requireRole(CAN.manageStaff);
  if (!UUID.test(userId)) return { message: failed() };
  if (userId === me.id) return { message: say("You cannot turn yourself off.", "নিজেকে বন্ধ করা যায় না।") };
  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").update({ active }).eq("user_id", userId).select("user_id");
  if (error) return { message: tableError(error) };
  if (!data?.length) return { message: say("You are not allowed to do this.", "এটা করার অনুমতি আপনার নেই।") };
  revalidatePath("/staff");
  return { done: active ? say("Turned on again.", "আবার চালু করা হয়েছে।") : say("Turned off.", "বন্ধ করা হয়েছে।") };
}

// Remove every 2FA factor, for a lost phone. They set up 2FA again at their next sign-in.
export async function resetMfa(userId: string): Promise<RowState> {
  const me = await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  if (!UUID.test(userId)) return { message: failed() };
  if (userId === me.id) return { message: say("You cannot reset your own 2FA here.", "নিজের 2FA এখান থেকে রিসেট করা যায় না।") };
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  // Only staff: this page must not reach other accounts (for example students').
  const supabase = await createClient();
  const { data: row } = await supabase.from("staff").select("user_id").eq("user_id", userId).maybeSingle();
  if (!row) return { message: say("The staff member was not found.", "স্টাফকে পাওয়া যায়নি।") };
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) return { message: failed() };
  for (const f of data.factors) {
    const { error: e } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
    if (e) return { message: failed() };
  }
  await logSecurity(userId, "mfa_reset");
  revalidatePath("/staff");
  return { done: data.factors.length ? say("The 2FA has been reset. They will set it up again at the next sign-in.", "2FA রিসেট হয়েছে। পরের লগইনে নতুন করে চালু করবেন।") : say("They had no 2FA.", "এঁর কোনো 2FA চালু ছিল না।") };
}

// An audit line for work done in Auth, which no table trigger sees. A missing line must not
// undo the change, so a failure is only reported.
async function logSecurity(userId: string, event: "password_set" | "password_link" | "password_email" | "mfa_reset"): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_staff_security", { p_user: userId, p_event: event });
  return !error;
}

const notLogged = () => say(" (It could not be written in the audit log.)", " (অডিট লগে লেখা যায়নি।)");

// A staff member who has already signed in, so has a password to change: not oneself (that is
// the account page), not someone still on an invite, and never an account that is not staff.
async function passwordTarget(userId: string, meId: string): Promise<{ email: string } | { message: string }> {
  if (!UUID.test(userId)) return { message: failed() };
  if (userId === meId) return { message: say("Change your own password on your account page.", "নিজের পাসওয়ার্ড বদলাবেন নিজের অ্যাকাউন্ট পাতা থেকে।") };
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  const supabase = await createClient();
  const { data: row } = await supabase.from("staff").select("active").eq("user_id", userId).maybeSingle();
  if (!row) return { message: say("The staff member was not found.", "স্টাফকে পাওয়া যায়নি।") };
  if (!row.active) return { message: say("The password of staff who are turned off cannot be changed. Turn them on again first.", "বন্ধ করা স্টাফের পাসওয়ার্ড বদলানো যায় না। আগে আবার চালু করুন।") };
  const { data: u } = await admin.auth.admin.getUserById(userId);
  if (!u.user?.email) return { message: say("This account has no email.", "এই অ্যাকাউন্টে কোনো ইমেইল নেই।") };
  if (!u.user.last_sign_in_at) return { message: say("They have not accepted the invitation yet. Send the invitation link.", "ইনি এখনো আমন্ত্রণ গ্রহণ করেননি। আমন্ত্রণের লিংক পাঠান।") };
  return { email: u.user.email };
}

export type PasswordState = { message?: string; done?: string; values?: { must: boolean } } | undefined;

// A super admin sets someone's password (another super admin's too). Auth signs them out
// everywhere when the password changes. With "must", they choose their own at the next sign-in.
export async function setStaffPassword(userId: string, _prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const me = await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  const password = String(formData.get("password") ?? "");
  const must = formData.get("must") === "on";
  const values = { must };
  if (password.length < 10) return { message: say("The password must have at least 10 characters.", "পাসওয়ার্ড অন্তত ১০ অক্ষরের হতে হবে।"), values };
  if (password.length > 72) return { message: say("Keep the password within 72 characters.", "পাসওয়ার্ড ৭২ অক্ষরের মধ্যে রাখুন।"), values };
  if (password.trim() !== password) return { message: say("The password cannot start or end with a space.", "পাসওয়ার্ডের শুরু বা শেষে ফাঁকা জায়গা রাখবেন না।"), values };
  const who = await passwordTarget(userId, me.id);
  if ("message" in who) return { ...who, values };
  const admin = createAdminClient();
  if (!admin) return { message: noKey(), values };
  const { error } = await admin.auth.admin.updateUserById(userId, {
    password,
    app_metadata: { must_change_password: must ? true : null },
  });
  if (error) {
    if (error.code === "weak_password") return { message: say("The password is too simple. Use a longer one, or mix the characters.", "পাসওয়ার্ডটি সহজ। আরো লম্বা বা মিশ্র অক্ষরের পাসওয়ার্ড দিন।"), values };
    return { message: failed(), values };
  }
  const logged = await logSecurity(userId, "password_set");
  revalidatePath("/staff");
  return {
    done:
      (must
        ? say("The password has been set. They are signed out of all devices, and will set their own password at the next sign-in.", "পাসওয়ার্ড বসানো হয়েছে। সব ডিভাইস থেকে লগআউট হয়ে গেছেন; পরের লগইনে নিজের পাসওয়ার্ড বসাবেন।")
        : say("The password has been set. They are signed out of all devices.", "পাসওয়ার্ড বসানো হয়েছে। সব ডিভাইস থেকে লগআউট হয়ে গেছেন।")) + (logged ? "" : notLogged()),
  };
}

// Send the "reset password" email, the same one the login page's "forgot password" sends.
export async function emailPasswordReset(userId: string): Promise<RowState> {
  const me = await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  const who = await passwordTarget(userId, me.id);
  if ("message" in who) return who;
  // No redirectTo: the link comes from the project's "Reset password" template.
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(who.email);
  if (error?.status === 429) return { message: say("Too many emails have been sent. Try again after a while, or copy the link and send it.", "এখন অনেক ইমেইল গেছে। কিছুক্ষণ পর আবার চেষ্টা করুন, বা লিংক কপি করে পাঠান।") };
  if (error) return { message: failed() };
  const logged = await logSecurity(userId, "password_email");
  return { done: say(`The link has been sent to ${who.email}.${logged ? "" : notLogged()}`, `${who.email}-এ লিংক পাঠানো হয়েছে।${logged ? "" : notLogged()}`) };
}

// The same reset link, to send by hand (WhatsApp) when the email does not arrive. It leads to
// 2FA and then to choosing a password; the super admin never learns the password.
export async function passwordResetLink(userId: string): Promise<RowState> {
  const me = await requireRole(CAN.manageStaff);
  if (!(await mfaIsFreshNow())) return { message: stepUpMessage() };
  const who = await passwordTarget(userId, me.id);
  if ("message" in who) return who;
  const admin = createAdminClient();
  if (!admin) return { message: noKey() };
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: who.email });
  if (error || !data.properties?.hashed_token) return { message: failed() };
  const logged = await logSecurity(userId, "password_link");
  return {
    link: await confirmLink(data.properties.hashed_token, "recovery"),
    done: say(`The link has been made. Send it only to them: it can change the password.${logged ? "" : notLogged()}`, `লিংক তৈরি হয়েছে। শুধু ওঁকেই পাঠান, লিংকটা দিয়ে পাসওয়ার্ড বদলানো যায়।${logged ? "" : notLogged()}`),
  };
}
