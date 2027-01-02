"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { SuccessNotice } from "@/components/toast";
import { Badge, Card, Notice, inputClass } from "@/components/ui";
import { taka } from "@/lib/format";
import { say } from "@/lib/say";
import { type ServiceState, saveService } from "./service-actions";

type Row = { id: string; name_bn: string; name_en: string; price: number; sort_order: number; active: boolean };

export function ServiceRow({ row, editable }: { row?: Row; editable: boolean }) {
  const [state, formAction] = useActionState<ServiceState, FormData>(saveService, undefined);
  if (!editable && row)
    return (
      <Card className="flex items-center justify-between gap-3 p-4">
        <span>
          {say(row.name_en, row.name_bn)} {row.active ? null : <Badge>{say("Off", "বন্ধ")}</Badge>}
        </span>
        <b>{taka(row.price)}</b>
      </Card>
    );
  const label = "flex flex-col gap-1 text-[13px] text-muted";
  return (
    <Card className={`p-4 ${row && !row.active ? "opacity-75" : ""} ${row ? "" : "border-dashed"}`}>
      {/* React resets a form after its action; what was typed or ticked stays instead. */}
      <form action={formAction} onReset={(ev) => ev.preventDefault()} className="flex flex-col gap-3">
        {row ? <input type="hidden" name="id" value={row.id} /> : <h3 className="font-semibold">{say("Add a service", "নতুন সেবা যোগ করুন")}</h3>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1.4fr_1.4fr_8rem_6rem_auto_auto] lg:items-end">
          <label className={`${label} max-lg:col-span-2`}>
            {say("Name in Bangla (printed on the receipt)", "বাংলায় নাম (রসিদে ছাপবে)")}
            <input name="name_bn" required maxLength={80} defaultValue={row?.name_bn} className={inputClass} />
          </label>
          <label className={`${label} max-lg:col-span-2`}>
            {say("Name in English", "ইংরেজিতে নাম")}
            <input name="name_en" maxLength={80} defaultValue={row?.name_en} className={inputClass} />
          </label>
          <label className={label}>
            {say("Price (৳)", "দাম (৳)")}
            <input name="price" required inputMode="decimal" defaultValue={row ? String(row.price) : ""} className={inputClass} />
          </label>
          <label className={label}>
            {say("Order", "ক্রম")}
            <input name="sort_order" inputMode="numeric" maxLength={4} defaultValue={row?.sort_order ?? ""} className={inputClass} />
          </label>
          <label className="flex h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={row?.active ?? true} className="size-4 accent-accent" />
            {say("On", "চালু")}
          </label>
          <SubmitButton>{row ? say("Save", "সেভ করুন") : say("Add", "যোগ করুন")}</SubmitButton>
        </div>
        {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
        {state?.saved ? <SuccessNotice>{say("Saved.", "সেভ হয়েছে।")}</SuccessNotice> : null}
      </form>
    </Card>
  );
}
