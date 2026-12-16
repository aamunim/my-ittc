// The student ID card design: one for the institute (id_card_design). A design is a few
// choices; anything missing or wrong in what is stored falls back to the default, so a card
// always draws.

export const ORIENTATIONS = { portrait: "খাড়া (৫৪ × ৮৬ মিমি)", landscape: "আড়াআড়ি (৮৬ × ৫৪ মিমি)" } as const;
export type Orientation = keyof typeof ORIENTATIONS;

export const CARD_SHOW = {
  logo: "লোগো",
  name_en: "প্রতিষ্ঠানের ইংরেজি নাম",
  photo: "ছবি",
  course: "কোর্স",
  batch: "ব্যাচ",
  blood: "রক্তের গ্রুপ (থাকলে)",
  phone: "ছাত্রের ফোন",
  barcode: "বারকোড (Student ID)",
  qr: "নিরাপদ QR (কার্ড আসল কি না যাচাই)",
  back: "পেছনের দিক প্রিন্ট হবে",
  rules: "পেছনে নিয়মাবলি",
  guardian: "পেছনে অভিভাবকের ফোন",
  address: "পেছনে প্রতিষ্ঠানের ঠিকানা ও ফোন",
  signature: "পেছনে সই",
} as const;
export type CardShowKey = keyof typeof CARD_SHOW;

export type IdCardDesign = {
  orientation: Orientation;
  color: string;
  title: string;
  valid_until: string;
  rules: string;
  signature_label: string;
  show: Record<CardShowKey, boolean>;
};

export const DEFAULT_DESIGN: IdCardDesign = {
  orientation: "portrait",
  color: "#0f4c81",
  title: "স্টুডেন্ট আইডি কার্ড",
  valid_until: "",
  rules: "কার্ডটি সবসময় সাথে রাখুন।\nকার্ড হারালে অফিসে জানান।\nএই কার্ড অন্য কেউ ব্যবহার করতে পারবে না।",
  signature_label: "অধ্যক্ষ",
  show: {
    logo: true,
    name_en: true,
    photo: true,
    course: true,
    batch: true,
    blood: true,
    phone: false,
    barcode: true,
    qr: true,
    back: true,
    rules: true,
    guardian: true,
    address: true,
    signature: true,
  },
};

export const CARD_LIMITS = { title: 40, valid_until: 30, rules: 400, signature_label: 30 } as const;
/** The signature image: kept small, it is printed about 25 mm wide. */
export const SIGNATURE_MAX_CHARS = 120000;
const COLOR = /^#[0-9a-f]{6}$/i;
const isOrientation = (v: unknown): v is Orientation => typeof v === "string" && Object.hasOwn(ORIENTATIONS, v);

export function toDesign(raw: unknown): IdCardDesign {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const text = (v: unknown, max: number, fallback: string) => (typeof v === "string" ? v.trim().slice(0, max) : fallback);
  const show = r.show && typeof r.show === "object" ? (r.show as Record<string, unknown>) : {};
  return {
    orientation: isOrientation(r.orientation) ? r.orientation : DEFAULT_DESIGN.orientation,
    color: typeof r.color === "string" && COLOR.test(r.color) ? r.color.toLowerCase() : DEFAULT_DESIGN.color,
    title: text(r.title, CARD_LIMITS.title, DEFAULT_DESIGN.title) || DEFAULT_DESIGN.title,
    valid_until: text(r.valid_until, CARD_LIMITS.valid_until, DEFAULT_DESIGN.valid_until),
    rules: text(r.rules, CARD_LIMITS.rules, DEFAULT_DESIGN.rules),
    signature_label: text(r.signature_label, CARD_LIMITS.signature_label, DEFAULT_DESIGN.signature_label),
    show: Object.fromEntries(
      (Object.keys(CARD_SHOW) as CardShowKey[]).map((k) => [
        k,
        typeof show[k] === "boolean" ? (show[k] as boolean) : DEFAULT_DESIGN.show[k],
      ]),
    ) as Record<CardShowKey, boolean>,
  };
}

export type DesignInput = {
  orientation: string;
  color: string;
  title: string;
  valid_until: string;
  rules: string;
  signature_label: string;
  show: string[];
};

export function checkDesign(input: DesignInput): { ok: true; design: IdCardDesign } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isOrientation(input.orientation)) errors.orientation = "দিক বেছে নিন।";
  if (!COLOR.test(input.color)) errors.color = "রং ঠিক নেই।";
  const title = input.title.trim();
  if (!title) errors.title = "শিরোনাম দিন।";
  else if (title.length > CARD_LIMITS.title) errors.title = `${CARD_LIMITS.title} অক্ষরের মধ্যে লিখুন।`;
  if (input.valid_until.trim().length > CARD_LIMITS.valid_until) errors.valid_until = `${CARD_LIMITS.valid_until} অক্ষরের মধ্যে লিখুন।`;
  const rules = input.rules.replace(/\r\n/g, "\n").trim();
  if (rules.length > CARD_LIMITS.rules) errors.rules = `${CARD_LIMITS.rules} অক্ষরের মধ্যে লিখুন।`;
  if (input.signature_label.trim().length > CARD_LIMITS.signature_label)
    errors.signature_label = `${CARD_LIMITS.signature_label} অক্ষরের মধ্যে লিখুন।`;
  if (Object.keys(errors).length) return { ok: false, errors };
  const shown = new Set(input.show);
  return {
    ok: true,
    design: {
      orientation: input.orientation as Orientation,
      color: input.color.toLowerCase(),
      title,
      valid_until: input.valid_until.trim(),
      rules,
      signature_label: input.signature_label.trim(),
      show: Object.fromEntries((Object.keys(CARD_SHOW) as CardShowKey[]).map((k) => [k, shown.has(k)])) as Record<CardShowKey, boolean>,
    },
  };
}

export function isSignatureDataUrl(value: string): boolean {
  return value.length <= SIGNATURE_MAX_CHARS && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

/** Card size in mm. */
export function cardSize(o: Orientation): { w: number; h: number } {
  return o === "portrait" ? { w: 54, h: 85.6 } : { w: 85.6, h: 54 };
}

/**
 * How many cards fit on an A4 page inside 10 mm margins (190 x 277 mm) with 3 mm between
 * them: portrait 3 x 3 (168 x 263 mm), landscape 2 x 4 (174 x 225 mm; five rows would not fit).
 */
export function sheetGrid(o: Orientation): { cols: number; rows: number } {
  return o === "portrait" ? { cols: 3, rows: 3 } : { cols: 2, rows: 4 };
}

/**
 * Cards in pages, and for the backs the same pages with each row reversed, so that printing
 * on both sides (flipped on the long edge) puts every back behind its front. A short last row
 * is padded with nulls so its backs line up too.
 */
export function paginate<T>(items: T[], o: Orientation): { fronts: (T | null)[][]; backs: (T | null)[][] } {
  const { cols, rows } = sheetGrid(o);
  const per = cols * rows;
  const fronts: (T | null)[][] = [];
  const backs: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += per) {
    const page: (T | null)[] = items.slice(i, i + per);
    while (page.length % cols) page.push(null);
    fronts.push(page);
    const back: (T | null)[] = [];
    for (let r = 0; r < page.length; r += cols) back.push(...page.slice(r, r + cols).reverse());
    backs.push(back);
  }
  return { fronts, backs };
}

// Ready-made looks: orientation, colour and what shows. Picking one keeps the title, rules and
// signature already written.
type CardLook = Pick<IdCardDesign, "orientation" | "color" | "show">;
const shows = (over: Partial<Record<CardShowKey, boolean>>): Record<CardShowKey, boolean> => ({ ...DEFAULT_DESIGN.show, ...over });
export const CARD_PRESETS = [
  {
    key: "classic",
    name: "ক্লাসিক নীল",
    note: "খাড়া, ছবি, বারকোড আর QR",
    look: { orientation: "portrait", color: "#0f4c81", show: DEFAULT_DESIGN.show },
  },
  {
    key: "green",
    name: "সবুজ আড়াআড়ি",
    note: "আড়াআড়ি, ছাত্রের ফোনসহ",
    look: { orientation: "landscape", color: "#0f7a4a", show: shows({ phone: true }) },
  },
  {
    key: "maroon",
    name: "মেরুন",
    note: "খাড়া, বারকোড ছাড়া",
    look: { orientation: "portrait", color: "#8a1c2b", show: shows({ barcode: false }) },
  },
  {
    key: "simple",
    name: "সাধারণ এক পাতা",
    note: "আড়াআড়ি, শুধু সামনের দিক",
    look: { orientation: "landscape", color: "#333333", show: shows({ name_en: false, blood: false, back: false }) },
  },
] as const satisfies readonly { key: string; name: string; note: string; look: CardLook }[];

export function applyCardLook(d: IdCardDesign, look: CardLook): IdCardDesign {
  return { ...d, orientation: look.orientation, color: look.color, show: { ...look.show } };
}

export function hasCardLook(d: IdCardDesign, look: CardLook): boolean {
  return d.orientation === look.orientation && d.color.toLowerCase() === look.color && JSON.stringify(d.show) === JSON.stringify(look.show);
}
