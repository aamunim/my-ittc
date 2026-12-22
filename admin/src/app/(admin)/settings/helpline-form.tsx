"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Card, Notice } from "@/components/ui";
import type { Helpline } from "@/lib/helpline";
import { type HelplineState, deleteHelpline, saveHelpline } from "./helpline-actions";

const INPUT = "rounded-lg border border-line bg-transparent px-3 py-2";

function Result({ state }: { state: HelplineState }) {
  if (state?.message) return <Notice tone="bad">{state.message}</Notice>;
  return state?.saved ? <SuccessNotice>সেভ হয়েছে।</SuccessNotice> : null;
}

function Row({ row }: { row?: Helpline }) {
  const [saved, save] = useActionState<HelplineState, FormData>(saveHelpline, undefined);
  const [removed, remove] = useActionState<HelplineState, FormData>(deleteHelpline, undefined);
  return (
    <Card className="flex flex-col gap-3 p-4 text-sm">
      <form action={save} className="flex flex-col gap-3">
        {row ? <input type="hidden" name="id" value={row.id} /> : null}
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_6rem]">
          <label className="flex flex-col gap-1">
            পদবি
            <input name="title" required maxLength={40} defaultValue={row?.title} list="helpline-titles" className={INPUT} />
          </label>
          <label className="flex flex-col gap-1">
            নাম (ঐচ্ছিক)
            <input name="name" maxLength={60} defaultValue={row?.name ?? ""} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1">
            ফোন নম্বর
            <input name="phone" required inputMode="tel" maxLength={20} defaultValue={row?.phone} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1">
            ক্রম
            <input name="sort_order" inputMode="numeric" maxLength={3} defaultValue={row?.sort_order ?? 0} className={INPUT} />
          </label>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={row?.active ?? true} /> অ্যাপে দেখাবে
        </label>
        <Result state={saved} />
        <div>
          <SubmitButton>{row ? "সেভ করুন" : "যোগ করুন"}</SubmitButton>
        </div>
      </form>
      {row ? (
        <form action={remove} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={row.id} />
          <Result state={removed} />
          <button type="submit" className="self-start text-[13px] text-bad underline">
            মুছে ফেলুন
          </button>
        </form>
      ) : null}
    </Card>
  );
}

export function HelplineSettings({ rows }: { rows: Helpline[] }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="mt-2 font-semibold">অ্যাপের হেল্পলাইন নম্বর</h3>
      <p className="text-sm text-muted">
        অ্যাপের ড্যাশবোর্ডের ভাসমান Helpline বোতামে এই নম্বরগুলো দেখা যায় (শুধু লগইন করা ছাত্রদের)। অ্যাপ ইংরেজিতে, তাই পদবি
        ইংরেজিতে লিখলে ভালো। নম্বর না থাকলে বোতামটি দেখায় না।
      </p>
      <datalist id="helpline-titles">
        {["Principal", "Registrar", "Accounts office", "Developer"].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {rows.map((row) => (
        <Row key={row.id} row={row} />
      ))}
      {/* A new form after each addition. */}
      <Row key={`new-${rows.length}`} />
    </div>
  );
}
