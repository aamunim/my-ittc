// Staff attendance, on the panel: only the principal's sign-in and the device's address. The
// attendance itself is seen in the MY ITTC app, by the principal alone.
import { normalizeEmail } from "@/lib/staff";
import { say } from "@/lib/say";

export type AttendanceStatus = {
  viewer: { user_id: string; name: string; email: string; must_change: boolean; last_login_at: string | null } | null;
  device_set: boolean;
  device: { state: "none" | "ok" | "cut_off" | "quiet"; seen: string | null };
};

const hex = (random: (n: number) => Uint8Array, n: number) => Array.from(random(n), (b) => b.toString(16).padStart(2, "0")).join("");

// The Auth account's address: random, as for students, so the app's limits cannot be passed by.
export const principalAuthEmail = (random: (n: number) => Uint8Array) => `p-${hex(random, 12)}@principal.invalid`;

// The secret at the end of the address the device sends to.
export const deviceKey = (random: (n: number) => Uint8Array) => hex(random, 16);

export type DeviceAddress = { host: string; port: string; protocol: "HTTPS"; path: string };

// What to type on the device, box by box.
export function deviceAddress(supabaseUrl: string, key: string): DeviceAddress {
  return { host: new URL(supabaseUrl).hostname, port: "443", protocol: "HTTPS", path: `/functions/v1/attendance-in/${key}` };
}

export function parsePrincipal(form: FormData): { name: string; email: string } | { message: string } {
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = normalizeEmail(String(form.get("email") ?? ""));
  if (!name || name.length > 100) return { message: say("Enter the principal's name.", "প্রিন্সিপালের নাম লিখুন।") };
  if (!email) return { message: say("Enter a correct email.", "সঠিক ইমেইল লিখুন।") };
  return { name, email };
}

export const DEVICE_STATE: Record<AttendanceStatus["device"]["state"], { tone: "ok" | "warn" | "bad" | "neutral"; label: string }> = {
  none: { tone: "warn", get label() {
    return say("Nothing has come from the device yet", "ডিভাইস থেকে এখনো কিছু আসেনি");
  } },
  ok: { tone: "ok", get label() {
    return say("The device is connected", "ডিভাইস সংযুক্ত আছে");
  } },
  quiet: { tone: "neutral", get label() {
    return say("The device sends only when someone comes", "কেউ এলে তবেই ডিভাইস পাঠায়");
  } },
  cut_off: { tone: "bad", get label() {
    return say("The device is cut off", "ডিভাইস বিচ্ছিন্ন");
  } },
};
