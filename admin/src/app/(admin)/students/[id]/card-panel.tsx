"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { Notice, btn, inputClass } from "@/components/ui";
import { bnDate, bnNumber } from "@/lib/format";
import { CARD_REVOKE_REASONS, type CardRevokeReason } from "@/lib/scan-types";
import type { CardFormState } from "./card-actions";
import { SuccessNotice } from "@/components/toast";

export type CardRow = {
  serial: number;
  issuedAt: string;
  issuedBy: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  reason: CardRevokeReason | null;
  note: string | null;
};

type Action = (prev: CardFormState, formData: FormData) => Promise<CardFormState>;

/** The student's ID cards: the live one, the cancelled ones, and revoking. */
export function CardPanel({ studentId, cards, action }: { studentId: string; cards: CardRow[]; action: Action | null }) {
  const [state, formAction, busy] = useActionState<CardFormState, FormData>(action ?? (async () => undefined), undefined);
  const [open, setOpen] = useState(false);
  const live = cards.find((c) => !c.revokedAt) ?? null;
  const old = cards.filter((c) => c.revokedAt);
  const e = state?.errors ?? {};

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className={`flex items-center gap-4 rounded-[20px] border p-4 ${live ? "border-ok/30 bg-ok-soft/50" : "border-line bg-card"}`}>
        <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${live ? "bg-ok text-white" : "bg-page text-muted"}`}>
          <Icon name="card" className="size-7" />
        </span>
        <div className="min-w-0">
          {live ? (
            <>
              <div className="text-[16px] font-bold">চালু কার্ড নং {bnNumber(live.serial)}</div>
              <div className="text-[13px] text-muted">
                প্রিন্ট {bnDate(live.issuedAt)}
                {live.issuedBy ? ` · ${live.issuedBy}` : ""}
              </div>
              <div className="mt-1 text-[12.5px] text-ok">স্ক্যান করলে &ldquo;বৈধ কার্ড&rdquo; দেখাবে</div>
            </>
          ) : (
            <>
              <div className="text-[16px] font-bold">QR কার্ড এখনো প্রিন্ট হয়নি</div>
              <div className="text-[13px] text-muted">আইডি কার্ড প্রিন্ট করলেই নিরাপদ QR সহ কার্ড তৈরি হবে।</div>
            </>
          )}
        </div>
      </div>

      <div className="rounded-[20px] border border-line bg-card p-4">
        {state?.done ? <SuccessNotice>{state.done}</SuccessNotice> : null}
        {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
        {action ? (
          live && !open ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setOpen(true)} className={`${btn.secondary} text-bad`}>
                কার্ড হারিয়েছে / বাতিল করুন
              </button>
              <Link href={`/id-cards?student=${studentId}`} className={btn.secondary}>
                একই কার্ড আবার প্রিন্ট
              </Link>
            </div>
          ) : live ? (
            <form action={formAction} className="flex flex-col gap-3">
              <fieldset>
                <legend className="mb-1.5 text-[14px] font-medium">কেন বাতিল</legend>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {(Object.keys(CARD_REVOKE_REASONS) as CardRevokeReason[]).map((r) => (
                    <label
                      key={r}
                      className="flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px] has-checked:border-accent has-checked:bg-accent-soft"
                    >
                      <input
                        type="radio"
                        name="reason"
                        value={r}
                        defaultChecked={(state?.values?.reason ?? "lost") === r}
                        className="accent-(--color-accent)"
                      />
                      {CARD_REVOKE_REASONS[r]}
                    </label>
                  ))}
                </div>
                {e.reason ? <p className="mt-1 text-[13px] text-bad">{e.reason}</p> : null}
              </fieldset>
              <label className="flex flex-col gap-1 text-[14px]">
                <span className="text-muted">নোট (ঐচ্ছিক)</span>
                <input name="note" defaultValue={state?.values?.note ?? ""} maxLength={200} className={inputClass} />
                {e.note ? <span className="text-[13px] text-bad">{e.note}</span> : null}
              </label>
              <p className="text-[13px] text-muted">
                বাতিলের পর পুরনো কার্ড স্ক্যান করলে লাল সতর্কতা আসবে। নতুন কার্ডে নতুন QR আর পরের নম্বর বসবে।
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="submit" name="then" value="print" disabled={busy} className={btn.primary}>
                  বাতিল করে নতুন কার্ড প্রিন্ট
                </button>
                <button type="submit" name="then" value="stay" disabled={busy} className={`${btn.secondary} text-bad`}>
                  শুধু বাতিল
                </button>
                <button type="button" onClick={() => setOpen(false)} className={btn.secondary}>
                  থাক
                </button>
              </div>
            </form>
          ) : (
            <Link href={`/id-cards?student=${studentId}`} className={btn.primary}>
              QR সহ কার্ড প্রিন্ট করুন
            </Link>
          )
        ) : (
          <p className="text-[13.5px] text-muted">কার্ড বাতিল বা প্রিন্ট করতে পারেন হিসাব বা সুপার অ্যাডমিন।</p>
        )}

        {old.length ? (
          <div className="mt-3 border-t border-dashed border-line pt-2.5">
            <h3 className="text-[13px] font-semibold text-muted">বাতিল কার্ড</h3>
            <ul className="mt-1 flex flex-col gap-1 text-[13.5px]">
              {old.map((c) => (
                <li key={c.serial} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="rounded-full bg-bad-soft px-2 text-[12px] font-semibold text-bad">নং {bnNumber(c.serial)}</span>
                  <span>
                    {c.reason ? CARD_REVOKE_REASONS[c.reason] : "বাতিল"}
                    {c.note ? `: ${c.note}` : ""}
                  </span>
                  <span className="text-[12.5px] text-muted">
                    {bnDate(c.revokedAt)}
                    {c.revokedBy ? ` · ${c.revokedBy}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
