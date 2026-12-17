import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appLoginError, studentAuthEmail } from "@/lib/app-login";
import type { Database } from "@/lib/database.types";

type Client = SupabaseClient<Database>;
export const newRandom = (n: number) => new Uint8Array(randomBytes(n));

export type SetResult = { ok: true } | { skipped: true } | { message: string };

// Give a student the office's password for the app. The staff member's own client checks the
// role and logs it (staff_app_login_target, staff_app_login_saved); the service-key client only
// makes or updates the Supabase Auth account, which nothing else can.
//
// An existing account is linked again first, which asks the student for a new password and ends
// their sessions, and only then gets the new password: if that fails half way, the student still
// has to choose their own. createOnly (a batch) leaves students who already have one alone.
export async function setStudentPassword(
  supabase: Client,
  admin: Client,
  studentId: string,
  password: string,
  createOnly = false,
): Promise<SetResult> {
  const { data: target, error } = await supabase.rpc("staff_app_login_target", { p_student_id: studentId });
  if (error || !target) return { message: appLoginError(error?.message) };
  const existing = (target as { user_id: string | null }).user_id;

  if (existing) {
    if (createOnly) return { skipped: true };
    const { error: linkError } = await supabase.rpc("staff_app_login_saved", { p_student_id: studentId, p_user_id: existing });
    if (linkError) return { message: appLoginError(linkError.message) };
    const { error: e } = await admin.auth.admin.updateUserById(existing, { password });
    if (e) {
      console.error("app login: update password", e.status, e.code ?? "");
      return { message: appLoginError(undefined) };
    }
    return { ok: true };
  }

  const { data, error: e } = await admin.auth.admin.createUser({
    email: studentAuthEmail(newRandom),
    password,
    email_confirm: true,
    app_metadata: { kind: "student_app" },
  });
  if (e || !data.user) {
    console.error("app login: create account", e?.status, e?.code ?? "");
    return { message: appLoginError(undefined) };
  }
  const { error: linkError } = await supabase.rpc("staff_app_login_saved", { p_student_id: studentId, p_user_id: data.user.id });
  if (linkError) {
    // A new account nobody can use (or someone else linked one meanwhile): remove it again.
    await admin.auth.admin.deleteUser(data.user.id).catch(() => null);
    if (createOnly && linkError.message === "login_exists") return { skipped: true };
    return { message: appLoginError(linkError.message) };
  }
  return { ok: true };
}
