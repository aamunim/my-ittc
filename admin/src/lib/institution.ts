import { say } from "@/lib/say";

// The institute's profile as shown on receipts and the public receipt check.

export type Institution = {
  name_bn: string;
  name_en: string | null;
  address: string | null;
  phone: string | null;
  web: string | null;
  receipt_footer: string | null;
  logo: string | null;
};

export const DEFAULT_INSTITUTION: Institution = {
  name_bn: "ITTC",
  name_en: null,
  address: null,
  phone: null,
  web: null,
  receipt_footer: null,
  logo: null,
};

export const LOGO_MAX_BYTES = 200 * 1024;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/svg+xml"] as const;

// The same rule as the database's check: an image data: URL, nothing else.
export function isLogoDataUrl(value: string): boolean {
  return value.length <= 280000 && /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function toInstitution(raw: unknown): Institution {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const logo = str(r.logo);
  return {
    name_bn: str(r.name_bn) ?? DEFAULT_INSTITUTION.name_bn,
    name_en: str(r.name_en),
    address: str(r.address),
    phone: str(r.phone),
    web: str(r.web),
    receipt_footer: str(r.receipt_footer),
    logo: logo && isLogoDataUrl(logo) ? logo : null,
  };
}

// The address line under the name: address · phone · web, whichever are set.
export function contactLine(i: Institution): string {
  return [i.address, i.phone ? say(`Phone ${i.phone}`, `ফোন ${i.phone}`) : null, i.web].filter(Boolean).join(" · ");
}

export const INSTITUTION_LIMITS = {
  name_bn: 120,
  name_en: 120,
  address: 300,
  phone: 80,
  web: 120,
  receipt_footer: 200,
} as const;

type TextField = keyof typeof INSTITUTION_LIMITS;
export type InstitutionInput = Record<TextField, string> & { logo: string };

// Checks the settings form. Returns the cleaned values or per-field errors. An empty logo
// means "no logo".
export function checkInstitution(input: InstitutionInput): { ok: true; value: Institution } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const clean = {} as Record<TextField, string | null>;
  for (const k of Object.keys(INSTITUTION_LIMITS) as TextField[]) {
    const v = input[k].trim().replace(/[ \t]+/g, " ");
    if (v.length > INSTITUTION_LIMITS[k]) errors[k] = say(`At most ${INSTITUTION_LIMITS[k]} characters.`, `সর্বোচ্চ ${INSTITUTION_LIMITS[k]} অক্ষর।`);
    clean[k] = v || null;
  }
  if (!clean.name_bn) errors.name_bn = say("Write the college's name.", "প্রতিষ্ঠানের নাম লিখুন।");
  const logo = input.logo.trim();
  if (logo && !isLogoDataUrl(logo)) errors.logo = say("The logo must be a PNG, JPG or SVG within 200 KB.", "লোগো PNG, JPG বা SVG হতে হবে, ২০০ KB-এর মধ্যে।");
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name_bn: clean.name_bn!,
      name_en: clean.name_en,
      address: clean.address,
      phone: clean.phone,
      web: clean.web,
      receipt_footer: clean.receipt_footer,
      logo: logo || null,
    },
  };
}
