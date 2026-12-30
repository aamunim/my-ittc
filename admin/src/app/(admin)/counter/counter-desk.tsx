"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PayLink } from "@/app/(admin)/students/[id]/pay-link";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { Notice, inputClass } from "@/components/ui";
import { METHOD_KEYS, changeDue, clickInstallment, coverage, nextRound, payOrder } from "@/lib/counter";
import { bnNumber, taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { parseAmount } from "@/lib/money";
import { useTypedEarly } from "@/lib/use-typed-early";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import { plural, say } from "@/lib/say";
import type { PaymentState } from "./actions";

export type DeskInstallment = { id: string; label: string; dueOn: string; balance: number; overdue: boolean };

const MAIN_METHODS = ["cash", "bkash", "nagad", "bank"] as const;
const MORE_METHODS = ["rocket", "card", "other"] as const;
const KEY_OF: Record<string, string> = { cash: "F1", bkash: "F2", nagad: "F3", bank: "F4" };

// "After the receipt prints, straight back for the next student", kept per browser.
const NEXT_KEY = "counter-auto-next";
function subscribe(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener(NEXT_KEY, fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener(NEXT_KEY, fn);
  };
}
function useAutoNext(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(NEXT_KEY) === "1",
    () => false,
  );
  const set = (v: boolean) => {
    localStorage.setItem(NEXT_KEY, v ? "1" : "0");
    window.dispatchEvent(new Event(NEXT_KEY));
  };
  return [on, set];
}

function typing(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

// The amount box shows Bangla digits with commas, as the rest of the panel; parseAmount reads both.
const money = (n: number) => (n > 0 ? taka(n).replace("৳", "").trim() : "");

type Props = {
  action: (prev: PaymentState, formData: FormData) => Promise<PaymentState>;
  studentId: string;
  due: number;
  installments: DeskInstallment[];
  /** Chosen on the page that sent us here. */
  firstId?: string;
  moreInstallments: number;
  requestId: string;
  canDiscount: boolean;
  onlineEnabled: boolean;
};

export function CounterDesk(props: Props) {
  const [state, formAction] = useSafeAction<PaymentState>(props.action);
  const key = useResponseKey(state);
  return <Desk key={key} {...props} formAction={formAction} state={state} />;
}

function Desk({
  formAction,
  state,
  studentId,
  due,
  installments,
  firstId,
  moreInstallments,
  requestId,
  canDiscount,
  onlineEnabled,
}: Props & { formAction: (fd: FormData) => void; state: PaymentState }) {
  const router = useRouter();
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  // "Where it goes first": an installment chosen to be paid before older ones, or none.
  const [first, setFirstRaw] = useState(v.installment_id ?? firstId ?? "");
  const firstIdx = installments.findIndex((i) => i.id === first);
  const order = useMemo(() => payOrder(installments.length, firstIdx), [installments.length, firstIdx]);
  // Balances in the order money goes in; tiles stay in date order.
  const balances = useMemo(() => order.map((i) => installments[i].balance), [order, installments]);
  const overdue = installments.filter((i) => i.overdue).reduce((t, i) => t + i.balance, 0);

  const [amount, setAmountRaw] = useState(v.amount ?? money(overdue));
  const [method, setMethodRaw] = useState(v.method ?? "cash");
  const [given, setGiven] = useState("");
  // A changed form is a new request: only an unchanged resend may count as the same one.
  const [rid, setRid] = useState(v.request_id ?? requestId);
  const [autoNext, setAutoNext] = useAutoNext();
  const form = useRef<HTMLFormElement>(null);

  const setAmount = (next: string | ((prev: string) => string)) => {
    setAmountRaw(next);
    setRid(newRequestId());
  };
  const setMethod = (m: string) => {
    setMethodRaw(m);
    setRid(newRequestId());
  };

  const amountBox = useTypedEarly<HTMLInputElement>(amount, setAmount);
  const n = parseAmount(amount);
  const givenAmount = parseAmount(given);
  const tooMuch = n !== null && n > due;
  const coverInOrder = coverage(balances, n);
  const cover = installments.map((_, i) => coverInOrder[order.indexOf(i)]);
  const change = method === "cash" ? changeDue(parseAmount(given), n) : null;
  const paidThrough = coverInOrder.filter((c) => c === "full").length;
  const coveredLabel =
    n === null
      ? ""
      : n === due
        ? say("All dues", "সব বাকি")
        : paidThrough > 0
          ? order.slice(0, paidThrough).map((i) => installments[i].label).join(" + ") + (coverInOrder[paidThrough] === "part" ? say(" and a part", " ও আংশিক") : "")
          : say("Partly paid", "আংশিক");
  const setFirst = (id: string) => {
    setFirstRaw(id);
    setRid(newRequestId());
  };
  const firstBox = useTypedEarly<HTMLSelectElement>(first, setFirst);

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.defaultPrevented) return;
      const m = METHOD_KEYS[ev.key];
      if (m) {
        ev.preventDefault();
        setMethodRaw(m);
        setRid(newRequestId());
      } else if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        form.current?.requestSubmit();
      } else if (!typing(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (/^[1-9]$/.test(ev.key) && Number(ev.key) <= balances.length) {
          const i = Number(ev.key) - 1;
          setAmountRaw((prev) => money(clickInstallment(balances, order.indexOf(i), parseAmount(prev))));
          setRid(newRequestId());
        } else if (ev.key === "Escape") {
          router.push("/counter");
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [balances, order, router]);

  const quick = [
    overdue > 0 && overdue < due ? { label: say("Overdue", "মেয়াদ পার"), value: overdue } : null,
    installments.length > 0 && balances[0] !== overdue && balances[0] < due ? { label: firstIdx >= 0 ? say("Chosen instalments", "বাছাই করা কিস্তি") : say("Next instalment", "পরের কিস্তি"), value: balances[0] } : null,
    { label: say("All dues", "সব বাকি"), value: due },
  ].filter((q) => q !== null);

  return (
    <>
      <section aria-label={say("Instalments", "কিস্তি")} className="rounded-[20px] border border-line bg-card p-4.5 xl:[grid-area:inst]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[15.5px] font-semibold">{say("Instalments", "কিস্তি")}</h2>
            <p className="mb-3 text-[13px] text-muted">{say("Press an instalment to fill in the amount due up to it.", "কিস্তিতে চাপ দিলে টাকার ঘরে সেই পর্যন্ত বাকি বসে যাবে।")}</p>
          </div>
          {installments.length > 1 ? (
            <label className="flex items-center gap-2 text-[13px] text-muted">
              {say("Where it goes", "কোথায় বসবে")}
              <select
                ref={firstBox}
                name="installment_id"
                form="counter-pay"
                value={first}
                onChange={(ev) => setFirst(ev.target.value)}
                className={`h-9 rounded-lg border bg-card px-2 text-[13px] text-ink ${first ? "border-accent" : "border-field"}`}
              >
                <option value="">{say("Oldest dues first", "আগে পুরনো বাকিতে")}</option>
                {installments.map((it) => (
                  <option key={it.id} value={it.id}>
                    {say(`${it.label} first`, `আগে ${it.label}-এ`)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        {e.installment_id ? <p className="mb-2 text-[13px] text-bad">{e.installment_id}</p> : null}
        {installments.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">
            {installments.map((it, i) => {
              const c = cover[i];
              return (
                <button
                  key={it.id}
                  type="button"
                  aria-pressed={c === "full"}
                  onClick={() => setAmount((prev) => money(clickInstallment(balances, order.indexOf(i), parseAmount(prev))))}
                  className={`relative rounded-2xl border-[1.5px] px-3 py-2.5 text-left transition ${
                    c === "full"
                      ? "border-accent bg-accent-soft shadow-[0_0_0_3px_#4f46e522]"
                      : c === "part"
                        ? "border-accent border-dashed"
                        : it.overdue
                          ? "border-warn-line bg-warn-soft hover:border-warn"
                          : "border-line hover:border-accent"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`absolute top-2.5 right-2.5 grid size-5 place-items-center rounded-md border-[1.5px] text-[11px] ${
                      c === "full" ? "border-accent bg-accent text-white" : "border-field bg-card text-muted"
                    }`}
                  >
                    {c === "full" ? "✓" : i < 9 ? bnNumber(i + 1) : ""}
                  </span>
                  <span className={`block pr-6 text-[12.5px] ${it.overdue ? "text-warn" : "text-muted"}`}>
                    {it.label}
                    {it.overdue ? say(" · overdue", " · মেয়াদ পার") : ""}
                    {i === firstIdx ? say(" · this one first", " · আগে এখানে") : ""}
                  </span>
                  <b className="block text-[17px]">{taka(it.balance)}</b>
                  <span className="block text-[12px] text-muted">{c === "part" ? say("Partly covered", "আংশিক যাবে") : it.dueOn}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted">{say("There are dues outside the instalments.", "কিস্তি ছাড়া বাকি আছে।")}</p>
        )}
        {moreInstallments > 0 ? (
          <p className="mt-2 text-[13px] text-muted">
            {say(`There ${plural(bnNumber(moreInstallments), "is", "are")} ${bnNumber(moreInstallments)} more ${plural(bnNumber(moreInstallments), "instalment", "instalments")}; see the student's page.`, `আরও ${bnNumber(moreInstallments)}টি কিস্তি আছে, স্টুডেন্টের পাতায় দেখুন।`)}
          </p>
        ) : null}
      </section>

      <aside aria-label={say("Take payment", "টাকা নিন")} className="xl:[grid-area:pay]">
        <form
          id="counter-pay"
          ref={form}
          action={formAction}
          className="overflow-hidden rounded-[20px] border border-line bg-card xl:sticky xl:top-5"
        >
          <input type="hidden" name="request_id" value={rid} />
          <input type="hidden" name="method" value={method} />
          <input type="hidden" name="auto_next" value={autoNext ? "1" : ""} />
          <div className="bg-linear-135 from-accent via-[#4338ca] to-[#312e81] px-4.5 pt-4 pb-4.5 text-white">
            <label htmlFor="counter-amount" className="text-[13px] opacity-85">
              {say("To take (enter how much you will take)", "নেওয়া হবে (যত টাকা নেবেন, এখানে লিখুন)")}
            </label>
            <div className="mt-1 flex items-center gap-1 rounded-xl border-2 border-white/40 bg-white/10 px-3 text-[34px] leading-tight font-bold focus-within:border-white focus-within:bg-white/15">
              <span aria-hidden>৳</span>
              <input
                ref={amountBox}
                id="counter-amount"
                name="amount"
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder={say("Enter an amount", "অঙ্ক লিখুন")}
                className="w-full min-w-0 bg-transparent py-1 placeholder:text-[22px] placeholder:font-normal placeholder:text-white/55"
                style={{ outline: "none" }}
              />
            </div>
            <div className="min-h-5 text-[13px] opacity-85">{tooMuch ? say(`${taka(due)} is due; you cannot take more`, `বাকি ${taka(due)}, এর বেশি নেওয়া যায় না`) : coveredLabel}</div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {quick.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setAmount(money(q.value))}
                  className={`rounded-full border px-2.5 py-0.5 text-[12.5px] ${
                    n === q.value ? "border-white bg-white font-semibold text-accent" : "border-white/30 bg-white/10 hover:bg-white/20"
                  }`}
                >
                  {q.label} {taka(q.value)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 px-4.5 pt-3.5 pb-4.5">
            {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
            {e.amount ? <Notice tone="bad">{e.amount}</Notice> : null}
            <fieldset>
              <legend className="mb-1.5 text-[13px] text-muted">{say("Method", "মাধ্যম")}</legend>
              <div className="grid grid-cols-4 gap-1.5">
                {MAIN_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={method === m}
                    onClick={() => setMethod(m)}
                    className={`rounded-xl border-[1.5px] px-1 py-1.5 text-[13px] leading-tight ${
                      method === m ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line hover:border-accent"
                    }`}
                  >
                    {METHOD_NAMES[m]}
                    <kbd className="block font-sans text-[10px] text-muted">{KEY_OF[m]}</kbd>
                  </button>
                ))}
              </div>
              <div className="mt-1.5 flex gap-1.5">
                {MORE_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={method === m}
                    onClick={() => setMethod(m)}
                    className={`flex-1 rounded-lg border px-1 py-1 text-[12.5px] ${
                      method === m ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line text-muted hover:border-accent"
                    }`}
                  >
                    {METHOD_NAMES[m]}
                  </button>
                ))}
              </div>
              {e.method ? <span className="text-[13px] text-bad">{e.method}</span> : null}
            </fieldset>

            {method === "cash" ? (
              <div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="rounded-xl border border-line px-3 py-1.5">
                    <span className="block text-[12.5px] text-muted">{say("Student gave", "স্টুডেন্ট দিলেন")}</span>
                    <input
                      value={given}
                      onChange={(ev) => setGiven(ev.target.value)}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="—"
                      className="w-full bg-transparent text-lg font-bold"
                      style={{ outline: "none" }}
                    />
                  </label>
                  <div aria-live="polite" className={`rounded-xl border px-3 py-1.5 ${change !== null ? "border-ok-line bg-ok-soft text-ok" : "border-line text-muted"}`}>
                    <span className="block text-[12.5px]">{say("Give back", "ফেরত দিন")}</span>
                    <b className="text-lg">{change !== null ? taka(change) : "—"}</b>
                  </div>
                </div>
                {n === null && givenAmount !== null ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
                    <span className="flex-1">{say("This box is only for working out the change. Enter what you will take in the “To take” box above.", "এই ঘর শুধু ভাংতি হিসাবের জন্য। কত টাকা নেবেন, তা উপরের “নেওয়া হবে” ঘরে লিখুন।")}</span>
                    <button
                      type="button"
                      onClick={() => setAmount(money(Math.min(givenAmount, due)))}
                      className="rounded-md bg-warn px-2.5 py-1 font-semibold text-white"
                    >
                      {say(`Put ${taka(Math.min(givenAmount, due))} in To take`, `${taka(Math.min(givenAmount, due))} নেওয়া হবে-তে বসান`)}
                    </button>
                  </div>
                ) : null}
                {n !== null ? (
                  <div className="mt-1.5 flex gap-1.5">
                    {[...new Set([n, nextRound(n, 500), nextRound(n, 1000)])].map((x) => (
                      <button
                        key={x}
                        type="button"
                        onClick={() => setGiven(String(x))}
                        className="flex-1 rounded-lg border border-dashed border-field py-0.5 text-[12.5px] hover:border-accent"
                      >
                        {x === n ? say("Exact", "ঠিক ঠিক") : taka(x)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{method === "other" ? say("Reference (optional)", "রেফারেন্স (ঐচ্ছিক)") : say("Reference / TrxID", "রেফারেন্স / TrxID")}</span>
                <input name="reference" defaultValue={v.reference ?? ""} maxLength={80} autoComplete="off" className={inputClass} />
                {e.reference ? <span className="text-[13px] text-bad">{e.reference}</span> : null}
              </label>
            )}

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{say("Note (optional)", "নোট (ঐচ্ছিক)")}</span>
              <input name="note" defaultValue={v.note ?? ""} maxLength={300} className={`${inputClass} h-10`} />
            </label>

            <SubmitButton
              disabled={n === null || tooMuch}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#f47230] text-[17px] font-bold text-white shadow-[0_8px_18px_#f4723044] hover:bg-[#e2601f] disabled:opacity-50 disabled:shadow-none"
            >
              {n !== null && !tooMuch ? say(`Take ${taka(n)} and give the receipt`, `${taka(n)} নিন ও রসিদ দিন`) : say("Take payment", "টাকা নিন")}
              <kbd className="rounded-md bg-white/20 px-1.5 font-sans text-[11px] font-normal">Ctrl ↵</kbd>
            </SubmitButton>

            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" checked={autoNext} onChange={(ev) => setAutoNext(ev.target.checked)} className="size-4 accent-accent" />
              {say("The receipt prints by itself, then the next student", "রসিদ নিজে থেকে ছাপবে, তারপর পরের স্টুডেন্ট")}
            </label>
            <p className="text-[12px] text-muted">{say("Even if the form is sent twice, the money is taken only once.", "একই ফর্ম দুবার জমা পড়লেও টাকা একবারই নেওয়া হবে।")}</p>
          </div>
        </form>

        <div className="mt-3 flex flex-col gap-2">
          <details className="rounded-2xl border border-line bg-card px-3.5 py-2.5 text-sm">
            <summary className="flex cursor-pointer items-center gap-2">
              <Icon name="card" className="size-4 text-accent" />{say(" Send a payment link", " পেমেন্ট লিংক পাঠান")}
            </summary>
            <div className="mt-2">
              <PayLink studentId={studentId} enabled={onlineEnabled} />
            </div>
          </details>
          {canDiscount ? (
            <Link href={`/students/${studentId}/discount`} className="flex items-center gap-2 rounded-2xl border border-line bg-card px-3.5 py-2.5 text-sm hover:border-accent">
              <Icon name="money" className="size-4 text-accent" />{say(" Give a discount", " ডিসকাউন্ট দিন")}
            </Link>
          ) : null}
        </div>
      </aside>
    </>
  );
}
