"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Notice, inputClass } from "@/components/ui";
import { METHOD_KEYS } from "@/lib/counter";
import { taka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import { ITEM, type PriceApproval, type ServiceOption, sumTaka } from "@/lib/other-pay";
import { say } from "@/lib/say";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import type { OtherState } from "./other-actions";
import { CashGiven, MethodPicker, money, typing, useAutoNext } from "./pay-parts";

type Action = (prev: OtherState, formData: FormData) => Promise<OtherState>;
type Inner = { formAction: (fd: FormData) => void; state: OtherState };

const card = "rounded-[20px] border border-line bg-card";

/** F1–F4 for the method, Ctrl+Enter to take, Esc for the next person. */
function useKeys(form: React.RefObject<HTMLFormElement | null>, setMethod: (m: string) => void) {
  const router = useRouter();
  const pick = useRef(setMethod);
  useEffect(() => {
    pick.current = setMethod;
  });
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.defaultPrevented) return;
      const m = METHOD_KEYS[ev.key];
      if (m) {
        ev.preventDefault();
        pick.current(m);
      } else if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        form.current?.requestSubmit();
      } else if (ev.key === "Escape" && !typing(ev.target)) {
        router.push("/counter");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [form, router]);
}

/** The coloured card the money is taken in. `amount` is null until there is something to take. */
function PayCard({
  formId,
  formAction,
  state,
  amount,
  tooMuch = false,
  rid,
  setRid,
  title,
  under,
  amountInput,
  hidden,
  lower = "no",
}: Inner & {
  formId: string;
  amount: number | null;
  tooMuch?: boolean;
  rid: string;
  setRid: (v: string) => void;
  title: string;
  under?: React.ReactNode;
  amountInput?: React.ReactNode;
  hidden?: React.ReactNode;
  /** Below the set price: to be approved first, or only noted (a super admin). */
  lower?: "no" | "ask" | "note";
}) {
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  const [method, setMethodRaw] = useState(v.method ?? "cash");
  const [given, setGiven] = useState("");
  const [autoNext, setAutoNext] = useAutoNext();
  const form = useRef<HTMLFormElement>(null);
  const setMethod = (m: string) => {
    setMethodRaw(m);
    setRid(newRequestId());
  };
  useKeys(form, setMethod);
  const ask = lower === "ask";
  return (
    <aside aria-label={say("Take payment", "টাকা নিন")} className="xl:[grid-area:pay]">
      <form id={formId} ref={form} action={formAction} className={`${card} overflow-hidden xl:sticky xl:top-5`}>
        <input type="hidden" name="request_id" value={rid} />
        <input type="hidden" name="method" value={method} />
        <input type="hidden" name="auto_next" value={autoNext ? "1" : ""} />
        <input type="hidden" name="do" value={ask ? "ask" : ""} />
        {hidden}
        <div className="bg-linear-135 from-accent via-[#4338ca] to-[#312e81] px-4.5 pt-4 pb-4.5 text-white">
          <div className="text-[13px] opacity-85">{title}</div>
          {amountInput ?? <div className="text-[34px] leading-tight font-bold">{amount === null ? "৳ —" : taka(amount)}</div>}
          {under ? <div className="min-h-5 text-[13px] opacity-85">{under}</div> : null}
        </div>
        <div className="flex flex-col gap-3 px-4.5 pt-3.5 pb-4.5">
          {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
          {e.items ? <Notice tone="bad">{e.items}</Notice> : null}
          {e.amount ? <Notice tone="bad">{e.amount}</Notice> : null}
          {ask ? (
            <Notice tone="warn">{say("This is less than the set price, so somebody else must approve it first. Then take the money here.", "এটি ঠিক করা দামের চেয়ে কম, তাই আগে অন্য একজন অনুমোদন দেবেন। তারপর এখান থেকেই টাকা নেবেন।")}</Notice>
          ) : (
            <>
              <MethodPicker method={method} onPick={setMethod} error={e.method} />
              {method === "cash" ? (
                <CashGiven given={given} onGiven={setGiven} amount={amount} />
              ) : (
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{method === "other" ? say("Reference (optional)", "রেফারেন্স (ঐচ্ছিক)") : say("Reference / TrxID", "রেফারেন্স / TrxID")}</span>
                  <input name="reference" defaultValue={v.reference ?? ""} onChange={() => setRid(newRequestId())} maxLength={80} autoComplete="off" className={inputClass} />
                  {e.reference ? <span className="text-[13px] text-bad">{e.reference}</span> : null}
                </label>
              )}
            </>
          )}
          <label className="flex flex-col gap-1 text-sm">
            <span className={lower === "no" ? "text-muted" : "font-medium"}>{lower === "no" ? say("Note (optional)", "নোট (ঐচ্ছিক)") : say("Why is the price lower?", "দাম কেন কম?")}</span>
            <input name="note" defaultValue={v.note ?? ""} onChange={() => setRid(newRequestId())} maxLength={300} className={`${inputClass} h-10`} />
            {e.note ? <span className="text-[13px] text-bad">{e.note}</span> : null}
          </label>
          <SubmitButton
            disabled={amount === null || tooMuch}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#f47230] text-[17px] font-bold text-white shadow-[0_8px_18px_#f4723044] hover:bg-[#e2601f] disabled:opacity-50 disabled:shadow-none"
          >
            {ask
              ? say("Send for approval", "অনুমোদনে পাঠান")
              : amount !== null && !tooMuch
                ? say(`Take ${taka(amount)} and give the receipt`, `${taka(amount)} নিন ও রসিদ দিন`)
                : say("Take payment", "টাকা নিন")}
            <kbd className="rounded-md bg-white/20 px-1.5 font-sans text-[11px] font-normal">Ctrl ↵</kbd>
          </SubmitButton>
          {ask ? null : (
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" checked={autoNext} onChange={(ev) => setAutoNext(ev.target.checked)} className="size-4 accent-accent" />
              {say("The receipt prints by itself, then the next student", "রসিদ নিজে থেকে ছাপবে, তারপর পরের স্টুডেন্ট")}
            </label>
          )}
        </div>
      </form>
    </aside>
  );
}

type ServiceProps = {
  action: Action;
  services: ServiceOption[];
  approvals: PriceApproval[];
  requestId: string;
  superAdmin: boolean;
  canSetServices: boolean;
};

/** Services for anybody: tick one or more, one receipt. */
export function ServiceDesk(props: ServiceProps) {
  const [state, formAction] = useSafeAction<OtherState>(props.action);
  const key = useResponseKey(state);
  return <Services key={key} {...props} state={state} formAction={formAction} />;
}

function Services({ services, approvals, requestId, superAdmin, canSetServices, state, formAction }: ServiceProps & Inner) {
  const v = state?.values ?? {};
  const ready = approvals.filter((a) => a.status === "approved");
  const waiting = approvals.filter((a) => a.status === "pending");
  const [use, setUseRaw] = useState(state ? (v.approval_id ?? "") : (ready[0]?.id ?? ""));
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(services.filter((s) => `${ITEM}${s.id}` in v).map((s) => [s.id, v[`${ITEM}${s.id}`]])),
  );
  const [rid, setRid] = useState(v.request_id ?? requestId);
  const setUse = (id: string) => {
    setUseRaw(id);
    setRid(newRequestId());
  };
  const change = (next: Record<string, string>) => {
    setChosen(next);
    setRid(newRequestId());
  };
  const approved = ready.find((a) => a.id === use);
  const picked = services.filter((s) => s.id in chosen);
  const amounts = picked.map((s) => parseAmount(chosen[s.id]));
  const total = approved ? approved.amount : picked.length === 0 || amounts.includes(null) ? null : sumTaka(amounts as number[]);
  const lower = !approved && picked.some((s, i) => amounts[i] !== null && amounts[i]! < s.price);

  return (
    <>
      <section aria-label={say("Services", "সেবা")} className={`${card} p-4.5 xl:[grid-area:inst]`}>
        {waiting.map((a) => (
          <div key={a.id} className="mb-3 rounded-2xl border border-warn-line bg-warn-soft px-3.5 py-2.5 text-[13.5px] text-warn">
            <b>{say(`Waiting for approval: ${taka(a.amount)}`, `অনুমোদনের অপেক্ষায়: ${taka(a.amount)}`)}</b>
            <span className="block">{a.lines.map((l) => `${say(l.name_en, l.name_bn)} ${taka(l.amount)}`).join(" + ")}</span>
          </div>
        ))}
        {ready.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={use === a.id}
            onClick={() => setUse(use === a.id ? "" : a.id)}
            className={`mb-3 block w-full rounded-2xl border-[1.5px] px-3.5 py-2.5 text-left text-[13.5px] ${use === a.id ? "border-ok bg-ok-soft" : "border-line hover:border-ok"}`}
          >
            <b className="text-ok">{say(`✓ Approved lower price: ${taka(a.amount)}`, `✓ কম দামে অনুমোদিত: ${taka(a.amount)}`)}</b>
            <span className="block">{a.lines.map((l) => `${say(l.name_en, l.name_bn)} ${taka(l.amount)}`).join(" + ")}</span>
            <span className="block text-[12.5px] text-muted">{use === a.id ? say("Press again to take something else instead.", "অন্য কিছু নিতে চাইলে আবার চাপুন।") : say("Press to take this.", "এটি নিতে চাপুন।")}</span>
          </button>
        ))}
        {approved ? null : (
          <>
            <h2 className="text-[15.5px] font-semibold">{say("What is the money for?", "কিসের টাকা?")}</h2>
            <p className="mb-3 text-[13px] text-muted">{say("Choose one or more: one receipt for all of them. Course fees do not change.", "এক বা কয়েকটি বাছুন, সব মিলিয়ে একটাই রসিদ। কোর্স ফি-র হিসাব বদলায় না।")}</p>
            {services.length === 0 ? (
              <Notice tone="warn">
                {say("No services have been set yet. ", "এখনো কোনো সেবা ঠিক করা হয়নি। ")}
                {canSetServices ? (
                  <a href="/fees?tab=services" className="font-semibold underline">
                    {say("Set services and prices →", "সেবা ও দাম ঠিক করুন →")}
                  </a>
                ) : (
                  say("Accounts or the super admin sets them under Fee setup → Services.", "হিসাব বা সুপার অ্যাডমিন ফি সেটআপ → সেবা ও দাম থেকে ঠিক করবেন।")
                )}
              </Notice>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {services.map((s) => {
                  const on = s.id in chosen;
                  const n = on ? parseAmount(chosen[s.id]) : null;
                  return (
                    <li key={s.id} className={`flex items-center gap-2 rounded-2xl border-[1.5px] py-1.5 pr-2 pl-3 ${on ? "border-accent bg-accent-soft" : "border-line hover:border-accent"}`}>
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(ev) => {
                            const next = { ...chosen };
                            if (ev.target.checked) next[s.id] = money(s.price);
                            else delete next[s.id];
                            change(next);
                          }}
                          className="size-4.5 shrink-0 accent-accent"
                        />
                        <span className="min-w-0 leading-tight">
                          <span className="block text-[14.5px] font-medium">{s.name}</span>
                          <span className={`text-[12.5px] ${n !== null && n < s.price ? "font-semibold text-warn" : "text-muted"}`}>
                            {n !== null && n < s.price ? say(`Less than ${taka(s.price)}`, `দাম ${taka(s.price)}, তার কম`) : taka(s.price)}
                          </span>
                        </span>
                      </label>
                      {on ? (
                        <input
                          name={`${ITEM}${s.id}`}
                          form="counter-service"
                          value={chosen[s.id]}
                          onChange={(ev) => change({ ...chosen, [s.id]: ev.target.value })}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-label={say(`Amount for ${s.name}`, `${s.name}-এর টাকা`)}
                          className="h-10 w-24 shrink-0 rounded-xl border border-field bg-card px-2.5 text-right font-bold"
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
      <PayCard
        formId="counter-service"
        formAction={formAction}
        state={state}
        amount={total}
        rid={rid}
        setRid={setRid}
        title={say("To take · services and other", "নেওয়া হবে · সেবা ও অন্যান্য")}
        under={approved ? approved.lines.map((l) => say(l.name_en, l.name_bn)).join(" + ") : picked.map((s) => s.name).join(" + ")}
        hidden={<input type="hidden" name="approval_id" value={approved?.id ?? ""} />}
        lower={lower ? (superAdmin ? "note" : "ask") : "no"}
      />
    </>
  );
}

/** Part or all of what a former student owed from before. */
export function OldDueDesk({ action, left, requestId }: { action: Action; left: number; requestId: string }) {
  const [state, formAction] = useSafeAction<OtherState>(action);
  const key = useResponseKey(state);
  return <OldDue key={key} left={left} requestId={requestId} state={state} formAction={formAction} />;
}

function OldDue({ left, requestId, state, formAction }: { left: number; requestId: string } & Inner) {
  const v = state?.values ?? {};
  const [amount, setAmount] = useState(v.amount ?? money(left));
  const [rid, setRid] = useState(v.request_id ?? requestId);
  const n = parseAmount(amount);
  const tooMuch = n !== null && n > left;
  return (
    <PayCard
      formId="counter-due"
      formAction={formAction}
      state={state}
      amount={n}
      tooMuch={tooMuch}
      rid={rid}
      setRid={setRid}
      title={say("To take · earlier dues", "নেওয়া হবে · পূর্বের বকেয়া")}
      under={
        tooMuch
          ? say(`${taka(left)} is due; you cannot take more`, `বাকি ${taka(left)}, এর বেশি নেওয়া যায় না`)
          : n !== null
            ? say(`${taka(sumTaka([left, -n]))} will still be due`, `এরপর বাকি থাকবে ${taka(sumTaka([left, -n]))}`)
            : ""
      }
      amountInput={
        <div className="mt-1 flex items-center gap-1 rounded-xl border-2 border-white/40 bg-white/10 px-3 text-[34px] leading-tight font-bold focus-within:border-white focus-within:bg-white/15">
          <span aria-hidden>৳</span>
          <input
            name="amount"
            value={amount}
            onChange={(ev) => {
              setAmount(ev.target.value);
              setRid(newRequestId());
            }}
            inputMode="decimal"
            autoComplete="off"
            aria-label={say("Amount to take", "কত টাকা নেবেন")}
            className="w-full min-w-0 bg-transparent py-1"
            style={{ outline: "none" }}
          />
        </div>
      }
    />
  );
}
