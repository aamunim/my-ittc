import { say } from "@/lib/say";

// The student app's password sign-in, on the panel: the office's first passwords, the Auth
// account's address, and how a student's sign-in reads. Pure functions (tested in __tests__).
//
// The password itself is never stored by the panel or the database: Supabase Auth keeps it,
// hashed. The panel shows a new password once, for a slip or to read out, and then forgets it.

// No 0/O, 1/I: read off a slip. 32 letters, so each random byte maps evenly (byte % 32).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// The office's first password: 8 random characters (40 bits), as XXXX-XXXX. The student has to
// choose their own on first sign-in.
export function makePassword(random: (n: number) => Uint8Array): string {
  const bytes = random(8);
  const chars = Array.from(bytes, (b) => ALPHABET[b % 32]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

// The Auth account's address: random, so nobody can guess it and ask Supabase Auth directly,
// past the app's limits. Nobody reads or mails it; .invalid never resolves.
export function studentAuthEmail(random: (n: number) => Uint8Array): string {
  const hex = Array.from(random(12), (b) => b.toString(16).padStart(2, "0")).join("");
  return `s-${hex}@students.invalid`;
}

// A password the office types itself: the same rule as the app's for a student's own (8 to 72
// bytes, not the roll number, not one character over and over). Null when fine.
export function typedPasswordProblem(password: string, studentCode: string): string | null {
  if (password.length < 8) return say("Use a password of at least 8 characters.", "কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।");
  if (new TextEncoder().encode(password).length > 72) return say("The password is too long.", "পাসওয়ার্ড অনেক লম্বা হয়ে গেছে।");
  if (password.trim().toUpperCase() === studentCode.toUpperCase()) return say("The roll number cannot be the password.", "রোল নম্বর পাসওয়ার্ড হতে পারবে না।");
  if (/^(.)\1*$/.test(password)) return say("One letter repeated is not a password.", "একই অক্ষর বারবার দিয়ে পাসওয়ার্ড হয় না।");
  return null;
}

export type AppLogin = {
  enabled: boolean;
  must_change: boolean;
  locked_until: string | null;
  password_set_at: string;
  password_set_by: string | null;
  changed_at: string | null;
  last_login_at: string | null;
};

export type LoginState = "none" | "office" | "own" | "stopped" | "locked";

// What a student's sign-in is now; a lock wins over the rest.
export function loginState(l: Pick<AppLogin, "enabled" | "must_change" | "locked_until"> | null, now = Date.now()): LoginState {
  if (!l) return "none";
  if (!l.enabled) return "stopped";
  if (l.locked_until && Date.parse(l.locked_until) > now) return "locked";
  return l.must_change ? "office" : "own";
}

export const LOGIN_STATE: Record<LoginState, { label: string; tone: "ok" | "warn" | "bad" | "muted" }> = {
  none: { get label() {
    return say("No password given yet", "পাসওয়ার্ড দেওয়া হয়নি");
  }, tone: "muted" },
  office: { get label() {
    return say("Office password · not changed yet", "অফিসের পাসওয়ার্ড · এখনো বদলায়নি");
  }, tone: "warn" },
  own: { get label() {
    return say("On · own password", "চালু · নিজের পাসওয়ার্ড");
  }, tone: "ok" },
  stopped: { get label() {
    return say("Turned off", "বন্ধ করা");
  }, tone: "bad" },
  locked: { get label() {
    return say("Locked (wrong password)", "তালাবদ্ধ (ভুল পাসওয়ার্ড)");
  }, tone: "bad" },
};

// The database's and Auth's errors, for the screen.
export function appLoginError(message: string | undefined): string {
  switch (message) {
    case "student_archived":
      return say("Archived students cannot sign in to the app.", "আর্কাইভ করা ছাত্রের অ্যাপ লগইন হয় না।");
    case "student_not_found":
      return say("The student was not found.", "ছাত্রকে পাওয়া যায়নি।");
    case "login_exists":
    case "not_a_student_account":
      return say("Something is wrong with this student's sign-in. Try again, and tell the developer if it goes on.", "এই ছাত্রের লগইনে গোলমাল আছে। আবার চেষ্টা করুন, না হলে ডেভেলপারকে জানান।");
    default:
      return say("The password could not be set. Please try again.", "পাসওয়ার্ড সেট করা যায়নি। আবার চেষ্টা করুন।");
  }
}
