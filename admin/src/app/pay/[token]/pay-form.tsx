"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Notice, inputClass } from "@/components/ui";
import { bnDate, taka } from "@/lib/format";
import { GATEWAY_NAMES, type PayInfo, gatewayCharge } from "@/lib/pay";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";
import { type PayState, startOnlinePayment } from "./actions";

const option = "flex cursor-pointer items-start gap-2.5 rounded-xl border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft";

export function PayForm({ token, info }: { token: string; info: PayInfo }) {
  const [state, formAction] = useActionState<PayState, FormData>(startOnlinePayment.bind(null, token), undefined);
  const key = useResponseKey(state);
  const [choice, setChoice] = useState("all");
  const [other, setOther] = useState("");
  const amount =
    choice === "all"
      ? info.payable
      : choice.startsWith("inst:")
        ? Math.min(info.installments.find((i) => `inst:${i.id}` === choice)?.due ?? 0, info.payable)
        : Number(other.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/,/g, "")) || 0;

  const charge = gatewayCharge(amount, info.charge_percent);

  return (
    <form key={key} action={formAction} className="flex flex-col gap-2">
      <label className={option}>
        <input type="radio" name="choice" value="all" checked={choice === "all"} onChange={() => setChoice("all")} className="mt-1" />
        <span>{say(`All ${taka(info.payable)}`, `পুরো ${taka(info.payable)}`)}</span>
      </label>
      {info.installments.length > 1
        ? info.installments.map((i) => (
            <label key={i.id} className={option}>
              <input type="radio" name="choice" value={`inst:${i.id}`} checked={choice === `inst:${i.id}`} onChange={() => setChoice(`inst:${i.id}`)} className="mt-1" />
              <span>
                {say(`${i.label} (by ${bnDate(i.due_on)}) ${taka(Math.min(i.due, info.payable))}`, `${i.label} (${bnDate(i.due_on)} পর্যন্ত) ${taka(Math.min(i.due, info.payable))}`)}
              </span>
            </label>
          ))
        : null}
      {info.partial_allowed ? (
        <label className={option}>
          <input type="radio" name="choice" value="other" checked={choice === "other"} onChange={() => setChoice("other")} className="mt-1" />
          <span className="flex flex-1 flex-col gap-1.5">
            {say("Another amount", "অন্য পরিমাণ")}
            {choice === "other" ? (
              <input name="other" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="৳" className={inputClass} autoFocus />
            ) : null}
          </span>
        </label>
      ) : null}
      {charge > 0 ? (
        <p className="text-[14px] text-muted">
          {say(`You pay the gateway's charge of ${taka(charge)}. In all you will pay `, `গেটওয়ে চার্জ ${taka(charge)} আপনাকে দিতে হবে। মোট কাটবে `)}<b className="text-ink">{taka(amount + charge)}</b>{say(`, and your dues go down by ${taka(amount)}.`, `, বাকি থেকে কমবে ${taka(amount)}।`)}
        </p>
      ) : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      <SubmitButton pendingText={say("Opening the payment page…", "পেমেন্টের পাতা খুলছে…")} className="mt-2 inline-flex h-12 items-center justify-center rounded-xl bg-accent px-4 font-semibold text-white hover:bg-accent-dark disabled:opacity-60">
        {amount > 0 ? say(`Pay ${taka(amount + charge)} →`, `${taka(amount + charge)} দিন →`) : say("Pay →", "দিন →")}
      </SubmitButton>
      <p className="text-center text-[13px] text-muted">{say(`bKash, Nagad, card or bank: on the secure page of ${GATEWAY_NAMES[info.gateway]}`, `বিকাশ, নগদ, কার্ড বা ব্যাংক: ${GATEWAY_NAMES[info.gateway]}-এর নিরাপদ পাতায়`)}</p>
    </form>
  );
}
