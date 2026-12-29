// The settings page: which sections are set up, and the first-time setup checklist.
import type { Gateway } from "@/lib/pay";
import type { Institution } from "@/lib/institution";
import { say } from "@/lib/say";

export const SETTING_SECTIONS = {
  get institution() {
    return say("The college", "প্রতিষ্ঠান");
  },
  get receipt() {
    return say("Receipts", "রসিদ");
  },
  get gateway() {
    return say("Online payment", "অনলাইন পেমেন্ট");
  },
  sms: "SMS",
  get email() {
    return say("Email (SMTP)", "ইমেইল (SMTP)");
  },
  get security() {
    return say("Security", "নিরাপত্তা");
  },
  get app() {
    return say("The students' app", "ছাত্রদের অ্যাপ");
  },
  get attendance() {
    return say("Staff attendance", "স্টাফ হাজিরা");
  },
} as const;
export type SettingSection = keyof typeof SETTING_SECTIONS;
export const isSettingSection = (v: unknown): v is SettingSection => typeof v === "string" && Object.hasOwn(SETTING_SECTIONS, v);

export type SetupInput = {
  institution: Pick<Institution, "logo" | "address" | "phone">;
  gateway: { enabled: boolean; gateway?: Gateway } & GatewaySaved;
  sms: { enabled: boolean };
  // When a super admin said the institute's own email server is set in Supabase; null: not yet.
  smtpConfirmedAt: string | null;
  hasDefaultTemplate: boolean;
  courses: number;
  activePlans: number;
  idCardDesigned: boolean;
  hasKey: boolean;
  // Active staff and how many of them have 2FA; null when it cannot be told (no server key).
  staff2fa: { active: number; withMfa: number } | null;
  // The student app's password sign-in: whether it is on, and how many students have a password.
  // Optional: the app needs no setting up (the SMS code works by itself).
  app?: { passwordOn: boolean; withPassword: number };
  // Staff attendance: the principal has a sign-in and the device an address.
  attendance: boolean;
};

export type SetupItem = { key: string; label: string; done: boolean; href: string };

/** What the database says is saved for each gateway: hints and yes or no, never the secrets. */
export type GatewaySaved = {
  store_id_hint: string | null;
  has_password: boolean;
  moneybag_key_hint?: string | null;
  eps_merchant_hint?: string | null;
  eps_store_hint?: string | null;
  eps_username_hint?: string | null;
  has_eps_password?: boolean;
  has_eps_hash_key?: boolean;
};

/** Whether a gateway has all it needs. Same as _gateway_ready(). */
export function gatewaySaved(g: GatewaySaved, gateway: Gateway): boolean {
  if (gateway === "moneybag") return Boolean(g.moneybag_key_hint);
  if (gateway === "eps") return Boolean(g.eps_merchant_hint && g.eps_store_hint && g.eps_username_hint && g.has_eps_password && g.has_eps_hash_key);
  return Boolean(g.store_id_hint) && g.has_password;
}

export function sectionReady(input: SetupInput): Record<SettingSection, boolean> {
  const g = input.gateway;
  const mfa = input.staff2fa;
  return {
    institution: Boolean(input.institution.logo && input.institution.address && input.institution.phone),
    receipt: input.hasDefaultTemplate,
    gateway: g.enabled && gatewaySaved(g, g.gateway ?? "sslcommerz"),
    sms: input.sms.enabled,
    email: Boolean(input.smtpConfirmedAt),
    security: input.hasKey && mfa !== null && mfa.withMfa >= mfa.active,
    // On with nobody given a password yet: nobody can sign in that way.
    app: !input.app || !input.app.passwordOn || input.app.withPassword > 0,
    attendance: input.attendance,
  };
}

export function setupChecklist(input: SetupInput): SetupItem[] {
  const ready = sectionReady(input);
  const mfa = input.staff2fa;
  return [
    { key: "logo", label: say("The college's logo", "প্রতিষ্ঠানের লোগো"), done: Boolean(input.institution.logo), href: "/settings?section=institution" },
    {
      key: "contact",
      label: say("Address and phone number", "ঠিকানা ও ফোন নম্বর"),
      done: Boolean(input.institution.address && input.institution.phone),
      href: "/settings?section=institution",
    },
    { key: "receipt", label: say("The main receipt design", "রসিদের মূল নকশা"), done: input.hasDefaultTemplate, href: "/receipt-designer" },
    { key: "course", label: say("At least one course", "অন্তত একটা কোর্স"), done: input.courses > 0, href: "/courses" },
    { key: "plan", label: say("An active fee plan", "চালু ফি প্ল্যান"), done: input.activePlans > 0, href: "/fees" },
    { key: "idcard", label: say("ID card design", "আইডি কার্ডের নকশা"), done: input.idCardDesigned, href: "/id-cards" },
    { key: "gateway", label: say("Online payment gateway", "অনলাইন পেমেন্ট গেটওয়ে"), done: ready.gateway, href: "/settings?section=gateway" },
    { key: "sms", label: say("Due reminders (SMS)", "বকেয়ার SMS"), done: ready.sms, href: "/settings?section=sms" },
    { key: "email", label: say("Our own email (SMTP)", "নিজস্ব ইমেইল (SMTP)"), done: ready.email, href: "/settings?section=email" },
    { key: "key", label: say("The server's secret key", "সার্ভারের গোপন key"), done: input.hasKey, href: "/settings?section=security" },
    { key: "mfa", label: say("2FA for all staff", "সব স্টাফের 2FA চালু"), done: mfa !== null && mfa.withMfa >= mfa.active, href: "/staff" },
  ];
}
