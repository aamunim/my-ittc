"use client";

import { useActionState, useState } from "react";
import { InstitutionHeader } from "@/components/institution-header";
import { SubmitButton } from "@/components/submit-button";
import { Field, Notice, btn, inputClass } from "@/components/ui";
import { INSTITUTION_LIMITS, type Institution, LOGO_MAX_BYTES, LOGO_TYPES, isLogoDataUrl } from "@/lib/institution";
import { type InstitutionState, saveInstitution } from "./actions";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

type Text = Omit<Institution, "logo">;
const blank = (v: string | null) => v ?? "";

export function InstitutionForm({ initial }: { initial: Institution }) {
  const [state, formAction] = useActionState<InstitutionState, FormData>(saveInstitution, undefined);
  const [text, setText] = useState<Record<keyof Text, string>>({
    name_bn: initial.name_bn,
    name_en: blank(initial.name_en),
    address: blank(initial.address),
    phone: blank(initial.phone),
    web: blank(initial.web),
    receipt_footer: blank(initial.receipt_footer),
  });
  const [logo, setLogo] = useState(initial.logo ?? "");
  const [logoError, setLogoError] = useState<string>();
  const e = state?.errors ?? {};

  const input = (k: keyof Text, label: string, hint?: string) => (
    <Field label={label} hint={hint} error={e[k]}>
      <input
        name={k}
        value={text[k]}
        maxLength={INSTITUTION_LIMITS[k]}
        onChange={(ev) => setText({ ...text, [k]: ev.target.value })}
        className={inputClass}
      />
    </Field>
  );

  function pickLogo(file: File | undefined) {
    setLogoError(undefined);
    if (!file) return;
    if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return setLogoError(say("Give a PNG, JPG or SVG file.", "PNG, JPG বা SVG ফাইল দিন।"));
    if (file.size > LOGO_MAX_BYTES) return setLogoError(say("The file is over 200 KB. Make it smaller.", "ফাইল ২০০ KB-এর বেশি। ছোট করে দিন।"));
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? "");
      if (isLogoDataUrl(url)) setLogo(url);
      else setLogoError(say("This file could not be read.", "এই ফাইল পড়া গেল না।"));
    };
    reader.readAsDataURL(file);
  }

  const preview: Institution = {
    name_bn: text.name_bn.trim() || say("The college's name", "প্রতিষ্ঠানের নাম"),
    name_en: text.name_en.trim() || null,
    address: text.address.trim() || null,
    phone: text.phone.trim() || null,
    web: text.web.trim() || null,
    receipt_footer: text.receipt_footer.trim() || null,
    logo: logo || null,
  };

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <div className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {input("name_bn", say("Name (Bangla)", "নাম (বাংলা)"))}
          {input("name_en", say("Name (English)", "নাম (ইংরেজি)"), say("You can leave it empty", "না দিলেও চলে"))}
        </div>
        {input("address", say("Address", "ঠিকানা"))}
        <div className="grid gap-3 sm:grid-cols-2">
          {input("phone", say("Phone", "ফোন"))}
          {input("web", say("Website", "ওয়েবসাইট"))}
        </div>
        <Field label={say("Logo", "লোগো")} hint={say("PNG, JPG or SVG, up to 200 KB. A square picture looks best.", "PNG, JPG বা SVG, ২০০ KB পর্যন্ত। চারকোনা ছবি ভালো দেখায়।")} error={logoError ?? e.logo}>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept={LOGO_TYPES.join(",")}
              onChange={(ev) => pickLogo(ev.target.files?.[0])}
              className="text-sm text-ink file:mr-3 file:h-9 file:rounded-lg file:border file:border-field file:bg-card file:px-3"
            />
            {logo ? (
              <button type="button" className={btn.link} onClick={() => setLogo("")}>
                {say("Remove the logo", "লোগো সরান")}
              </button>
            ) : null}
          </div>
        </Field>
        <input type="hidden" name="logo" value={logo} />
        {input("receipt_footer", say("Text at the foot of receipts", "রসিদের নিচের লেখা"), say("For example: Fees are not refundable. You can leave it empty.", "যেমন: টাকা ফেরতযোগ্য নয়। না দিলেও চলে।"))}
        {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
        {state?.saved ? <SuccessNotice>{say("Saved. All receipts, old and new, now show this.", "সেভ হয়েছে। নতুন-পুরোনো সব রসিদে এখন এটাই দেখাবে।")}</SuccessNotice> : null}
        <div>
          <SubmitButton>{say("Save", "সেভ করুন")}</SubmitButton>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{say("How it looks on a receipt", "রসিদে যেমন দেখাবে")}</span>
        <div className="rounded-md border border-dashed border-line bg-white p-4 text-[14px] text-black">
          <InstitutionHeader institution={preview} />
          <div className="mt-2 text-center text-[13px] text-neutral-600">টাকা জমার রসিদ</div>
          <div className="mt-3 h-16 rounded bg-neutral-100" aria-hidden />
          {preview.receipt_footer ? <p className="mt-3 border-t border-neutral-300 pt-1 text-center text-[11px] text-neutral-600">{preview.receipt_footer}</p> : null}
        </div>
      </div>
    </form>
  );
}
