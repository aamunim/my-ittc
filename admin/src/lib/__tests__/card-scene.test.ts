import { readFileSync } from "node:fs";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { type FontBytes, FONTS, a4, artboard, bundle, fileName, fontsIn, illustratorFiles, sourcesIn, svgFile } from "@/lib/card-files";
import { CARD_H, CARD_W, type Layer, type SceneStudent, backScene, bloodText, fitSize, frontScene, qrShape, sceneSvg, textWidth, wrapText } from "@/lib/card-scene";
import { CARD_PRESETS, DEFAULT_COLLEGE, DEFAULT_DESIGN, applyCardLook, checkDesign, courseLine, toDesign } from "@/lib/id-card";
import { DEFAULT_INSTITUTION } from "@/lib/institution";

const design = applyCardLook(DEFAULT_DESIGN, CARD_PRESETS[0].look);
const inst = { ...DEFAULT_INSTITUTION, address: "1 Sample Road", phone: "01700000000", web: "https://example.edu/" };
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const student: SceneStudent = {
  code: "27001", name: "STUDENT NAME", course: "B.Ed", batch: "২০২৭", phone: "01700000001", guardian_phone: "01700000002", blood: "AB-", photo: null,
  qr: qrShape(QRCode.create("https://example.edu/c/1").modules), serial: 7,
};
const texts = (s: Layer[]) => s.flatMap((l) => l.shapes.flatMap((x) => (x.t === "text" ? [x.text] : [])));
const fonts = (names: readonly (typeof FONTS)[number][]): FontBytes => Object.fromEntries(names.map((f) => [f, new Uint8Array(readFileSync(`public/fonts/${f}.ttf`))]));
const pictures = new Map([[PNG, { type: "image/png" as const, bytes: new Uint8Array(Buffer.from(PNG.split(",")[1], "base64")) }]]);

describe("the college's card", () => {
  it("writes what the college's printed card does", () => {
    expect(texts(frontScene(design, student, null))).toEqual([
      "IDEAL TEACHERS' TRAINING COLLEGE", "(National University Affiliated)", "B.Ed", "Photo", "STUDENT NAME",
      "Roll", ":", "27001", "Batch", ":", "2027", "Mobile", ":", "01700000001", "Blood Group", ":", "AB -(ve)", "Principal",
    ]);
    expect(bloodText("A+")).toBe("A +(ve)");
    const back = texts(backScene(design, student, inst));
    expect(back).toEqual(expect.arrayContaining(["RULES", "01700000002", "Card no. 7", "1 Sample Road, 01700000000", "example.edu"]));
  });

  it("leaves out what is unknown or switched off", () => {
    const bare = { ...student, batch: null, phone: null, blood: null, guardian_phone: null, qr: null };
    expect(texts(frontScene(design, bare, null))).not.toEqual(expect.arrayContaining(["Mobile"]));
    const none = { ...design, show: { ...design.show, phone: false, blood: false, guardian: false, qr: false, rules: false, address: false } };
    expect(texts(frontScene(none, student, null))).toEqual(expect.not.arrayContaining(["Mobile", "Blood Group"]));
    expect(texts(backScene(none, student, inst))).toEqual(["STUDENT ID CARD", "example.edu"]);
  });

  it("keeps every line on the card, however long", () => {
    const long = {
      ...design,
      college: { ...DEFAULT_COLLEGE, line1: "W".repeat(60), rules: Array(6).fill("This is a rather long rule that will not go on a line of the card").join("\n"), addr: "A long address of the college ".repeat(4) },
    };
    const who = { ...student, name: "MOHAMMAD ABDULLAH AL SAMPLE NAME CHOWDHURY BHUIYAN", code: "ITTC-26-0001-LONG-CODE" };
    for (const scene of [frontScene(long, who, null), backScene(long, who, inst)])
      for (const l of scene)
        for (const s of l.shapes) {
          if (s.t !== "text") continue;
          const w = textWidth(s.text, s.weight) * s.size;
          const from = s.anchor === "middle" ? s.x - w / 2 : s.anchor === "end" ? s.x - w : s.x;
          expect(from, s.text).toBeGreaterThan(0);
          expect(from + w, s.text).toBeLessThan(CARD_W);
          if (l.name === "Rules") expect(s.y).toBeLessThan(35.6);
        }
  });

  it("measures as the font does", async () => {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    for (const [file, weight] of [["Roboto-Medium", 500], ["Roboto-Bold", 700]] as const) {
      const f = fontkit.create(readFileSync(`public/fonts/${file}.ttf`));
      const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
      const real = all.reduce((n, c) => n + f.glyphForCodePoint(c.charCodeAt(0)).advanceWidth / f.unitsPerEm, 0);
      expect(textWidth(all.join(""), weight)).toBeCloseTo(real, 1);
    }
    expect(fitSize("AB", 700, 4, 100)).toBe(4);
    expect(wrapText("one two three", 500, 1, 4)).toEqual(["one two", "three"]);
  });

  it("escapes what is typed", () => {
    const svg = sceneSvg(frontScene(design, { ...student, name: `<b>"O'K" & co`, photo: `https://x/"><script>` }, null));
    expect(svg).not.toMatch(/<b>|<script>/);
    expect(svg).toContain("&#60;b&#62;");
  });

  it("draws the same QR as the modules", () => {
    const m = { size: 2, data: [1, 1, 0, 1] };
    expect(qrShape(m)).toEqual({ n: 2, d: "M0 0H2V1H0ZM1 1H2V2H1Z" });
  });
});

describe("the design of the college's card", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it("keeps its words, and cleans what is wrong", () => {
    const d = toDesign({ style: "college", orientation: "landscape", college: { line1: "", hole: "top", courses: { [id]: " Bachelor ", bad: "x" }, post: "Head", batch_label: " " } });
    expect(d.orientation).toBe("portrait");
    expect(d.college).toEqual({ ...DEFAULT_COLLEGE, courses: { [id]: "Bachelor" }, post: "Head" });
    expect(toDesign(d)).toEqual(d);
    expect(toDesign({ style: "other" }).style).toBe("classic");
  });
  it("is saved by the form", () => {
    const ok = checkDesign({ style: "college", college: { line2: "(Affiliated)" }, orientation: "portrait", color: "#0a45b0", title: "x", valid_until: "", rules: "", signature_label: "", show: ["photo"] });
    expect(ok.ok && ok.design.style).toBe("college");
    expect(ok.ok && ok.design.college.line2).toBe("(Affiliated)");
  });
  it("names a course in full", () => {
    const c = { ...DEFAULT_COLLEGE, courses: { [id]: "Bachelor" } };
    expect(courseLine(c, id, "B.Ed")).toBe("Bachelor");
    expect(courseLine(c, null, "B.Ed")).toBe("B.Ed (Bachelor of Education, Professional)");
    expect(courseLine(c, null, "M.Ed")).toBe("M.Ed");
  });
});

describe("the files", () => {
  const front = frontScene(design, student, PNG, 3);
  const back = backScene(design, student, inst, 3);

  it("is one page with real text, and the press's boxes for a single side", async () => {
    const { PDFDocument } = await import("pdf-lib");
    expect(fontsIn([front, back])).toEqual(["Roboto-Medium", "Roboto-Bold"]);
    expect(sourcesIn([front, back])).toEqual([PNG]);
    const two = fonts(["Roboto-Medium", "Roboto-Bold"]);
    const bytes = await artboard([[front]], 3, two, pictures);
    expect(new TextDecoder("latin1").decode(bytes)).toMatch(/\/BaseFont \/Roboto-Bold/);
    const doc = await PDFDocument.load(bytes);
    const trim = doc.getPage(0).getTrimBox();
    expect(trim.width).toBeCloseTo((CARD_W * 72) / 25.4);
    expect(trim.height).toBeCloseTo((CARD_H * 72) / 25.4);
    expect(doc.getPage(0).getWidth()).toBeCloseTo(((CARD_W + 14) * 72) / 25.4);
  });

  // Illustrator opens a file of many pages as links, which cannot be changed; and no page may pass 14400 points.
  it("never makes an .ai of more pages than one, nor one too big", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const plain = [frontScene(design, student, null, 3), backScene(design, student, inst, 3)];
    const two = fonts(["Roboto-Medium", "Roboto-Bold"]);
    const all = await PDFDocument.load(await artboard(Array.from({ length: 270 }, () => plain), 3, two, new Map()));
    expect(all.getPageCount()).toBe(1);
    expect(all.getPage(0).getWidth()).toBeLessThan(14400);
    expect(all.getPage(0).getHeight()).toBeLessThan(14400);
    const files = await illustratorFiles([1, 2].map((n) => ({ code: `2700${n}`, scenes: [front, back] })), 3, two, pictures);
    expect(Object.keys(files)).toEqual(["all-cards.ai", "one-by-one/27001-front.ai", "one-by-one/27001-back.ai", "one-by-one/27002-front.ai", "one-by-one/27002-back.ai"]);
    for (const f of Object.values(files)) expect((await PDFDocument.load(f)).getPageCount()).toBe(1);
    expect(Object.keys(await illustratorFiles([{ code: "1", scenes: [front] }], 0, two, pictures))).toEqual(["one-by-one/1-front.ai"]);
  });

  it("writes Bangla too", async () => {
    const s = frontScene(design, { ...student, name: "ছাত্রের নাম" }, null);
    expect(fontsIn([s])).toContain("HindSiliguri-Bold");
    expect((await artboard([[s]], 0, fonts(FONTS), new Map())).length).toBeGreaterThan(1000);
  });

  it("puts nine on an A4 page, and the backs on their own", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const f = fonts(["Roboto-Medium", "Roboto-Bold"]);
    const ten = Array.from({ length: 10 }, () => ({ front: frontScene(design, student, null), back: backScene(design, student, inst) }));
    for (const [sides, pages] of [["duplex", 4], ["front", 2], ["together", 4]] as const)
      expect((await PDFDocument.load(await a4(ten, sides, f, new Map()))).getPageCount(), sides).toBe(pages);
  });

  it("makes an SVG that stands alone, its layers named", () => {
    const svg = svgFile(front, 3, pictures);
    expect(svg).toContain(`xlink:href="${PNG}"`);
    for (const n of ["Background", "Heading", "Photo", "Name", "Details", "Signature"]) expect(svg).toContain(`<g id="${n}">`);
    expect(() => svgFile(front, 0, new Map())).toThrow();
  });

  it("zips them with the fonts", async () => {
    const { unzipSync } = await import("fflate");
    const zip = unzipSync(await bundle({ "27001-front.svg": new Uint8Array([1]) }, fonts(["Roboto-Bold"])));
    expect(Object.keys(zip).sort()).toEqual(["27001-front.svg", "READ-ME.txt", "fonts/Roboto-Bold.ttf"]);
    expect(fileName("../a b/১")).toBe(".._a_b_");
  });
});
