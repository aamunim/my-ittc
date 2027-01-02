import type { PDFFont, PDFImage, PDFPage } from "pdf-lib";
import { CARD_H, CARD_W, type Layer, type Shape, cutMarks, fileEdge, isLatin, sceneSvg } from "@/lib/card-scene";
import { type Sides, sheets } from "@/lib/id-card";
import { say } from "@/lib/say";

// The college's ID cards as files, made in the browser from card-scene.ts: nothing leaves the office's computer.
// pdf-lib, its font reader and the zip come only when a file is made.

/** A letter's outline, as far as the font reader's own types leave it out. */
type Outline = { scale(x: number, y: number): { toSVG(): string } };

/** mm to PDF points. */
const PT = 72 / 25.4;
const GAP = 3;

/** public/fonts, by the name Illustrator knows each by. */
export const FONTS = ["Roboto-Medium", "Roboto-Bold", "HindSiliguri-Medium", "HindSiliguri-Bold"] as const;
export type FontName = (typeof FONTS)[number];
export type FontBytes = Partial<Record<FontName, Uint8Array>>;
/** Pictures ready to go in a file, by the address the scene has for them. */
export type Picture = { bytes: Uint8Array; type: "image/jpeg" | "image/png" };
export type Pictures = Map<string, Picture>;

const fontOf = (s: Extract<Shape, { t: "text" }>): FontName => `${isLatin(s.text) ? "Roboto" : "HindSiliguri"}-${s.weight === 700 ? "Bold" : "Medium"}`;
/** The fonts the cards use. */
export const fontsIn = (scenes: Layer[][]): FontName[] => FONTS.filter((f) => scenes.some((s) => s.some((l) => l.shapes.some((x) => x.t === "text" && fontOf(x) === f))));
/** The pictures the cards use. */
export const sourcesIn = (scenes: Layer[][]): string[] => [...new Set(scenes.flat().flatMap((l) => l.shapes.flatMap((x) => (x.t === "image" ? [x.src] : []))))];

/** A PDF's pen: writes a card with its top left corner at (ox, oy) mm of the page. */
async function pen(fonts: FontBytes, pictures: Pictures) {
  // The font reader's shaping of Bangla was compiled for it, but it does not bring it along.
  // @ts-expect-error -- it has no types, and nothing of it is used by name
  await import("regenerator-runtime/runtime");
  const [{ PDFDocument, rgb }, kit] = await Promise.all([import("pdf-lib"), import("@pdf-lib/fontkit")]);
  const fontkit = kit.default;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  // Latin as real text, with the whole font (not only the letters used), so that it can be retyped.
  const latin = new Map<string, PDFFont>();
  // Bangla as outlines: PDF text would lose how its letters join.
  const shaped = new Map<string, ReturnType<typeof fontkit.create>>();
  for (const [name, bytes] of Object.entries(fonts)) {
    if (name.startsWith("Roboto")) latin.set(name, await doc.embedFont(bytes, { customName: name }));
    else shaped.set(name, fontkit.create(bytes));
  }
  const images = new Map<string, PDFImage>();
  for (const [src, p] of pictures) images.set(src, p.type === "image/png" ? await doc.embedPng(p.bytes) : await doc.embedJpg(p.bytes));
  const color = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);

  function shape(page: PDFPage, s: Shape, ox: number, oy: number) {
    const x = (ox + s.x) * PT;
    const y = page.getHeight() - (oy + s.y) * PT;
    if (s.t === "rect") {
      page.drawRectangle({
        x, y: y - s.h * PT, width: s.w * PT, height: s.h * PT,
        ...(s.fill ? { color: color(s.fill) } : {}),
        ...(s.stroke ? { borderColor: color(s.stroke), borderWidth: (s.sw ?? 0.1) * PT } : {}),
      });
    } else if (s.t === "path") {
      page.drawSvgPath(s.d, { x, y, scale: s.scale * PT, color: color(s.fill) });
    } else if (s.t === "image") {
      const img = images.get(s.src);
      if (!img) throw new Error("picture missing");
      // A photo is already cut to its place (photoForFile); a signature keeps its shape, in the lower right.
      const k = s.fit === "cover" ? null : Math.min((s.w * PT) / img.width, (s.h * PT) / img.height);
      const w = k ? img.width * k : s.w * PT;
      const h = k ? img.height * k : s.h * PT;
      page.drawImage(img, { x: x + s.w * PT - w, y: y - s.h * PT, width: w, height: h });
    } else {
      const size = s.size * PT;
      const name = fontOf(s);
      const font = latin.get(name);
      if (font) {
        const w = font.widthOfTextAtSize(s.text, size);
        page.drawText(s.text, { x: x - (s.anchor === "middle" ? w / 2 : s.anchor === "end" ? w : 0), y, size, font, color: color(s.fill) });
        return;
      }
      const f = shaped.get(name);
      if (!f) throw new Error("font missing");
      const run = f.layout(s.text);
      const k = size / f.unitsPerEm;
      const w = run.positions.reduce((n, p) => n + p.xAdvance, 0) * k;
      let at = x - (s.anchor === "middle" ? w / 2 : s.anchor === "end" ? w : 0);
      run.glyphs.forEach((g, i) => {
        const p = run.positions[i];
        // Turned over, as drawSvgPath takes y downwards and a font has it upwards.
        const d = (g.path as unknown as Outline).scale(1, -1).toSVG();
        if (d) page.drawSvgPath(d, { x: at + p.xOffset * k, y: y + p.yOffset * k, scale: k, color: color(s.fill) });
        at += p.xAdvance * k;
      });
    }
  }
  const card = (page: PDFPage, scene: Layer[], ox: number, oy: number) => scene.forEach((l) => l.shapes.forEach((s) => shape(page, s, ox, oy)));
  const line = (page: PDFPage, [x1, y1, x2, y2]: number[], ox: number, oy: number, dash?: number[]) =>
    page.drawLine({
      start: { x: (ox + x1) * PT, y: page.getHeight() - (oy + y1) * PT },
      end: { x: (ox + x2) * PT, y: page.getHeight() - (oy + y2) * PT },
      thickness: 0.1 * PT, color: color(dash ? "#a3a3a3" : "#000000"), dashArray: dash,
    });
  return { doc, card, line };
}

/** On the sheet with all cards: how many students to a row, and the space after a front and after a student. */
const ROW = 10;
const SPACE = { side: 6, student: 14 } as const;

/**
 * Cards on one single page, each student's sides next to each other and apart from the rest. Saved as .ai, Illustrator
 * opens it with everything on it ready to change. Never more pages than one: a file of many it may open
 * as links ("Import PDF Pages as Links"), where a whole page is one locked picture.
 */
export async function artboard(students: Layer[][][], bleed: number, fonts: FontBytes, pictures: Pictures): Promise<Uint8Array> {
  const p = await pen(fonts, pictures);
  const e = fileEdge(bleed);
  const sides = Math.max(...students.map((s) => s.length));
  const w = CARD_W + 2 * e;
  const stepX = sides * w + (sides - 1) * SPACE.side + SPACE.student;
  const stepY = CARD_H + 2 * e + SPACE.student;
  const cols = Math.min(ROW, students.length);
  const page = p.doc.addPage([(cols * stepX - SPACE.student) * PT, (Math.ceil(students.length / ROW) * stepY - SPACE.student) * PT]);
  students.forEach((cards, n) =>
    cards.forEach((s, i) => {
      const x = (n % ROW) * stepX + i * (w + SPACE.side) + e;
      const y = Math.floor(n / ROW) * stepY + e;
      p.card(page, s, x, y);
      if (bleed) for (const m of cutMarks(bleed)) p.line(page, m, x, y);
    }),
  );
  if (bleed && students.length === 1 && sides === 1) {
    page.setTrimBox(e * PT, e * PT, CARD_W * PT, CARD_H * PT);
    page.setBleedBox((e - bleed) * PT, (e - bleed) * PT, (CARD_W + 2 * bleed) * PT, (CARD_H + 2 * bleed) * PT);
  }
  return p.doc.save({ useObjectStreams: false });
}

/** The .ai files for these students: a file for each side of each card, and one with all of them. */
export async function illustratorFiles(
  students: { code: string; scenes: Layer[][] }[],
  bleed: number,
  fonts: FontBytes,
  pictures: Pictures,
  done: (n: number) => void = () => {},
): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  if (students.length > 1) files["all-cards.ai"] = await artboard(students.map((s) => s.scenes), bleed, fonts, pictures);
  for (const [n, s] of students.entries()) {
    for (const [i, scene] of s.scenes.entries()) {
      const used = new Set<string>(fontsIn([scene]));
      const pics = sourcesIn([scene]).flatMap((src) => (pictures.has(src) ? [[src, pictures.get(src)!] as const] : []));
      files[`one-by-one/${s.code}-${i ? "back" : "front"}.ai`] = await artboard([[scene]], bleed, Object.fromEntries(Object.entries(fonts).filter(([f]) => used.has(f))), new Map(pics));
    }
    done(n + 1);
    // Let the page draw how far it is.
    await new Promise((r) => setTimeout(r));
  }
  return files;
}

/** A4 pages to print, as the panel prints them. */
export async function a4(cards: { front: Layer[]; back: Layer[] }[], sides: Sides, fonts: FontBytes, pictures: Pictures): Promise<Uint8Array> {
  const p = await pen(fonts, pictures);
  for (const { cols, rows, cells } of sheets(cards, "portrait", sides)) {
    const left = (210 - cols * CARD_W - (cols - 1) * GAP) / 2;
    const top = (297 - rows * CARD_H - (rows - 1) * GAP) / 2;
    const page = p.doc.addPage([210 * PT, 297 * PT]);
    cells.forEach((c, i) => {
      if (!c) return;
      const x = left + (i % cols) * (CARD_W + GAP);
      const y = top + Math.floor(i / cols) * (CARD_H + GAP);
      p.card(page, c.back ? c.card.back : c.card.front, x, y);
      for (const m of [[0, 0, CARD_W, 0], [0, CARD_H, CARD_W, CARD_H], [0, 0, 0, CARD_H], [CARD_W, 0, CARD_W, CARD_H]]) p.line(page, m, x, y, [3, 2]);
    });
  }
  return p.doc.save();
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** One card as an SVG that needs nothing beside it but the fonts. */
export function svgFile(scene: Layer[], bleed: number, pictures: Pictures): string {
  const whole = scene.map((l) => ({
    ...l,
    shapes: l.shapes.map((s) => {
      if (s.t !== "image") return s;
      const p = pictures.get(s.src);
      if (!p) throw new Error("picture missing");
      return { ...s, src: `data:${p.type};base64,${base64(p.bytes)}` };
    }),
  }));
  return `<?xml version="1.0" encoding="UTF-8"?>\n${sceneSvg(whole, { bleed, layers: true })}`;
}

/** A student ID as a file's name. */
export const fileName = (code: string) => code.replace(/[^\w.-]+/g, "_") || "card";

const readMe = () => say(
  `1. Install the fonts in the "fonts" folder first.
2. AI: all-cards.ai has every card in one file; "one-by-one" has a file for each side of each card. Open them with File > Open, not Place.
3. SVG: a file for each side of each card.
4. Every text, the photo, the colour bands and the signature are separate and can be changed.
   If a whole side is chosen at once: Object > Ungroup, or Object > Clipping Mask > Release.
`,
  `১. আগে "fonts" ফোল্ডারের ফন্টগুলো ইনস্টল করুন।
২. AI: all-cards.ai ফাইলে সব কার্ড একসাথে; "one-by-one" ফোল্ডারে প্রতি কার্ডের সামনে আর পেছনের আলাদা ফাইল। File > Open দিয়ে খুলবেন, Place দিয়ে নয়।
৩. SVG: প্রতি কার্ডের সামনে আর পেছনের আলাদা ফাইল।
৪. প্রতিটা লেখা, ছবি, রঙের পট্টি আর সই আলাদা আলাদা, সব বদলানো যায়।
   একসাথে পুরো দিকটা বাছা হয়ে গেলে: Object > Ungroup, বা Object > Clipping Mask > Release।
`,
);

/** A zip of the files, with the fonts they need and how to open them. */
export async function bundle(files: Record<string, Uint8Array>, fonts: FontBytes): Promise<Uint8Array> {
  const { strToU8, zipSync } = await import("fflate");
  const all: Record<string, Uint8Array> = { ...files, "READ-ME.txt": strToU8(readMe()) };
  for (const [name, bytes] of Object.entries(fonts)) all[`fonts/${name}.ttf`] = bytes;
  return zipSync(all, { level: 6 });
}
