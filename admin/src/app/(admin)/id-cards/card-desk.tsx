"use client";

import Link from "next/link";
import { useState } from "react";
import { type CardStudent, IdCardBack, IdCardFront, sceneStudent } from "@/components/id-card-view";
import { Notice, btn } from "@/components/ui";
import { type FontBytes, type Pictures, a4, artboards, bundle, fileName, fontsIn, sourcesIn, svgFile } from "@/lib/card-files";
import { PHOTO_BOX, backScene, frontScene } from "@/lib/card-scene";
import { bnNumber } from "@/lib/format";
import { type IdCardDesign, SIDES, type SheetPage, type Sides, cardSize, sheets } from "@/lib/id-card";
import type { Institution } from "@/lib/institution";
import { photoForFile } from "@/lib/photo-canvas";
import { plural, say } from "@/lib/say";

// Who gets a card, what each is still missing, printing, and the files for Illustrator.

export type DeskCard = CardStudent & { id: string };

const SMALL = `${btn.secondary} h-9! px-3! text-sm!`;

function Sheet({ page, design, institution, signature, first }: {
  first: boolean;
  page: SheetPage<CardStudent>;
  design: IdCardDesign;
  institution: Institution;
  signature: string | null;
}) {
  const { w, h } = cardSize(design.orientation);
  return (
    <div
      className={`mx-auto grid w-fit content-start justify-center gap-[3mm] bg-white p-[4mm] shadow-sm print:p-0 ${first ? "" : "break-before-page"} print:shadow-none`}
      style={{ gridTemplateColumns: `repeat(${page.cols}, ${w}mm)`, gridAutoRows: `${h}mm` }}
    >
      {page.cells.map((c, i) =>
        c ? (
          // The dashed edge is the cutting line: drawn over the card, and inside it, or a page break leaves it on the page before.
          <div key={i} className="relative after:pointer-events-none after:absolute after:inset-0 after:border after:border-dashed after:border-neutral-400">
            {c.back ? (
              <IdCardBack design={design} student={c.card} institution={institution} signature={signature} />
            ) : (
              <IdCardFront design={design} student={c.card} institution={institution} signature={signature} />
            )}
          </div>
        ) : (
          <div key={i} />
        ),
      )}
    </div>
  );
}

const sideText = (k: Sides): string =>
  k === "together"
    ? say("Front and back side by side, on the same page", "সামনে আর পেছনে পাশাপাশি, একই পাতায়")
    : k === "duplex"
      ? say("Backs on a page of their own, for a printer that prints both sides", "পেছনের দিক আলাদা পাতায়, দুই পাশে ছাপে এমন প্রিন্টারের জন্য")
      : say("Front only", "শুধু সামনে");

/** What the card would show and the student's record does not have. */
function missing(c: CardStudent, d: IdCardDesign, back: boolean): string[] {
  return [
    d.show.photo && !c.photo ? say("no photo", "ছবি নেই") : "",
    d.show.blood && !c.blood ? say("no blood group", "রক্তের গ্রুপ নেই") : "",
    d.show.phone && !c.phone ? say("no mobile number", "মোবাইল নম্বর নেই") : "",
    back && d.show.guardian && !c.guardian_phone ? say("no guardian's number", "অভিভাবকের নম্বর নেই") : "",
  ].filter(Boolean);
}

const KINDS = ["ai", "svg", "pdf"] as const;
type Kind = (typeof KINDS)[number];
const kindText = (k: Kind, sides: Sides): [string, string] =>
  k === "ai"
    ? [
        "Illustrator (.ai)",
        sides === "together"
          ? say("All in one file. Each student has an artboard, front and back side by side", "সবগুলো এক ফাইলে। প্রতি ছাত্রের একটা আর্টবোর্ড, সামনে আর পেছনে পাশাপাশি")
          : sides === "duplex"
            ? say("All in one file. Front and back are artboards of their own, so choose “All” when opening", "সবগুলো এক ফাইলে। সামনে আর পেছনে আলাদা আর্টবোর্ডে, তাই খোলার সময় “All” বাছুন")
            : say("All in one file, each card an artboard of its own", "সবগুলো এক ফাইলে, প্রতি কার্ড আলাদা আর্টবোর্ডে"),
      ]
    : k === "svg"
      ? ["SVG", say(`${sides === "front" ? "A file" : "Two files, front and back,"} for each card, named by the Student ID. The easiest to change in Illustrator`, `প্রতি কার্ডের ${sides === "front" ? "আলাদা ফাইল" : "দুটো ফাইল (front আর back)"}, নাম Student ID দিয়ে। Illustrator-এ বদলানো সবচেয়ে সহজ`)]
      : ["PDF", say("A4 pages, ready to print", "A4 পাতায় সাজানো, ছাপার জন্য তৈরি")];

async function bytesOf(url: string): Promise<Blob> {
  // no-store: the copy the browser kept for the screen may not be given to a script.
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.blob();
}

/** The pictures on the cards, a few at a time. A data: address is read here, not fetched. */
async function pictures(sources: string[]): Promise<Pictures> {
  const out: Pictures = new Map();
  const todo = [...sources];
  const work = async () => {
    for (let src = todo.pop(); src !== undefined; src = todo.pop()) {
      const data = /^data:(image\/(?:png|jpeg));base64,(.*)$/.exec(src);
      if (data) out.set(src, { type: data[1] as "image/png" | "image/jpeg", bytes: Uint8Array.from(atob(data[2]), (c) => c.charCodeAt(0)) });
      else out.set(src, { type: "image/jpeg", bytes: await photoForFile(await bytesOf(src), PHOTO_BOX.w / PHOTO_BOX.h) });
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  return out;
}

function save(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function Download({ cards, design, institution, signature, sides }: { cards: DeskCard[]; design: IdCardDesign; institution: Institution; signature: string | null; sides: Sides }) {
  const [kind, setKind] = useState<Kind>("ai");
  const [bleed, setBleed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);

  async function make() {
    setBusy(true);
    setNote(null);
    try {
      const b = bleed && kind !== "pdf" ? 3 : 0;
      const all = cards.map((c) => {
        const s = sceneStudent(c);
        return { code: fileName(c.code), front: frontScene(design, s, signature, b), back: backScene(design, s, institution, b) };
      });
      const scenes = all.flatMap((c) => (sides === "front" ? [c.front] : [c.front, c.back]));
      const [pics, fonts] = await Promise.all([
        pictures(sourcesIn(scenes)),
        Promise.all(fontsIn(scenes).map(async (f) => [f, new Uint8Array(await (await bytesOf(`/fonts/${f}.ttf`)).arrayBuffer())] as const)).then((x): FontBytes => Object.fromEntries(x)),
      ]);
      const name = all.length === 1 ? `id-card-${all[0].code}` : `id-cards-${all.length}`;
      if (kind === "pdf") save(await a4(all, sides, fonts, pics), `${name}.pdf`, "application/pdf");
      else {
        const files: Record<string, Uint8Array> = {};
        if (kind === "ai") files["cards.ai"] = await artboards(sides === "together" ? all.map((c) => [c.front, c.back]) : scenes.map((s) => [s]), b, fonts, pics);
        else
          for (const c of all) {
            files[`${c.code}-front.svg`] = new TextEncoder().encode(svgFile(c.front, b, pics));
            if (sides !== "front") files[`${c.code}-back.svg`] = new TextEncoder().encode(svgFile(c.back, b, pics));
          }
        save(await bundle(files, fonts), `${name}-${kind}.zip`, "application/zip");
      }
      setNote({ bad: false, text: kind === "pdf" ? say("Downloaded.", "নামানো হয়েছে।") : say("Downloaded. Open the zip, install the fonts in it first, then open the card in Illustrator.", "নামানো হয়েছে। ZIP খুলে আগে ভেতরের ফন্টগুলো ইনস্টল করুন, তারপর Illustrator-এ কার্ড খুলুন।") });
    } catch {
      setNote({ bad: true, text: say("The file could not be made. Reload the page and try again.", "ফাইলটা বানানো গেল না। পাতাটা রিলোড করে আবার চেষ্টা করুন।") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <h2 className="font-semibold">{say("Download", "ফাইল নামান")}</h2>
      <fieldset className="flex flex-col">
        <legend className="sr-only">{say("Which file", "কোন ফাইল")}</legend>
        {KINDS.map((k) => {
          const [name, about] = kindText(k, sides);
          return (
            <label key={k} className="flex min-h-11 items-start gap-2.5 border-t border-line py-2 first-of-type:border-0">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="mt-1.5" />
              <span>
                <span className="block text-sm font-medium">{name}</span>
                <span className="block text-[13px] text-muted">{about}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <label className={`flex items-start gap-2.5 text-sm ${kind === "pdf" ? "opacity-50" : ""}`}>
        <input type="checkbox" checked={bleed && kind !== "pdf"} disabled={kind === "pdf"} onChange={(e) => setBleed(e.target.checked)} className="mt-1" />
        {say("For a press: 3 mm extra colour around it, and cutting marks", "প্রেসের জন্য: চারপাশে ৩ মিমি বাড়তি রং আর কাটার দাগ")}
      </label>
      <button type="button" className={`${btn.primary} self-start`} disabled={busy || !cards.length} onClick={make}>
        {busy ? say("Making the file…", "ফাইল তৈরি হচ্ছে…") : say(`Download ${bnNumber(cards.length)} ${plural(bnNumber(cards.length), "card", "cards")}`, `${bnNumber(cards.length)}টা কার্ড নামান`)}
      </button>
      <div role="status">{note ? <Notice tone={note.bad ? "bad" : "ok"}>{note.text}</Notice> : null}</div>
    </section>
  );
}

export function CardDesk({ cards, design, institution, signature, back }: { cards: DeskCard[]; design: IdCardDesign; institution: Institution; signature: string | null; back: boolean }) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [sides, setSides] = useState<Sides>(back ? "together" : "front");
  const gaps = new Map(cards.map((c) => [c.id, missing(c, design, sides !== "front")]));
  const chosen = cards.filter((c) => !off.has(c.id));
  const noPhoto = design.show.photo ? chosen.filter((c) => !c.photo).length : 0;
  const lacking = cards.filter((c) => gaps.get(c.id)?.length).length;
  const paper = sheets(chosen, design.orientation, sides);
  const n = bnNumber(chosen.length);
  const pages = bnNumber(paper.length);
  const turn = (id: string) => {
    const next = new Set(off);
    if (!next.delete(id)) next.add(id);
    setOff(next);
  };

  return (
    <>
      <div className="mt-4 flex flex-col gap-4 print:hidden">
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{say(`${n} of ${bnNumber(cards.length)} chosen`, `${bnNumber(cards.length)} জনের মধ্যে ${n} জন বাছাই`)}</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={SMALL} onClick={() => setOff(new Set())}>
                  {say("All", "সবাই")}
                </button>
                <button type="button" className={SMALL} onClick={() => setOff(new Set(cards.map((c) => c.id)))}>
                  {say("None", "কেউ না")}
                </button>
                {lacking ? (
                  <button type="button" className={SMALL} onClick={() => setOff(new Set(cards.filter((c) => gaps.get(c.id)?.length).map((c) => c.id)))}>
                    {say("Only the complete ones", "যাদের সব আছে")}
                  </button>
                ) : null}
              </div>
            </div>
            <p className={`text-[14px] ${lacking ? "text-bad" : "text-ok"}`}>
              {lacking
                ? say(`Something is missing for ${bnNumber(lacking)} ${plural(bnNumber(lacking), "student", "students")}.`, `${bnNumber(lacking)} জনের কিছু না কিছু বাকি।`)
                : say("Everyone has all that the card shows.", "কার্ডে যা যা থাকবে, সবার সব আছে।")}
            </p>
            <ul className="max-h-80 overflow-y-auto">
              {cards.map((c) => {
                const g = gaps.get(c.id) ?? [];
                return (
                  <li key={c.id} className="border-t border-line first:border-0">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 text-sm">
                      <input type="checkbox" checked={!off.has(c.id)} onChange={() => turn(c.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{c.name}</span>
                        <span className="block text-[13px] text-muted">{c.code}</span>
                      </span>
                      {g.length ? <span className="max-w-[45%] text-right text-[13px] text-bad">{g.join(", ")}</span> : null}
                    </label>
                  </li>
                );
              })}
            </ul>
            {noPhoto ? (
              <p className="text-[13px] text-muted">
                {say("Without a photo its place stays empty on the card. ", "ছবি না থাকলে কার্ডে ছবির জায়গা ফাঁকা থাকবে। ")}
                <Link href="/students/photos" className={btn.link}>
                  {say("Upload photos", "ছবি আপলোড")}
                </Link>
              </p>
            ) : null}
          </section>
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-1 rounded-2xl border border-line bg-card p-4">
              <h2 className="font-semibold" id="card-sides">
                {say("Which sides", "কোন কোন দিক")}
              </h2>
              <div role="radiogroup" aria-labelledby="card-sides">
                {SIDES.map((k) => (
                  <label key={k} className="flex min-h-11 items-start gap-2.5 border-t border-line py-2 text-sm first:border-0">
                    <input type="radio" name="sides" value={k} checked={sides === k} onChange={() => setSides(k)} className="mt-1" />
                    {sideText(k)}
                  </label>
                ))}
              </div>
            </section>
            <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
              <h2 className="font-semibold">{say("Print", "প্রিন্ট")}</h2>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={btn.primary} disabled={!chosen.length} onClick={() => window.print()}>
                  {say(`Print ${n} ${plural(n, "card", "cards")}`, `${n}টা কার্ড প্রিন্ট করুন`)}
                </button>
                <span className="text-[14px] text-muted">{say(`${pages} ${plural(pages, "page", "pages")}`, `${pages} পাতা`)}</span>
              </div>
              <p className="text-[13px] text-muted">
                {sides === "duplex"
                  ? say("Printing on both sides: choose “Both sides, flip on long edge” in the printer. The backs are in reverse order so that each falls exactly behind its front. Keep the scale at “100%” (Actual size).", "দুই পাশে প্রিন্ট: প্রিন্টারে “দুই পাশে, লম্বা দিকে উল্টানো” বেছে নিন। পেছনের পাতায় কার্ডগুলো উল্টো ক্রমে থাকে, যাতে প্রতিটা পেছন তার সামনের ঠিক পেছনে পড়ে। প্রিন্টারের মাপ “১০০%” (Actual size) রাখুন।")
                  : say("Keep the printer's scale at “100%” (Actual size), or the cards will come out too large or small.", "প্রিন্টারের মাপ “১০০%” (Actual size) রাখুন, নইলে কার্ড ছোট-বড় হবে।")}
              </p>
            </section>
            {design.style === "college" ? (
              <Download cards={chosen} design={design} institution={institution} signature={signature} sides={sides} />
            ) : (
              <Notice tone="warn">
                {say("Files for Illustrator are made from “The college's card”. ", "Illustrator-এর ফাইল নামানো যায় “কলেজের কার্ড” নকশা থেকে। ")}
                <Link href="/id-cards/design" className={btn.link}>
                  {say("Change the design", "নকশা বদলান")}
                </Link>
              </Notice>
            )}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-4 overflow-x-auto print:mt-0 print:block print:overflow-visible">
        {paper.map((page, i) => (
          <Sheet key={i} first={i === 0} page={page} design={design} institution={institution} signature={signature} />
        ))}
      </div>
    </>
  );
}
