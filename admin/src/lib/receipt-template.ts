import { say } from "@/lib/say";

// Receipt designs. A design is a small set of choices (paper, title, colour, what to show);
// every save is a new version in the database and each receipt keeps the version it was issued
// with. Receipts with none (from before the designer, or when no design is saved) use DEFAULT.

export const PAPERS = {
  get a5() {
    return say("A5 (one copy)", "A5 (এক কপি)");
  },
  get a4l() {
    return say("A4 landscape, two columns (office + student copy)", "A4 আড়াআড়ি, দুই কলাম (অফিস + স্টুডেন্ট কপি)");
  },
  get a4() {
    return say("A4 portrait (two copies, one above the other)", "A4 লম্বালম্বি (দুই কপি উপরে-নিচে)");
  },
  get thermal80() {
    return say("Thermal 80 mm", "থার্মাল ৮০ মিমি");
  },
} as const;
export type Paper = keyof typeof PAPERS;
export const SIZES = { get sm() {
    return say("Small", "ছোট");
  }, get md() {
    return say("Medium", "মাঝারি");
  }, get lg() {
    return say("Large", "বড়");
  } } as const;
export type Size = keyof typeof SIZES;

export const SHOW = {
  get logo() {
    return say("Logo", "লোগো");
  },
  get name_en() {
    return say("English name", "ইংরেজি নাম");
  },
  get contact() {
    return say("Address, phone, website", "ঠিকানা, ফোন, ওয়েবসাইট");
  },
  get course() {
    return say("Course and batch", "কোর্স আর ব্যাচ");
  },
  get split() {
    return say("Split by head (instalment · head)", "খাত অনুযায়ী ভাগ (কিস্তি · খাত)");
  },
  get balance() {
    return say("Total still due", "এখন মোট বাকি");
  },
  get receiver() {
    return say("Name of the receiver", "গ্রহণকারীর নাম");
  },
  get qr() {
    return say("QR for checking", "যাচাইয়ের QR");
  },
  get words() {
    return say("The amount in words", "টাকার অঙ্ক কথায়");
  },
  get footer() {
    return say("Text at the foot of the receipt (from Settings)", "রসিদের নিচের লেখা (সেটিং থেকে)");
  },
  get signature() {
    return say("Line for a signature", "স্বাক্ষরের দাগ");
  },
  get payer_signature() {
    return say("Line for the payer's signature", "জমাদাতার স্বাক্ষরের দাগ");
  },
} as const;
export type ShowKey = keyof typeof SHOW;

// The two copies of a receipt, and where a shown item appears when there are two.
export type CopyKind = "office" | "student";
/** As printed on the receipt itself, which is in Bangla. */
export const PRINTED_COPY_NAMES: Record<CopyKind, string> = { office: "অফিস কপি", student: "স্টুডেন্ট কপি" };
export const COPY_NAMES: Record<CopyKind, string> = { get office() {
    return say("Office copy", "অফিস কপি");
  }, get student() {
    return say("Student copy", "স্টুডেন্ট কপি");
  } };
export const WHERE = { get both() {
    return say("On both copies", "দুই কপিতে");
  }, get office() {
    return say("Only on the office copy", "শুধু অফিস কপিতে");
  }, get student() {
    return say("Only on the student copy", "শুধু স্টুডেন্ট কপিতে");
  } } as const;
export type Where = keyof typeof WHERE;
const isWhere = (v: unknown): v is Where => typeof v === "string" && Object.hasOwn(WHERE, v);

export const THERMAL_CUTS = { get page() {
    return say("The printer cuts by itself (auto-cut)", "প্রিন্টার নিজে কাটবে (অটো-কাট)");
  }, get line() {
    return say("Only a ✂ line, torn by hand", "শুধু ✂ দাগ, হাতে ছিঁড়বেন");
  } } as const;
export type ThermalCut = keyof typeof THERMAL_CUTS;

export type ReceiptTemplate = {
  paper: Paper;
  title: string;
  refund_title: string;
  color: string;
  size: Size;
  show: Record<ShowKey, boolean>;
  /** Where a shown item appears when the paper has two copies (missing: both). */
  where: Partial<Record<ShowKey, Where>>;
  signature_label: string;
  /** The two copies change places (A4: which is first; A4 landscape: which is on the left). */
  swap: boolean;
  /** Thermal: 1 (student copy) or 2 (office copy, then student copy). */
  copies: 1 | 2;
  thermal_cut: ThermalCut;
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
    payer_signature: false,
  },
  where: { payer_signature: "office" },
  signature_label: "গ্রহণকারীর স্বাক্ষর",
  swap: false,
  copies: 1,
  thermal_cut: "page",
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
  const where = r.where && typeof r.where === "object" && !Array.isArray(r.where) ? (r.where as Record<string, unknown>) : null;
  return {
    paper: isPaper(r.paper) ? r.paper : DEFAULT_TEMPLATE.paper,
    title: text(r.title, LIMITS.title, DEFAULT_TEMPLATE.title),
    refund_title: text(r.refund_title, LIMITS.title, DEFAULT_TEMPLATE.refund_title),
    color: typeof r.color === "string" && COLOR.test(r.color) ? r.color.toLowerCase() : DEFAULT_TEMPLATE.color,
    size: isSize(r.size) ? r.size : DEFAULT_TEMPLATE.size,
    show: Object.fromEntries(
      (Object.keys(SHOW) as ShowKey[]).map((k) => [k, typeof show[k] === "boolean" ? (show[k] as boolean) : DEFAULT_TEMPLATE.show[k]]),
    ) as Record<ShowKey, boolean>,
    // Old designs have no "where": the default only places the payer's signature (which they
    // never showed) on the office copy, so they draw as before.
    where: where
      ? (Object.fromEntries(
          (Object.keys(SHOW) as ShowKey[]).filter((k) => isWhere(where[k]) && where[k] !== "both").map((k) => [k, where[k]]),
        ) as Partial<Record<ShowKey, Where>>)
      : { ...DEFAULT_TEMPLATE.where },
    signature_label: text(r.signature_label, LIMITS.signature_label, DEFAULT_TEMPLATE.signature_label),
    swap: r.swap === true,
    copies: r.copies === 2 ? 2 : 1,
    thermal_cut: r.thermal_cut === "line" ? "line" : "page",
  };
}

/** The copies a paper prints, in order (first = top or left). */
export function copiesOf(t: ReceiptTemplate): CopyKind[] {
  const two: CopyKind[] =
    t.paper === "a4" ? ["student", "office"] : t.paper === "a4l" ? ["office", "student"] : t.paper === "thermal80" && t.copies === 2 ? ["office", "student"] : [];
  if (!two.length) return ["student"];
  return t.swap ? [...two].reverse() : two;
}

/** Whether an item shows on this copy. With one copy (null), everything ticked shows. */
export function showsOn(t: ReceiptTemplate, key: ShowKey, copy: CopyKind | null): boolean {
  if (!t.show[key]) return false;
  if (copy === null) return true;
  const w = t.where[key] ?? "both";
  return w === "both" || w === copy;
}

/** "২য়", "৪র্থ", "১১তম": the Bangla ordinal of a print. */
export function printOrdinal(n: number): string {
  const bn = String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
  const end: Record<number, string> = { 1: "ম", 2: "য়", 3: "য়", 4: "র্থ", 5: "ম", 6: "ষ্ঠ", 7: "ম", 8: "ম", 9: "ম", 10: "ম" };
  return `${bn}${end[n] ?? "তম"}`;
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
  where?: Record<string, string>;
  signature_label: string;
  swap?: boolean;
  copies?: string;
  thermal_cut?: string;
}): { ok: true; name: string; config: ReceiptTemplate } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) errors.name = say("Give the design a name.", "নকশার একটা নাম দিন।");
  else if (name.length > 80) errors.name = say("Keep the name within 80 characters.", "নাম ৮০ অক্ষরের মধ্যে।");
  if (!isPaper(input.paper)) errors.paper = say("Choose the paper.", "কাগজ বেছে নিন।");
  if (!isSize(input.size)) errors.size = say("Choose the size of the text.", "লেখার আকার বেছে নিন।");
  if (!COLOR.test(input.color)) errors.color = say("The colour is not right.", "রং ঠিক নেই।");
  for (const k of ["title", "refund_title"] as const) {
    const v = input[k].trim();
    if (!v) errors[k] = say("Please fill this in.", "লিখুন।");
    else if (v.length > LIMITS.title) errors[k] = say(`At most ${LIMITS.title} characters.`, `সর্বোচ্চ ${LIMITS.title} অক্ষর।`);
  }
  if (input.signature_label.trim().length > LIMITS.signature_label) errors.signature_label = say(`At most ${LIMITS.signature_label} characters.`, `সর্বোচ্চ ${LIMITS.signature_label} অক্ষর।`);
  if (Object.keys(errors).length) return { ok: false, errors };
  const config = toTemplate({
    paper: input.paper,
    title: input.title,
    refund_title: input.refund_title,
    color: input.color,
    size: input.size,
    show: Object.fromEntries((Object.keys(SHOW) as ShowKey[]).map((k) => [k, input.show.includes(k)])),
    where: input.where ?? {},
    signature_label: input.signature_label,
    swap: input.swap === true,
    copies: input.copies === "2" ? 2 : 1,
    thermal_cut: input.thermal_cut,
  });
  return { ok: true, name, config };
}

// The page size for printing.
export const PAGE_SIZE: Record<Paper, string> = { a5: "A5", a4: "A4", a4l: "A4 landscape", thermal80: "80mm 297mm" };
export const PAGE_MARGIN: Record<Paper, string> = { a5: "10mm", a4: "10mm", a4l: "8mm", thermal80: "3mm" };

// Ready-made designs to start from in one click; each can still be changed before saving.
const allShown = (over: Partial<Record<ShowKey, boolean>>): Record<ShowKey, boolean> => ({ ...DEFAULT_TEMPLATE.show, ...over });
export const RECEIPT_PRESETS = [
  { key: "classic", get name() {
    return say("Plain", "সাধারণ");
  }, get note() {
    return say("A5, black and white, all the needed details", "A5, সাদা-কালো, দরকারি সব তথ্য");
  }, config: DEFAULT_TEMPLATE },
  {
    key: "blue",
    get name() {
    return say("Modern blue", "নীল আধুনিক");
  },
    get note() {
    return say("A5, in the college's colour, with the amount in words", "A5, প্রতিষ্ঠানের রঙে, টাকার অঙ্ক কথায়");
  },
    config: { ...DEFAULT_TEMPLATE, color: "#0b6e99", size: "lg", show: allShown({ words: true, signature: true }) },
  },
  {
    key: "columns",
    get name() {
    return say("Two columns (A4 landscape)", "দুই কলাম (A4 আড়াআড়ি)");
  },
    get note() {
    return say("Office copy on the left, student copy on the right; the payer signs only the office copy", "বাঁয়ে অফিস কপি, ডানে স্টুডেন্ট কপি; জমাদাতার স্বাক্ষর শুধু অফিস কপিতে");
  },
    config: {
      ...DEFAULT_TEMPLATE,
      paper: "a4l",
      color: "#1f3a5f",
      size: "sm",
      show: allShown({ words: true, signature: true, payer_signature: true }),
    },
  },
  {
    key: "office",
    get name() {
    return say("A4 with office copy", "অফিস কপিসহ A4");
  },
    get note() {
    return say("Student copy and office copy on one page, one above the other", "এক পাতায় স্টুডেন্ট কপি আর অফিস কপি, উপরে-নিচে");
  },
    config: { ...DEFAULT_TEMPLATE, paper: "a4", color: "#1f3a5f", show: allShown({ words: true, signature: true, payer_signature: true }) },
  },
  {
    key: "short",
    get name() {
    return say("Short", "সংক্ষিপ্ত");
  },
    get note() {
    return say("A5, small text, without the split by head", "A5, ছোট লেখা, খাতের ভাগ ছাড়া");
  },
    config: { ...DEFAULT_TEMPLATE, size: "sm", show: allShown({ split: false, contact: false, name_en: false }) },
  },
  {
    key: "thermal",
    get name() {
    return say("Thermal printer", "থার্মাল প্রিন্টার");
  },
    get note() {
    return say("80 mm roll, black and white; office copy and student copy one after the other", "৮০ মিমি রোল, সাদা-কালো; অফিস কপি আর স্টুডেন্ট কপি পরপর");
  },
    config: {
      ...DEFAULT_TEMPLATE,
      paper: "thermal80",
      size: "sm",
      color: "#000000",
      copies: 2,
      show: allShown({ logo: false, name_en: false, split: true, payer_signature: true }),
    },
  },
] as const satisfies readonly { key: string; name: string; note: string; config: ReceiptTemplate }[];
export type ReceiptPresetKey = (typeof RECEIPT_PRESETS)[number]["key"];
export const receiptPreset = (key: unknown) => RECEIPT_PRESETS.find((p) => p.key === key) ?? null;

// A preset's look (paper, size, colour, what shows) on top of a design, keeping its words.
export function applyReceiptLook(t: ReceiptTemplate, look: ReceiptTemplate): ReceiptTemplate {
  return {
    ...t,
    paper: look.paper,
    size: look.size,
    color: look.color,
    show: { ...look.show },
    where: { ...look.where },
    swap: look.swap,
    copies: look.copies,
    thermal_cut: look.thermal_cut,
  };
}

export function hasReceiptLook(t: ReceiptTemplate, look: ReceiptTemplate): boolean {
  return (
    t.paper === look.paper &&
    t.size === look.size &&
    t.color.toLowerCase() === look.color &&
    JSON.stringify(t.show) === JSON.stringify(look.show) &&
    JSON.stringify(t.where) === JSON.stringify(look.where) &&
    t.swap === look.swap &&
    t.copies === look.copies &&
    t.thermal_cut === look.thermal_cut
  );
}
