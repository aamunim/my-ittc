"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { makePassword } from "@/lib/app-login";
import { newRandom } from "@/lib/app-login-server";
import { type DeviceAddress, deviceAddress, deviceKey, parsePrincipal, principalAuthEmail } from "@/lib/attendance";
import { requireRole } from "@/lib/auth";
import { supabaseEnv } from "@/lib/env";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { isStepUpError, stepUpMessage } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const failed = (error?: string) =>
  isStepUpError(error) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।");

// The password comes back once, to hand over; it is kept nowhere.
export type PrincipalState = { message?: string; email?: string; password?: string } | undefined;

// The principal's sign-in for the app: always a new account, so that whoever had the one before
// (or its password) is out at once.
export async function savePrincipal(_prev: PrincipalState, formData: FormData): Promise<PrincipalState> {
  await requireRole(CAN.manageSettings);
  const parsed = parsePrincipal(formData);
  if ("message" in parsed) return parsed;
  const admin = createAdminClient();
  if (!admin) return { message: say("The server key (SUPABASE_SERVICE_ROLE_KEY) is not set, so passwords cannot be given.", "সার্ভারের key (SUPABASE_SERVICE_ROLE_KEY) বসানো নেই, তাই পাসওয়ার্ড দেওয়া যাচ্ছে না।") };
  const password = makePassword(newRandom);
  const { data, error } = await admin.auth.admin.createUser({
    email: principalAuthEmail(newRandom),
    password,
    email_confirm: true,
    app_metadata: { kind: "principal_app" },
  });
  if (error || !data.user) {
    console.error("principal: create account", error?.status, error?.code ?? "");
    return { message: failed() };
  }
  const supabase = await createClient();
  const saved = await supabase.rpc("staff_attendance_viewer_saved", { p_user_id: data.user.id, p_name: parsed.name, p_email: parsed.email });
  if (saved.error) {
    await admin.auth.admin.deleteUser(data.user.id).catch(() => null);
    return { message: failed(saved.error.message) };
  }
  // It sees nothing any more; a leftover account harms nobody.
  if (saved.data) await admin.auth.admin.deleteUser(saved.data).catch(() => null);
  revalidatePath("/settings");
  return { email: parsed.email, password };
}

export type DeviceState = { message?: string; address?: DeviceAddress } | undefined;

// A new address for the device, shown once: the database keeps only the secret's hash.
export async function makeDeviceAddress(): Promise<DeviceState> {
  await requireRole(CAN.manageSettings);
  const key = deviceKey(newRandom);
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_attendance_device_key", { p_key_hash: createHash("sha256").update(key).digest("hex") });
  if (error) return { message: failed(error.message) };
  revalidatePath("/settings");
  return { address: deviceAddress(supabaseEnv().url, key) };
}
