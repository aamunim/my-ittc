"use client";

import { useActionState, useState } from "react";
import { type CardStudent, IdCardBack, IdCardFront } from "@/components/id-card-view";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { Thumb } from "@/components/thumb";
import {
  CARD_LIMITS,
  CARD_PRESETS,
  CARD_SHOW,
  type CardShowKey,
  type IdCardDesign,
  ORIENTATIONS,
  type Orientation,
  SIGNATURE_MAX_CHARS,
  applyCardLook,
  cardSize,
  hasCardLook,
} from "@/lib/id-card";
import type { Institution } from "@/lib/institution";
import { loadImage, releaseImage } from "@/lib/photo-canvas";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";
import { type DesignState, saveDesign } from "./actions";

const SAMPLE: CardStudent = {
  code: "ITTC-27-0001",
  name: "ছাত্রের নাম",
  course: "কোর্সের নাম",
  batch: "সকাল-১",
  phone: "01XXXXXXXXX",
  blood: "B+",
  guardian_phone: "01XXXXXXXXX",
  photo: null,
};

/** Shrink a signature picture to at most 600 x 200 and keep it as PNG (transparent stays transparent). */
async function signatureDataUrl(file: File): Promise<string> {
  const img = await loadImage(file);
  try {
    const scale = Math.min(1, 600 / img.naturalWidth, 200 / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    if (png.length <= SIGNATURE_MAX_CHARS) return png;
    const jpeg = canvas.toDataURL("image/jpeg", 0.85);
    if (jpeg.length <= SIGNATURE_MAX_CHARS) return jpeg;
    throw new Error("too big");
  } finally {
    releaseImage(img);
  }
}

export function DesignEditor({
  initial,
  signature: initialSignature,
  institution,
  sampleQr,
}: {
  initial: IdCardDesign;
  signature: string | null;
  institution: Institution;
  sampleQr: string;
}) {
  const sample: CardStudent = { ...SAMPLE, qr: sampleQr, serial: 1 };
  const [state, formAction] = useActionState<DesignState, FormData>(saveDesign, undefined);
  const key = useResponseKey(state);
  const [d, setD] = useState<IdCardDesign>(initial);
  const [signature, setSignature] = useState<string | null>(initialSignature);
  const [sigError, setSigError] = useState<string | null>(null);
  const e = state?.errors ?? {};
  const set = <K extends keyof IdCardDesign>(k: K, v: IdCardDesign[K]) => setD({ ...d, [k]: v });

  async function pickSignature(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      setSignature(await signatureDataUrl(file));
      setSigError(null);
    } catch {
      setSigError(say("The picture could not be used. Give a PNG or JPG.", "ছবিটা নেওয়া গেল না। PNG বা JPG দিন।"));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 print:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{say("Ready designs", "তৈরি নকশা")}</h2>
          <span className="text-[13px] text-muted">{say("Click one to use it; the title, rules and signature stay as they are.", "একটায় ক্লিক করলেই বসবে; শিরোনাম, নিয়মাবলি আর সই যেমন আছে থাকবে।")}</span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1">
          {CARD_PRESETS.map((p) => {
            const on = hasCardLook(d, p.look);
            const look = applyCardLook(d, p.look);
            const w = cardSize(look.orientation).w * 3.78;
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={on}
                onClick={() => setD(look)}
                className={`flex w-48 shrink-0 flex-col gap-2 rounded-2xl border bg-card p-2.5 text-left hover:border-accent ${on ? "border-accent ring-2 ring-accent/30" : "border-line"}`}
              >
                <Thumb width={w} scale={look.orientation === "portrait" ? 0.5 : 0.52} height={180}>
                  <IdCardFront design={look} student={sample} institution={institution} />
                </Thumb>
                <span className="px-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    {p.name}
                    {on ? <span className="text-accent">✓</span> : null}
                  </span>
                  <span className="block text-xs text-muted">{p.note}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <style>{"@media print { @page { size: A4; margin: 10mm; } }"}</style>
        <form key={key} action={formAction} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 print:hidden">
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <Field label={say("Direction", "দিক")} error={e.orientation}>
              <select
                name="orientation"
                value={d.orientation}
                onChange={(ev) => set("orientation", ev.target.value as Orientation)}
                className={inputClass}
              >
                {Object.entries(ORIENTATIONS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={say("Colour", "রং")} error={e.color}>
              <input
                type="color"
                name="color"
                value={d.color}
                onChange={(ev) => set("color", ev.target.value)}
                className="h-11 w-16 rounded border border-field"
              />
            </Field>
          </div>
          <Field label={say("Title", "শিরোনাম")} error={e.title}>
            <input
              name="title"
              value={d.title}
              maxLength={CARD_LIMITS.title}
              onChange={(ev) => set("title", ev.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={say("Valid until (not shown if empty)", "মেয়াদ (ফাঁকা রাখলে দেখাবে না)")} hint={say("For example: 31 December 2027", "যেমন: ৩১ ডিসেম্বর ২০২৭")} error={e.valid_until}>
            <input
              name="valid_until"
              value={d.valid_until}
              maxLength={CARD_LIMITS.valid_until}
              onChange={(ev) => set("valid_until", ev.target.value)}
              className={inputClass}
            />
          </Field>
          <fieldset className="flex flex-col gap-1 border-t border-line pt-3 text-sm">
            <legend className="mb-1 font-medium">{say("What to show", "কী কী থাকবে")}</legend>
            {(Object.keys(CARD_SHOW) as CardShowKey[]).map((k) => (
              <label
                key={k}
                className={`flex items-center gap-2 ${!d.show.back && ["rules", "guardian", "address", "signature"].includes(k) ? "opacity-50" : ""}`}
              >
                <input
                  type="checkbox"
                  name="show"
                  value={k}
                  checked={d.show[k]}
                  onChange={(ev) => set("show", { ...d.show, [k]: ev.target.checked })}
                />
                {CARD_SHOW[k]}
              </label>
            ))}
          </fieldset>
          <Field label={say("Rules (one on each line)", "নিয়মাবলি (প্রতি লাইনে একটা)")} error={e.rules}>
            <textarea
              name="rules"
              value={d.rules}
              maxLength={CARD_LIMITS.rules}
              rows={4}
              onChange={(ev) => set("rules", ev.target.value)}
              className={`${inputClass} h-auto py-2`}
            />
          </Field>
          <Field label={say("Text under the signature", "সইয়ের নিচের লেখা")} error={e.signature_label}>
            <input
              name="signature_label"
              value={d.signature_label}
              maxLength={CARD_LIMITS.signature_label}
              onChange={(ev) => set("signature_label", ev.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={say("Picture of the signature", "সইয়ের ছবি")} hint={say("Sign on white paper and take a photo or scan it", "সাদা কাগজে সই করে ছবি তুলুন বা স্ক্যান করুন")} error={e.signature ?? sigError ?? undefined}>
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${btn.secondary} cursor-pointer`}>
                {signature ? say("Change", "বদলান") : say("Choose a picture", "ছবি দিন")}
                <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={pickSignature} />
              </label>
              {signature ? (
                <button type="button" className={`${btn.secondary} text-bad`} onClick={() => setSignature(null)}>
                  {say("Remove", "সরান")}
                </button>
              ) : null}
            </div>
          </Field>
          <input type="hidden" name="signature" value={signature ?? ""} />
          {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
          <div className="flex flex-wrap gap-2">
            <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
            <button type="button" className={btn.secondary} onClick={() => window.print()}>
              {say("Test print", "পরীক্ষার প্রিন্ট")}
            </button>
          </div>
        </form>
        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium print:hidden">{say("Sample (real size)", "নমুনা (আসল মাপে)")}</span>
          <div className="flex flex-wrap items-start gap-6">
            <div className="grid justify-items-center gap-1">
              <div className="shadow-md print:shadow-none print:outline print:outline-dashed print:outline-neutral-400">
                <IdCardFront design={d} student={sample} institution={institution} />
              </div>
              <span className="text-[13px] text-muted print:hidden">{say("Front", "সামনে")}</span>
            </div>
            {d.show.back ? (
              <div className="grid justify-items-center gap-1">
                <div className="shadow-md print:shadow-none print:outline print:outline-dashed print:outline-neutral-400">
                  <IdCardBack design={d} student={sample} institution={institution} signature={signature} />
                </div>
                <span className="text-[13px] text-muted print:hidden">{say("Back", "পেছনে")}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
