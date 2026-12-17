// The settings page: which sections are set up, and the first-time setup checklist.
import type { Institution } from "@/lib/institution";

export const SETTING_SECTIONS = {
  institution: "প্রতিষ্ঠান",
  receipt: "রসিদ",
  gateway: "অনলাইন পেমেন্ট",
  sms: "SMS",
  email: "ইমেইল (SMTP)",
  security: "নিরাপত্তা",
  app: "ছাত্রদের অ্যাপ",
} as const;
export type SettingSection = keyof typeof SETTING_SECTIONS;
export const isSettingSection = (v: unknown): v is SettingSection => typeof v === "string" && Object.hasOwn(SETTING_SECTIONS, v);

export type SetupInput = {
  institution: Pick<Institution, "logo" | "address" | "phone">;
  gateway: { enabled: boolean; gateway?: "sslcommerz" | "moneybag"; store_id_hint: string | null; has_password: boolean; moneybag_key_hint?: string | null };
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
};

export type SetupItem = { key: string; label: string; done: boolean; href: string };

export function sectionReady(input: SetupInput): Record<SettingSection, boolean> {
  const g = input.gateway;
  const mfa = input.staff2fa;
  return {
    institution: Boolean(input.institution.logo && input.institution.address && input.institution.phone),
    receipt: input.hasDefaultTemplate,
    gateway: g.enabled && (g.gateway === "moneybag" ? Boolean(g.moneybag_key_hint) : Boolean(g.store_id_hint) && g.has_password),
    sms: input.sms.enabled,
    email: Boolean(input.smtpConfirmedAt),
    security: input.hasKey && mfa !== null && mfa.withMfa >= mfa.active,
    // On with nobody given a password yet: nobody can sign in that way.
    app: !input.app || !input.app.passwordOn || input.app.withPassword > 0,
  };
}

export function setupChecklist(input: SetupInput): SetupItem[] {
  const ready = sectionReady(input);
  const mfa = input.staff2fa;
  return [
    { key: "logo", label: "প্রতিষ্ঠানের লোগো", done: Boolean(input.institution.logo), href: "/settings?section=institution" },
    {
      key: "contact",
      label: "ঠিকানা ও ফোন নম্বর",
      done: Boolean(input.institution.address && input.institution.phone),
      href: "/settings?section=institution",
    },
    { key: "receipt", label: "রসিদের মূল নকশা", done: input.hasDefaultTemplate, href: "/receipt-designer" },
    { key: "course", label: "অন্তত একটা কোর্স", done: input.courses > 0, href: "/courses" },
    { key: "plan", label: "চালু ফি প্ল্যান", done: input.activePlans > 0, href: "/fees" },
    { key: "idcard", label: "আইডি কার্ডের নকশা", done: input.idCardDesigned, href: "/id-cards" },
    { key: "gateway", label: "অনলাইন পেমেন্ট গেটওয়ে", done: ready.gateway, href: "/settings?section=gateway" },
    { key: "sms", label: "বকেয়ার SMS", done: ready.sms, href: "/settings?section=sms" },
    { key: "email", label: "নিজস্ব ইমেইল (SMTP)", done: ready.email, href: "/settings?section=email" },
    { key: "key", label: "সার্ভারের গোপন key", done: input.hasKey, href: "/settings?section=security" },
    { key: "mfa", label: "সব স্টাফের 2FA চালু", done: mfa !== null && mfa.withMfa >= mfa.active, href: "/staff" },
  ];
}
