"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Notice, inputClass } from "@/components/ui";
import { DENOMINATIONS, notesTotal, parseCount, parseLoose, verdict } from "@/lib/cash-close";
import { bnNumber, taka } from "@/lib/format";
import { type CloseState, closeCash } from "./actions";
import { SuccessNotice } from "@/components/toast";
import { plural, say } from "@/lib/say";

type Today = { cashIn: number; cashOut: number; receipts: number };

export function CloseForm({ today, start }: { today: Today; start: Record<string, string> }) {
  const [state, action] = useActionState<CloseState, FormData>(closeCash, undefined);
  const v = state?.values ?? start;
  const e = state?.errors ?? {};
  const [vals, setVals] = useState<Record<string, string>>(v);
  const set = (k: string, x: string) => setVals((p) => ({ ...p, [k]: x }));

  const opening = parseLoose(vals.opening ?? "") ?? 0;
  const counts = Object.fromEntries(DENOMINATIONS.map((d) => [`${d}`, parseCount(vals[`n${d}`] ?? "") ?? 0]));
  const counted = notesTotal({ ...counts, loose: parseLoose(vals.loose ?? "") ?? 0 });
  const expected = Math.round((opening + today.cashIn - today.cashOut) * 100) / 100;
  const result = verdict(counted, expected);

  return (
    <form action={action} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="rounded-[20px] border border-line bg-card p-5">
        <h2 className="text-[16px] font-semibold">{say("Count the notes in the drawer", "ড্রয়ারের নোট গুনুন")}</h2>
        <p className="mb-3 text-[13px] text-muted">{say("Enter how many of each note there are. Enter coins and torn notes together as an amount.", "প্রতিটা নোট কয়টা আছে লিখুন। খুচরা বা ছেঁড়া নোট একসাথে টাকায় লিখুন।")}</p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {DENOMINATIONS.map((d) => {
            const k = `n${d}`;
            const n = parseCount(vals[k] ?? "") ?? 0;
            return (
              <label key={d} className={`rounded-2xl border px-3 py-2 ${e[k] ? "border-bad" : n > 0 ? "border-accent bg-accent-soft" : "border-line"}`}>
                <span className="flex items-baseline justify-between text-[13px]">
                  <b className="text-[15px]">{taka(d)}</b>
                  <span className="text-muted">×</span>
                </span>
                <input
                  name={k}
                  value={vals[k] ?? ""}
                  onChange={(ev) => set(k, ev.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={say("0", "০")}
                  aria-label={say(`How many ${taka(d)} notes`, `${taka(d)} নোট কয়টা`)}
                  className="w-full bg-transparent text-lg font-bold"
                  style={{ outline: "none" }}
                />
                <span className="text-[12px] text-muted">{n > 0 ? `= ${taka(n * d)}` : e[k] ?? " "}</span>
              </label>
            );
          })}
          <label className={`rounded-2xl border px-3 py-2 ${e.loose ? "border-bad" : "border-line"}`}>
            <span className="text-[13px] font-semibold">{say("Coins (amount)", "খুচরা (টাকায়)")}</span>
            <input
              name="loose"
              value={vals.loose ?? ""}
              onChange={(ev) => set("loose", ev.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder={say("0", "০")}
              className="w-full bg-transparent text-lg font-bold"
              style={{ outline: "none" }}
            />
            <span className="text-[12px] text-muted">{e.loose ?? " "}</span>
          </label>
          <div className="rounded-2xl bg-nav px-3 py-2 text-white">
            <span className="text-[13px] text-nav-muted">{say("Total counted", "গোনা মোট")}</span>
            <b className="block text-xl">{taka(counted)}</b>
          </div>
        </div>
      </section>

      <section className="rounded-[20px] border border-line bg-card p-5 lg:sticky lg:top-5">
        <h2 className="text-[16px] font-semibold">{say("Compare", "মিলিয়ে দেখুন")}</h2>
        <dl className="mt-2 text-[14.5px]">
          <label className="flex items-center justify-between gap-3 border-b border-dashed border-line py-2">
            <span>{say("In the drawer in the morning", "সকালে ড্রয়ারে ছিল")}</span>
            <input
              name="opening"
              value={vals.opening ?? ""}
              onChange={(ev) => set("opening", ev.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder={say("0", "০")}
              className={`${inputClass.replace("w-full", "")} h-9 w-32 shrink-0 text-right ${e.opening ? "border-bad" : ""}`}
            />
          </label>
          {e.opening ? <p className="text-[13px] text-bad">{e.opening}</p> : null}
          <Row label={say(`Cash taken today (${bnNumber(today.receipts)} ${plural(bnNumber(today.receipts), "receipt", "receipts")})`, `আজ নগদ নেওয়া (${bnNumber(today.receipts)}টি রসিদ)`)} value={`+ ${taka(today.cashIn)}`} />
          <Row label={say("Cash refunded", "নগদ ফেরত দেওয়া")} value={`− ${taka(today.cashOut)}`} />
          <Row label={say("Should be", "থাকার কথা")} value={taka(expected)} strong />
          <Row label={say("Counted", "গোনা হয়েছে")} value={taka(counted)} strong />
        </dl>
        <div
          aria-live="polite"
          className={`mt-3 rounded-2xl px-4 py-3 text-center ${
            result.tone === "ok" ? "bg-ok-soft text-ok" : result.tone === "short" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"
          }`}
        >
          <div className="text-[13px]">{say("Difference", "পার্থক্য")}</div>
          <div className="text-2xl font-bold">
            {result.tone === "ok" ? say("It matches ✓", "মিলে গেছে ✓") : `${taka(result.amount)} ${result.tone === "short" ? say("less", "কম") : say("more", "বেশি")}`}
          </div>
        </div>
        <label className="mt-3 flex flex-col gap-1 text-sm">
          <span className="text-muted">{say(`Note ${result.tone === "ok" ? "(optional)" : "(why it does not match, if you know)"}`, `নোট ${result.tone === "ok" ? "(ঐচ্ছিক)" : "(কেন মেলেনি, জানা থাকলে)"}`)}</span>
          <input name="note" value={vals.note ?? ""} onChange={(ev) => set("note", ev.target.value)} maxLength={300} className={inputClass} />
        </label>
        {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
        {state?.saved ? <SuccessNotice>{say("Sent. If you send again today, the new one takes its place.", "জমা হয়েছে। আজ আবার জমা দিলে আগেরটার জায়গায় নতুনটা বসবে।")}</SuccessNotice> : null}
        <SubmitButton className="mt-3 flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-[16px] font-bold text-white hover:bg-accent-dark disabled:opacity-60">
          {say("Send the closing", "ক্যাশ মেলানো জমা দিন")}
        </SubmitButton>
        <p className="mt-2 text-[12px] text-muted">{say("Accounts and the super admin will see it. The server works out again what the cash should be.", "জমা দিলে হিসাব আর সুপার অ্যাডমিন দেখতে পাবেন। থাকার কথা অঙ্কটা সার্ভার আবার হিসাব করে রাখে।")}</p>
      </section>
    </form>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-b border-dashed border-line py-2">
      <dt>{label}</dt>
      <dd className={strong ? "font-bold" : ""}>{value}</dd>
    </div>
  );
}
