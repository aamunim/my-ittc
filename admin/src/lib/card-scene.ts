import { toAsciiDigits } from "@/lib/money";
import type { Institution } from "@/lib/institution";
import type { CollegeWords, IdCardDesign } from "@/lib/id-card";

// The college's own card (IdCardDesign.style "college"), as a list of shapes in millimetres. The screen, the
// printer and the files for Illustrator (card-files.ts) are all drawn from this one list, so they cannot differ.

export const CARD_W = 54;
export const CARD_H = 85.6;
/** The photo's place: the picture is cut to this shape, from its top. */
export const PHOTO_BOX = { x: 13.7, y: 18, w: 26.6, h: 27.8 } as const;

export type Weight = 500 | 700;
export type Shape =
  | { t: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; sw?: number }
  | { t: "text"; text: string; x: number; y: number; size: number; weight: Weight; fill: string; anchor: "start" | "middle" | "end" }
  | { t: "image"; x: number; y: number; w: number; h: number; src: string; fit: "cover" | "contain" }
  /** A filled outline in its own units, placed at x, y and made `scale` times as big. */
  | { t: "path"; d: string; x: number; y: number; scale: number; fill: string };
/** Illustrator shows each of these as a layer of this name. */
export type Layer = { name: string; shapes: Shape[] };

export type SceneStudent = {
  code: string;
  name: string;
  /** The course as the card writes it. */
  course: string | null;
  batch: string | null;
  phone: string | null;
  guardian_phone: string | null;
  blood: string | null;
  photo: string | null;
  qr: QrShape | null;
  serial: number | null;
};

const INK = "#111111";
const SOFT = "#555b6b";
const RED = "#d4121f";

// How wide each letter from space to ~ is, in thousandths of the size. Taken from public/fonts/Roboto-*.ttf, so that the
// server, the browser and the files all fit a name to the same size.
const WIDTHS: Record<Weight, number[]> = {
  500: "249 265 319 603 568 736 641 167 346 350 443 555 224 340 278 390 568 568 568 568 568 568 568 568 568 568 264 240 509 563 520 486 897 663 631 653 653 565 551 681 709 283 556 632 540 875 709 689 638 689 629 605 609 654 646 880 631 611 603 271 417 271 429 448 320 539 562 522 563 536 353 567 556 255 251 521 255 871 557 567 562 566 354 515 333 556 496 742 503 490 503 333 249 333 663".split(" ").map(Number),
  700: "249 271 318 592 574 739 658 161 350 351 454 545 246 394 290 371 574 574 574 574 574 574 574 574 574 574 282 263 510 574 516 498 896 672 638 654 650 563 549 682 706 292 559 636 541 875 706 689 645 689 641 616 620 659 653 875 635 619 607 277 421 277 438 445 330 535 563 521 563 540 358 571 560 265 260 534 265 866 561 564 563 564 366 514 338 560 506 734 509 503 509 330 252 330 648".split(" ").map(Number),
};

/** Roboto has all of it. Anything else (Bangla) is written in Hind Siliguri. */
export const isLatin = (s: string) => /^[\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]*$/.test(s);

/** How wide the text is at size 1. For Bangla a guess on the wide side: its letters join. */
export function textWidth(text: string, weight: Weight): number {
  if (isLatin(text)) return [...text].reduce((n, c) => n + (WIDTHS[weight][c.charCodeAt(0) - 32] ?? 600), 0) / 1000;
  return [...text].reduce((n, c) => n + (/[\p{M}\u200c\u200d]/u.test(c) ? 0.14 : c === " " ? 0.25 : 0.66), 0);
}

/** The biggest size, up to `max`, at which the text fits in `room`. */
export const fitSize = (text: string, weight: Weight, max: number, room: number) => Math.min(max, room / (textWidth(text, weight) || 1));

/** The text in lines no wider than `room`. A word longer than a line stays whole. */
export function wrapText(text: string, weight: Weight, size: number, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && textWidth(`${last} ${word}`, weight) * size <= room) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** 'A+' as the college writes it: 'A +(ve)'. */
export const bloodText = (b: string) => b.replace(/([+-])$/, " $1(ve)");

const text = (s: string, x: number, y: number, size: number, over: Partial<Extract<Shape, { t: "text" }>> = {}): Shape => ({
  t: "text", text: s, x, y, size, weight: 700, fill: INK, anchor: "start", ...over,
});
/** One line in the middle, made smaller when it is long. */
const middle = (s: string | null, y: number, max: number, room: number, over: Partial<Extract<Shape, { t: "text" }>> = {}): Shape[] =>
  s ? [text(s, CARD_W / 2, y, fitSize(s, over.weight ?? 700, max, room), { ...over, anchor: "middle" })] : [];
/** A band across the card. Where paint runs over the cutting line it is `bleed` wider on each side. */
const band = (y: number, h: number, fill: string, bleed: number, foot = false): Shape => ({ t: "rect", x: -bleed, y, w: CARD_W + 2 * bleed, h: h + (foot ? bleed : 0), fill });
const paper = (bleed: number): Shape => ({ t: "rect", x: -bleed, y: -bleed, w: CARD_W + 2 * bleed, h: CARD_H + 2 * bleed, fill: "#ffffff" });

export function frontScene(d: IdCardDesign, s: SceneStudent, signature: string | null, bleed = 0): Layer[] {
  const c: CollegeWords = d.college;
  const rows: [string, string, string][] = [["Roll", s.code, INK]];
  if (s.batch) rows.push([c.batch_label, toAsciiDigits(s.batch), INK]);
  if (d.show.phone && s.phone) rows.push(["Mobile", s.phone, INK]);
  if (d.show.blood && s.blood) rows.push(["Blood Group", bloodText(s.blood), RED]);
  const box = PHOTO_BOX;
  return [
    { name: "Background", shapes: [paper(bleed), band(48, 6.3, d.color, bleed), band(80.4, CARD_H - 80.4, d.color, bleed, true)] },
    {
      name: "Heading",
      shapes: [
        ...middle(c.line1, 9.1, 3.2, 48.6, { fill: d.color }),
        ...middle(c.line2, 12.5, 2.15, 46, { fill: d.color, weight: 500 }),
        ...middle(s.course, 15.8, 2.15, 46, { fill: d.color, weight: 500 }),
      ],
    },
    {
      name: "Photo",
      shapes: [
        ...(s.photo ? [{ t: "image", ...box, src: s.photo, fit: "cover" } as const] : [{ t: "rect", ...box, fill: "#eceef3" } as const, text("Photo", CARD_W / 2, 32.8, 2.4, { anchor: "middle", weight: 500, fill: "#7b8194" })]),
        { t: "rect", ...box, stroke: d.color, sw: 0.3 },
      ],
    },
    { name: "Name", shapes: middle(s.name, 52.6, 4.1, 49, { fill: "#ffffff" }) },
    {
      name: "Details",
      shapes: rows.flatMap(([label, value, fill], i) => {
        const y = 59 + i * (rows.length > 3 ? 5 : 5.8);
        return [text(label, 2.6, y, fitSize(label, 500, 3.2, 18), { weight: 500 }), text(":", 21.2, y, 3.2), text(value, 22.9, y, fitSize(value, 700, 3.3, 28.5), { fill })];
      }),
    },
    {
      name: "Signature",
      shapes: [
        ...(d.show.signature && signature ? [{ t: "image", x: 35, y: 71.8, w: 16, h: 8.2, src: signature, fit: "contain" } as const] : []),
        ...(c.post ? [text(c.post, 51, 83.9, fitSize(c.post, 500, 2.7, 46), { anchor: "end", fill: "#ffffff", weight: 500 })] : []),
      ],
    },
  ];
}

export function backScene(d: IdCardDesign, s: SceneStudent, inst: Institution, bleed = 0): Layer[] {
  const c = d.college;
  const mid = { anchor: "middle", weight: 500 } as const;
  const rules = d.show.rules ? c.rules.split("\n").map((r) => r.trim()).filter(Boolean) : [];
  // As big as all of them fit above the guardian's number.
  let size = 2.2;
  let lines: { no: string; text: string }[] = [];
  for (; size > 1.2; size -= 0.1) {
    lines = rules.flatMap((r, i) => wrapText(r, 500, size, 44.8).map((t, k) => ({ no: k ? "" : `${i + 1}.`, text: t })));
    if (lines.length * size * 1.6 <= 18.5) break;
  }
  const step = Math.min(4, 18.5 / Math.max(1, lines.length));
  const address = d.show.address ? [c.addr || inst.address, c.addr ? null : inst.phone].filter(Boolean).join(", ") : "";
  let small = 2.1;
  let home = wrapText(address, 500, small, 49);
  while (home.length > 2 && small > 1.3) home = wrapText(address, 500, (small -= 0.1), 49);
  return [
    { name: "Background", shapes: [paper(bleed), band(6.5, 5.6, d.color, bleed), band(80.4, CARD_H - 80.4, d.color, bleed, true)] },
    { name: "Title", shapes: middle(rules.length ? "RULES" : "STUDENT ID CARD", 10.4, 2.9, 48, { fill: "#ffffff" }) },
    { name: "Rules", shapes: lines.flatMap((l, i) => [...(l.no ? [text(l.no, 3.2, 16.6 + i * step, size, { weight: 500 })] : []), text(l.text, 6, 16.6 + i * step, size, { weight: 500 })]) },
    {
      name: "Guardian",
      shapes: d.show.guardian && s.guardian_phone ? [text("Guardian's mobile", CARD_W / 2, 37.6, 2.1, { ...mid, fill: SOFT }), text(s.guardian_phone, CARD_W / 2, 41.1, 3.2, { anchor: "middle" })] : [],
    },
    {
      name: "QR",
      shapes:
        d.show.qr && s.qr
          ? [
              { t: "path", d: s.qr.d, x: 18.5, y: 43.8, scale: 17 / s.qr.n, fill: "#000000" },
              text("Scan to check this card", CARD_W / 2, 63.4, 1.9, { ...mid, fill: SOFT }),
              ...(s.serial ? [text(`Card no. ${s.serial}`, CARD_W / 2, 66, 1.9, { ...mid, fill: SOFT })] : []),
            ]
          : [],
    },
    {
      name: "Address",
      shapes: [
        ...(home.length ? [text("If found, please return to", CARD_W / 2, 69.8, 1.9, { ...mid, fill: SOFT })] : []),
        ...home.map((t, i) => text(t, CARD_W / 2, 72.7 + i * 2.8, small, mid)),
        ...middle(d.valid_until ? `Valid until ${d.valid_until}` : null, 79, 2.2, 49, { fill: d.color }),
      ],
    },
    { name: "Website", shapes: middle((inst.web ?? "").replace(/^https?:\/\//, "").replace(/\/$/, ""), 83.9, 2.6, 46, { fill: "#ffffff", weight: 500 }) },
  ];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => String(Math.round(n * 1000) / 1000);

function shapeSvg(s: Shape): string {
  switch (s.t) {
    case "rect":
      return `<rect x="${num(s.x)}" y="${num(s.y)}" width="${num(s.w)}" height="${num(s.h)}" fill="${s.fill ?? "none"}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.sw}"` : ""}/>`;
    case "text": {
      // The font's own full name first: Illustrator looks for that one.
      const face = s.weight === 700 ? "Bold" : "Medium";
      const family = isLatin(s.text) ? `Roboto-${face}, Roboto` : `HindSiliguri-${face}, 'Hind Siliguri'`;
      return `<text x="${num(s.x)}" y="${num(s.y)}" font-family="${family}" font-weight="${s.weight}" font-size="${num(s.size)}" fill="${s.fill}" text-anchor="${s.anchor}">${esc(s.text)}</text>`;
    }
    case "image":
      return `<image x="${num(s.x)}" y="${num(s.y)}" width="${num(s.w)}" height="${num(s.h)}" preserveAspectRatio="${s.fit === "cover" ? "xMidYMin slice" : "xMaxYMax meet"}" xlink:href="${esc(s.src)}"/>`;
    case "path":
      return `<path d="${s.d}" transform="translate(${num(s.x)} ${num(s.y)}) scale(${s.scale.toFixed(5)})" fill="${s.fill}"/>`;
  }
}

/** Where the corner marks for cutting go, outside the bleed: [x1, y1, x2, y2]. */
export function cutMarks(bleed: number): [number, number, number, number][] {
  const from = bleed + 1;
  const to = bleed + 4;
  return [0, CARD_W].flatMap((x) =>
    [0, CARD_H].flatMap((y): [number, number, number, number][] => {
      const sx = x ? 1 : -1;
      const sy = y ? 1 : -1;
      return [
        [x + sx * from, y, x + sx * to, y],
        [x, y + sy * from, x, y + sy * to],
      ];
    }),
  );
}
/** The empty edge around a card in a file: room for the bleed and the marks. */
export const fileEdge = (bleed: number) => (bleed ? bleed + 4 : 0);

/** The card as an SVG. `layers`: with the layers' names, for a file (on a page with many cards an id may not repeat). */
export function sceneSvg(scene: Layer[], { bleed = 0, layers = false }: { bleed?: number; layers?: boolean } = {}): string {
  const e = fileEdge(bleed);
  const w = CARD_W + 2 * e;
  const h = CARD_H + 2 * e;
  const body = scene.filter((l) => l.shapes.length).map((l) => `<g${layers ? ` id="${l.name}"` : ""}>${l.shapes.map(shapeSvg).join("")}</g>`);
  if (bleed) body.push(`<path d="${cutMarks(bleed).map(([a, b, c, d]) => `M${num(a)} ${num(b)}L${num(c)} ${num(d)}`).join("")}" stroke="#000000" stroke-width="0.1" fill="none"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${num(w)}mm" height="${num(h)}mm" viewBox="${num(-e)} ${num(-e)} ${num(w)} ${num(h)}">${body.join("")}</svg>`;
}

/** A QR as one filled outline, n units wide. */
export type QrShape = { n: number; d: string };
export function qrShape(modules: { size: number; data: ArrayLike<number | boolean> }): QrShape {
  const n = modules.size;
  let d = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!modules.data[y * n + x]) continue;
      const from = x;
      while (x + 1 < n && modules.data[y * n + x + 1]) x++;
      d += `M${from} ${y}H${x + 1}V${y + 1}H${from}Z`;
    }
  return { n, d };
}
