"use client";

import { useActionState, useState } from "react";
import { ReceiptThumb, SAMPLE_RECEIPT as SAMPLE } from "@/components/receipt-presets";
import { ReceiptView } from "@/components/receipt-view";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import type { Institution } from "@/lib/institution";
import {
  LIMITS,
  PAGE_MARGIN,
  PAGE_SIZE,
  PAPERS,
  type Paper,
  RECEIPT_PRESETS,
  applyReceiptLook,
  hasReceiptLook,
  type ReceiptTemplate,
  SHOW,
  SIZES,
  type ShowKey,
  type Size,
  THERMAL_CUTS,
  type ThermalCut,
  WHERE,
  type Where,
  COPY_NAMES,
  copiesOf,
} from "@/lib/receipt-template";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";
import { type TemplateState, saveTemplate } from "../actions";

export function TemplateEditor({
  templateId,
  initial,
  courses,
  institution,
  sampleQr,
}: {
  templateId: string | null;
  initial: { name: string; course_id: string; is_default: boolean; config: ReceiptTemplate };
  courses: { id: string; name: string }[];
  institution: Institution;
  sampleQr: string;
}) {
  const [state, formAction] = useActionState<TemplateState, FormData>(saveTemplate.bind(null, templateId), undefined);
  const [t, setT] = useState<ReceiptTemplate>(initial.config);
  const key = useResponseKey(state);
  const [name, setName] = useState(initial.name);
  const [isDefault, setIsDefault] = useState(initial.is_default);
  const [course, setCourse] = useState(initial.course_id);
  const [refund, setRefund] = useState(false);
  const e = state?.errors ?? {};
  const set = <K extends keyof ReceiptTemplate>(k: K, v: ReceiptTemplate[K]) => setT({ ...t, [k]: v });
  const copies = copiesOf(t);
  const two = copies.length === 2;
  const setWhere = (k: ShowKey, w: Where) => {
    const where = { ...t.where };
    if (w === "both") delete where[k];
    else where[k] = w;
    set("where", where);
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 print:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{say("Ready designs", "তৈরি নকশা")}</h2>
          <span className="text-[13px] text-muted">{say("Click one to use it; the title and the text by the signature stay as they are.", "একটায় ক্লিক করলেই বসবে; শিরোনাম আর স্বাক্ষরের লেখা যেমন আছে থাকবে।")}</span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1">
          {RECEIPT_PRESETS.map((p) => {
            const on = hasReceiptLook(t, p.config);
            const look = applyReceiptLook(t, p.config);
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={on}
                onClick={() => setT(look)}
                className={`flex w-52 shrink-0 flex-col gap-2 rounded-2xl border bg-card p-2.5 text-left hover:border-accent ${on ? "border-accent ring-2 ring-accent/30" : "border-line"}`}
              >
                <ReceiptThumb template={look} institution={institution} qr={sampleQr} />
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
        <style>{`@media print { @page { size: ${PAGE_SIZE[t.paper]}; margin: ${PAGE_MARGIN[t.paper]}; } }`}</style>
        <form key={key} action={formAction} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 print:hidden">
          <Field label={say("Name of the design", "নকশার নাম")} error={e.name}>
            <input name="name" value={name} onChange={(ev) => setName(ev.target.value)} maxLength={80} placeholder={say("For example: Plain receipt", "যেমন: সাধারণ রসিদ")} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={say("Paper", "কাগজ")} error={e.paper}>
              <select name="paper" value={t.paper} onChange={(ev) => set("paper", ev.target.value as Paper)} className={inputClass}>
                {Object.entries(PAPERS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={say("Size of the text", "লেখার আকার")} error={e.size}>
              <select
                name="size"
                value={t.size}
                onChange={(ev) => set("size", ev.target.value as Size)}
                className={inputClass}
                disabled={t.paper === "thermal80"}
              >
                {Object.entries(SIZES).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              {t.paper === "thermal80" ? <input type="hidden" name="size" value={t.size} /> : null}
            </Field>
          </div>
          {t.paper === "thermal80" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={say("How many copies", "কয় কপি")}>
                <select name="copies" value={t.copies} onChange={(ev) => set("copies", ev.target.value === "2" ? 2 : 1)} className={inputClass}>
                  <option value="1">{say("1 (student copy only)", "১টি (শুধু স্টুডেন্ট কপি)")}</option>
                  <option value="2">{say("2 (office + student copy)", "২টি (অফিস + স্টুডেন্ট কপি)")}</option>
                </select>
              </Field>
              {t.copies === 2 ? (
                <Field label={say("Between the two copies", "দুই কপির মাঝে")}>
                  <select name="thermal_cut" value={t.thermal_cut} onChange={(ev) => set("thermal_cut", ev.target.value as ThermalCut)} className={inputClass}>
                    {Object.entries(THERMAL_CUTS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </div>
          ) : null}
          {t.paper !== "thermal80" ? <input type="hidden" name="copies" value={t.copies} /> : null}
          {t.paper !== "thermal80" || t.copies !== 2 ? <input type="hidden" name="thermal_cut" value={t.thermal_cut} /> : null}
          {two ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="swap" checked={t.swap} onChange={(ev) => set("swap", ev.target.checked)} />
              {say(`Swap the copies (now ${t.paper === "a4l" ? "on the left" : "first"} ${COPY_NAMES[copies[0]]})`, `কপির জায়গা বদলান (এখন ${t.paper === "a4l" ? "বাঁয়ে" : "প্রথমে"} ${COPY_NAMES[copies[0]]})`)}
            </label>
          ) : (
            <input type="hidden" name="swap" value={t.swap ? "on" : ""} />
          )}
          <Field label={say("Title (payment)", "শিরোনাম (জমা)")} error={e.title}>
            <input
              name="title"
              value={t.title}
              maxLength={LIMITS.title}
              onChange={(ev) => set("title", ev.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={say("Title (refund)", "শিরোনাম (ফেরত)")} error={e.refund_title}>
            <input
              name="refund_title"
              value={t.refund_title}
              maxLength={LIMITS.title}
              onChange={(ev) => set("refund_title", ev.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={say("Colour", "রং")} error={e.color}>
            <input
              type="color"
              name="color"
              value={t.color}
              onChange={(ev) => set("color", ev.target.value)}
              className="h-9 w-16 rounded border border-field"
            />
          </Field>
          <fieldset className="flex flex-col gap-1 border-t border-line pt-3 text-sm">
            <legend className="mb-1 font-medium">{say("What to show", "কী কী থাকবে")}</legend>
            {two ? <span className="text-[12.5px] text-muted">{say("To make the two copies different, choose from the box beside each.", "দুই কপিতে আলাদা কিছু চাইলে পাশের ঘর থেকে বাছুন।")}</span> : null}
            {(Object.keys(SHOW) as ShowKey[]).map((k) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="show"
                    value={k}
                    checked={t.show[k]}
                    onChange={(ev) => set("show", { ...t.show, [k]: ev.target.checked })}
                  />
                  {SHOW[k]}
                </label>
                {two && t.show[k] ? (
                  <select
                    aria-label={say(`${SHOW[k]}: on which copy`, `${SHOW[k]}: কোন কপিতে`)}
                    name={`where_${k}`}
                    value={t.where[k] ?? "both"}
                    onChange={(ev) => setWhere(k, ev.target.value as Where)}
                    className="h-8 rounded-md border border-field bg-card px-1.5 text-[12.5px]"
                  >
                    {Object.entries(WHERE).map(([w, label]) => (
                      <option key={w} value={w}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : t.where[k] ? (
                  <input type="hidden" name={`where_${k}`} value={t.where[k]} />
                ) : null}
              </div>
            ))}
            {t.show.signature ? (
              <Field label={say("Text under the signature", "স্বাক্ষরের নিচের লেখা")} error={e.signature_label}>
                <input
                  name="signature_label"
                  value={t.signature_label}
                  maxLength={LIMITS.signature_label}
                  onChange={(ev) => set("signature_label", ev.target.value)}
                  className={inputClass}
                />
              </Field>
            ) : (
              <input type="hidden" name="signature_label" value={t.signature_label} />
            )}
          </fieldset>
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <Field label={say("For which course", "কোন কোর্সের জন্য")}>
              <select name="course_id" value={course} onChange={(ev) => setCourse(ev.target.value)} className={inputClass}>
                <option value="">{say("All courses", "সব কোর্স")}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            {course === "" ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="is_default" checked={isDefault} onChange={(ev) => setIsDefault(ev.target.checked)} />
                {say("Default design (for courses that do not have their own)", "ডিফল্ট নকশা (যে কোর্সের নিজস্ব নকশা নেই, তাদের রসিদ এতে কাটা হবে)")}
              </label>
            ) : (
              <p className="text-[13px] text-muted">{say("Receipts of this course's students will use this design.", "এই কোর্সের ছাত্রদের রসিদ এই নকশায় কাটা হবে।")}</p>
            )}
          </div>
          {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
          <div className="flex flex-wrap gap-2">
            <SubmitButton>{templateId ? say("Save as a new version", "নতুন সংস্করণ হিসেবে সেভ") : say("Save", "সেভ করুন")}</SubmitButton>
            <button type="button" className={btn.secondary} onClick={() => window.print()}>
              {say("Test print", "পরীক্ষার প্রিন্ট")}
            </button>
          </div>
        </form>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3 text-sm print:hidden">
            <span className="font-medium">{say("Sample", "নমুনা")}</span>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={refund} onChange={(ev) => setRefund(ev.target.checked)} />
              {say("See a refund receipt", "ফেরতের রসিদ দেখুন")}
            </label>
          </div>
          <ReceiptView template={t} institution={institution} qr={sampleQr} data={{ ...SAMPLE, kind: refund ? "refund" : "payment" }} />
        </div>
      </div>
    </div>
  );
}
