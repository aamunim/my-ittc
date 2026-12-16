// Receipt designs. A design is a small set of choices (paper, title, colour, what to show);
// every save is a new version in the database and each receipt keeps the version it was issued
// with. Receipts with none (from before the designer, or when no design is saved) use DEFAULT.

export const PAPERS = { a5: "A5", a4: "A4 (ছাত্র কপি + অফিস কপি)", thermal80: "থার্মাল ৮০ মিমি" } as const;
export type Paper = keyof typeof PAPERS;
export const SIZES = { sm: "ছোট", md: "মাঝারি", lg: "বড়" } as const;
export type Size = keyof typeof SIZES;

export const SHOW = {
  logo: "লোগো",
  name_en: "ইংরেজি নাম",
  contact: "ঠিকানা, ফোন, ওয়েবসাইট",
  course: "কোর্স আর ব্যাচ",
  split: "খাত অনুযায়ী ভাগ (কিস্তি · খাত)",
  balance: "এখন মোট বাকি",
  receiver: "গ্রহণকারীর নাম",
  qr: "যাচাইয়ের QR",
  words: "টাকার অঙ্ক কথায়",
  footer: "রসিদের নিচের লেখা (সেটিং থেকে)",
  signature: "স্বাক্ষরের দাগ",
} as const;
export type ShowKey = keyof typeof SHOW;

export type ReceiptTemplate = {
  paper: Paper;
  title: string;
  refund_title: string;
  color: string;
  size: Size;
  show: Record<ShowKey, boolean>;
  signature_label: string;
};

export const DEFAULT_TEMPLATE: ReceiptTemplate = {
  paper: "a5",
  title: "টাকা জমার রসিদ",
  refund_title: "টাকা ফেরতের রসিদ",
  color: "#111111",
  size: "md",
  show: {
    logo: true,
    name_en: true,
    contact: true,
    course: true,
    split: true,
    balance: true,
    receiver: true,
    qr: true,
    words: false,
    footer: true,
    signature: false,
  },
  signature_label: "গ্রহণকারীর স্বাক্ষর",
};

export const LIMITS = { title: 60, signature_label: 40 } as const;
const COLOR = /^#[0-9a-f]{6}$/i;
const isPaper = (v: unknown): v is Paper => typeof v === "string" && Object.hasOwn(PAPERS, v);
const isSize = (v: unknown): v is Size => typeof v === "string" && Object.hasOwn(SIZES, v);

// A stored config, filled in with defaults for anything missing or wrong, so an old version
// always draws.
export function toTemplate(raw: unknown): ReceiptTemplate {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const text = (v: unknown, max: number, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback);
  const show = r.show && typeof r.show === "object" ? (r.show as Record<string, unknown>) : {};
  return {
    paper: isPaper(r.paper) ? r.paper : DEFAULT_TEMPLATE.paper,
    title: text(r.title, LIMITS.title, DEFAULT_TEMPLATE.title),
    refund_title: text(r.refund_title, LIMITS.title, DEFAULT_TEMPLATE.refund_title),
    color: typeof r.color === "string" && COLOR.test(r.color) ? r.color.toLowerCase() : DEFAULT_TEMPLATE.color,
    size: isSize(r.size) ? r.size : DEFAULT_TEMPLATE.size,
    show: Object.fromEntries(
      (Object.keys(SHOW) as ShowKey[]).map((k) => [k, typeof show[k] === "boolean" ? (show[k] as boolean) : DEFAULT_TEMPLATE.show[k]]),
    ) as Record<ShowKey, boolean>,
    signature_label: text(r.signature_label, LIMITS.signature_label, DEFAULT_TEMPLATE.signature_label),
  };
}

// The designer form, checked before saving.
export function checkTemplate(input: {
  name: string;
  paper: string;
  title: string;
  refund_title: string;
  color: string;
  size: string;
  show: string[];
  signature_label: string;
}): { ok: true; name: string; config: ReceiptTemplate } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) errors.name = "নকশার একটা নাম দিন।";
  else if (name.length > 80) errors.name = "নাম ৮০ অক্ষরের মধ্যে।";
  if (!isPaper(input.paper)) errors.paper = "কাগজ বেছে নিন।";
  if (!isSize(input.size)) errors.size = "লেখার আকার বেছে নিন।";
  if (!COLOR.test(input.color)) errors.color = "রং ঠিক নেই।";
  for (const k of ["title", "refund_title"] as const) {
    const v = input[k].trim();
    if (!v) errors[k] = "লিখুন।";
    else if (v.length > LIMITS.title) errors[k] = `সর্বোচ্চ ${LIMITS.title} অক্ষর।`;
  }
  if (input.signature_label.trim().length > LIMITS.signature_label) errors.signature_label = `সর্বোচ্চ ${LIMITS.signature_label} অক্ষর।`;
  if (Object.keys(errors).length) return { ok: false, errors };
  const config = toTemplate({
    paper: input.paper,
    title: input.title,
    refund_title: input.refund_title,
    color: input.color,
    size: input.size,
    show: Object.fromEntries((Object.keys(SHOW) as ShowKey[]).map((k) => [k, input.show.includes(k)])),
    signature_label: input.signature_label,
  });
  return { ok: true, name, config };
}

// The page size for printing.
export const PAGE_SIZE: Record<Paper, string> = { a5: "A5", a4: "A4", thermal80: "80mm 297mm" };
export const PAGE_MARGIN: Record<Paper, string> = { a5: "10mm", a4: "10mm", thermal80: "3mm" };
