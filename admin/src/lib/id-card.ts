import { say } from "@/lib/say";

// The student ID card design: one for the institute (id_card_design). A design is a few
// choices; anything missing or wrong in what is stored falls back to the default, so a card
// always draws.

export const ORIENTATIONS = { get portrait() {
    return say("Portrait (54 × 86 mm)", "খাড়া (৫৪ × ৮৬ মিমি)");
  }, get landscape() {
    return say("Landscape (86 × 54 mm)", "আড়াআড়ি (৮৬ × ৫৪ মিমি)");
  } } as const;
export type Orientation = keyof typeof ORIENTATIONS;

export const CARD_SHOW = {
  get logo() {
    return say("Logo", "লোগো");
  },
  get name_en() {
    return say("The college's English name", "প্রতিষ্ঠানের ইংরেজি নাম");
  },
  get photo() {
    return say("Photo", "ছবি");
  },
  get course() {
    return say("Course", "কোর্স");
  },
  get batch() {
    return say("Batch", "ব্যাচ");
  },
  get blood() {
    return say("Blood group (if known)", "রক্তের গ্রুপ (থাকলে)");
  },
  get phone() {
    return say("The student's phone", "ছাত্রের ফোন");
  },
  get barcode() {
    return say("Barcode (Student ID)", "বারকোড (Student ID)");
  },
  get qr() {
    return say("Secure QR (to check the card is genuine)", "নিরাপদ QR (কার্ড আসল কি না যাচাই)");
  },
  get back() {
    return say("Print the back side", "পেছনের দিক প্রিন্ট হবে");
  },
  get rules() {
    return say("Rules on the back", "পেছনে নিয়মাবলি");
  },
  get guardian() {
    return say("The guardian's phone on the back", "পেছনে অভিভাবকের ফোন");
  },
  get address() {
    return say("The college's address and phone on the back", "পেছনে প্রতিষ্ঠানের ঠিকানা ও ফোন");
  },
  get signature() {
    return say("Signature on the back", "পেছনে সই");
  },
} as const;
export type CardShowKey = keyof typeof CARD_SHOW;

/** The words of the college's own card, which is in English (Illustrator often breaks Bangla). */
export type CollegeWords = {
  line1: string;
  line2: string;
  /** Under them, each course as the card writes it: by the course's id. */
  courses: Record<string, string>;
  /** What the row with the student's batch is called. */
  batch_label: string;
  /** Under the signature. */
  post: string;
  rules: string;
  /** Empty: the college's address and phone from Settings. */
  addr: string;
  hole: Hole;
};
/** Where the hole for the ribbon comes: shown while designing, never printed. */
export const HOLES = { get left() {
    return say("On the left", "বাঁ দিকে");
  }, get middle() {
    return say("In the middle", "মাঝখানে");
  }, get none() {
    return say("None", "নেই");
  } } as const;
export type Hole = keyof typeof HOLES;
const isHole = (v: unknown): v is Hole => typeof v === "string" && Object.hasOwn(HOLES, v);
/** classic: the panel's first designs. college: like the college's own printed card (card-scene.ts). */
export type CardStyle = "classic" | "college";

export const DEFAULT_COLLEGE: CollegeWords = {
  line1: "IDEAL TEACHERS' TRAINING COLLEGE",
  line2: "(National University Affiliated)",
  courses: {},
  batch_label: "Batch",
  post: "Principal",
  rules: "Always keep this card with you.\nTell the office if it is lost.\nNobody else may use this card.\nReturn it when the course ends.",
  addr: "",
  hole: "left",
};
export const COLLEGE_LIMITS = { line1: 60, line2: 60, course: 70, batch_label: 14, post: 30, rules: 400, addr: 120, courses: 40 } as const;

/** The course as the card writes it: what the office wrote for it, else its name. */
export function courseLine(c: CollegeWords, id: string | null, name: string | null): string | null {
  const own = id ? c.courses[id] : undefined;
  if (own) return own;
  return name && /^b\.?\s?ed\.?$/i.test(name.trim()) ? "B.Ed (Bachelor of Education, Professional)" : name;
}

const COURSE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function toCollege(raw: unknown): CollegeWords {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const text = (k: Exclude<keyof CollegeWords, "courses" | "hole">) => (typeof r[k] === "string" ? r[k].replace(/\r\n/g, "\n").trim().slice(0, COLLEGE_LIMITS[k]) : DEFAULT_COLLEGE[k]);
  const courses = r.courses && typeof r.courses === "object" && !Array.isArray(r.courses) ? Object.entries(r.courses) : [];
  return {
    line1: text("line1") || DEFAULT_COLLEGE.line1,
    line2: text("line2"),
    courses: Object.fromEntries(
      courses
        .filter((e): e is [string, string] => COURSE_ID.test(e[0]) && typeof e[1] === "string" && e[1].trim() !== "")
        .slice(0, COLLEGE_LIMITS.courses)
        .map(([id, v]) => [id, v.trim().slice(0, COLLEGE_LIMITS.course)]),
    ),
    batch_label: text("batch_label") || DEFAULT_COLLEGE.batch_label,
    post: text("post"),
    rules: text("rules"),
    addr: text("addr"),
    hole: isHole(r.hole) ? r.hole : DEFAULT_COLLEGE.hole,
  };
}

export type IdCardDesign = {
  style: CardStyle;
  college: CollegeWords;
  orientation: Orientation;
  color: string;
  title: string;
  valid_until: string;
  rules: string;
  signature_label: string;
  show: Record<CardShowKey, boolean>;
};

export const DEFAULT_DESIGN: IdCardDesign = {
  style: "classic",
  college: DEFAULT_COLLEGE,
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
  const style: CardStyle = r.style === "college" ? "college" : "classic";
  return {
    style,
    college: toCollege(r.college),
    // The college's card is portrait only.
    orientation: style === "classic" && isOrientation(r.orientation) ? r.orientation : DEFAULT_DESIGN.orientation,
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
  style?: string;
  college?: unknown;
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
  if (!isOrientation(input.orientation)) errors.orientation = say("Choose the direction.", "দিক বেছে নিন।");
  if (!COLOR.test(input.color)) errors.color = say("The colour is not right.", "রং ঠিক নেই।");
  const title = input.title.trim();
  if (!title) errors.title = say("Enter a title.", "শিরোনাম দিন।");
  else if (title.length > CARD_LIMITS.title) errors.title = say(`Write within ${CARD_LIMITS.title} characters.`, `${CARD_LIMITS.title} অক্ষরের মধ্যে লিখুন।`);
  if (input.valid_until.trim().length > CARD_LIMITS.valid_until) errors.valid_until = say(`Write within ${CARD_LIMITS.valid_until} characters.`, `${CARD_LIMITS.valid_until} অক্ষরের মধ্যে লিখুন।`);
  const rules = input.rules.replace(/\r\n/g, "\n").trim();
  if (rules.length > CARD_LIMITS.rules) errors.rules = say(`Write within ${CARD_LIMITS.rules} characters.`, `${CARD_LIMITS.rules} অক্ষরের মধ্যে লিখুন।`);
  if (input.signature_label.trim().length > CARD_LIMITS.signature_label)
    errors.signature_label = say(`Write within ${CARD_LIMITS.signature_label} characters.`, `${CARD_LIMITS.signature_label} অক্ষরের মধ্যে লিখুন।`);
  if (Object.keys(errors).length) return { ok: false, errors };
  const shown = new Set(input.show);
  const style: CardStyle = input.style === "college" ? "college" : "classic";
  return {
    ok: true,
    design: {
      style,
      college: toCollege(input.college),
      orientation: style === "college" ? "portrait" : (input.orientation as Orientation),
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

/**
 * together: each back beside its front on the same page, for any printer.
 * duplex: fronts on one page, their backs on the next, for printing on both sides of the paper.
 */
export const SIDES = ["together", "duplex", "front"] as const;
export type Sides = (typeof SIDES)[number];
export type SheetPage<T> = { cols: number; rows: number; cells: ({ card: T; back: boolean } | null)[] };

/** The A4 pages for these cards. */
export function sheets<T>(items: T[], o: Orientation, sides: Sides): SheetPage<T>[] {
  const { cols, rows } = sheetGrid(o);
  if (sides === "together") {
    const out: SheetPage<T>[] = [];
    for (let i = 0; i < items.length; i += rows)
      out.push({ cols: 2, rows, cells: items.slice(i, i + rows).flatMap((card) => [{ card, back: false }, { card, back: true }]) });
    return out;
  }
  const { fronts, backs } = paginate(items, o);
  const page = (list: (T | null)[], back: boolean) => ({ cols, rows, cells: list.map((card) => (card === null ? null : { card, back })) });
  return fronts.flatMap((f, i) => (sides === "duplex" ? [page(f, false), page(backs[i], true)] : [page(f, false)]));
}

// Ready-made looks: orientation, colour and what shows. Picking one keeps the title, rules and
// signature already written.
type CardLook = Pick<IdCardDesign, "style" | "orientation" | "color" | "show">;
const shows = (over: Partial<Record<CardShowKey, boolean>>): Record<CardShowKey, boolean> => ({ ...DEFAULT_DESIGN.show, ...over });
export const CARD_PRESETS = [
  {
    key: "college",
    get name() {
    return say("The college's card", "কলেজের কার্ড");
  },
    get note() {
    return say("Like the printed one; downloads for Illustrator", "ছাপা কার্ডের মতো; Illustrator-এ নামানো যায়");
  },
    look: { style: "college", orientation: "portrait", color: "#0a45b0", show: shows({ phone: true, barcode: false }) },
  },
  {
    key: "classic",
    get name() {
    return say("Classic blue", "ক্লাসিক নীল");
  },
    get note() {
    return say("Portrait, with photo, barcode and QR", "খাড়া, ছবি, বারকোড আর QR");
  },
    look: { style: "classic", orientation: "portrait", color: "#0f4c81", show: DEFAULT_DESIGN.show },
  },
  {
    key: "green",
    get name() {
    return say("Green landscape", "সবুজ আড়াআড়ি");
  },
    get note() {
    return say("Landscape, with the student's phone", "আড়াআড়ি, ছাত্রের ফোনসহ");
  },
    look: { style: "classic", orientation: "landscape", color: "#0f7a4a", show: shows({ phone: true }) },
  },
  {
    key: "maroon",
    get name() {
    return say("Maroon", "মেরুন");
  },
    get note() {
    return say("Portrait, without a barcode", "খাড়া, বারকোড ছাড়া");
  },
    look: { style: "classic", orientation: "portrait", color: "#8a1c2b", show: shows({ barcode: false }) },
  },
  {
    key: "simple",
    get name() {
    return say("Simple, one side", "সাধারণ এক পাতা");
  },
    get note() {
    return say("Landscape, front side only", "আড়াআড়ি, শুধু সামনের দিক");
  },
    look: { style: "classic", orientation: "landscape", color: "#333333", show: shows({ name_en: false, blood: false, back: false }) },
  },
] as const satisfies readonly { key: string; name: string; note: string; look: CardLook }[];

export function applyCardLook(d: IdCardDesign, look: CardLook): IdCardDesign {
  return { ...d, style: look.style, orientation: look.orientation, color: look.color, show: { ...look.show } };
}

export function hasCardLook(d: IdCardDesign, look: CardLook): boolean {
  return d.style === look.style && d.orientation === look.orientation && d.color.toLowerCase() === look.color && (Object.keys(CARD_SHOW) as CardShowKey[]).every((k) => d.show[k] === look.show[k]);
}
