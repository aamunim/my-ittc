"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { bnNumber, bnTime, taka } from "@/lib/format";
import { METHOD_NAMES } from "@/lib/labels";
import { type PaperRow, type PaperVerdict, classifyHit, findByNumber, paperSummary } from "@/lib/paper-check";
import { parseScan } from "@/lib/scan";
import { beep, useScanHandler } from "@/lib/scan-bus";
import { plural, say } from "@/lib/say";
import { checkPaper, uncheckPaper } from "./actions";

type Extra = PaperVerdict & { key: string; at: number };
type Filter = "missing" | "checked" | "all";

const TONE_BOX = {
  ok: "border-ok/30 bg-ok-soft text-ok",
  warn: "border-warn/30 bg-warn-soft text-warn",
  bad: "border-bad/30 bg-bad-soft text-bad",
} as const;

function Ring({ done, total }: { done: number; total: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const ratio = total ? done / total : 1;
  const full = total > 0 && done === total;
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="9" className="text-white/12" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={full ? "#3ddc84" : "#f2a600"}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center leading-tight">
        <span className="text-[24px] font-bold">{bnNumber(done)}</span>
        <span className="text-[12px] text-nav-muted">/ {bnNumber(total)}</span>
      </div>
    </div>
  );
}

/** The live paper check: scan papers, see what is missing and what does not belong. */
export function PaperCheck({ rows: start, staffId, day, isToday }: { rows: PaperRow[]; staffId: string; day: string; isToday: boolean }) {
  const [rows, setRows] = useState(start);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [last, setLast] = useState<(PaperVerdict & { at: number }) | null>(null);
  const [filter, setFilter] = useState<Filter>("missing");
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef(0);

  const sum = paperSummary(rows);
  const shown = useMemo(
    () => rows.filter((r) => (filter === "all" ? true : filter === "missing" ? !r.cancelled && !r.checkedAt : Boolean(r.checkedAt))),
    [rows, filter],
  );

  function show(v: PaperVerdict) {
    beep(v.tone);
    setLast({ ...v, at: Date.now() });
    if (v.extra) setExtras((x) => [{ ...v, key: `${Date.now()}${Math.random()}`, at: Date.now() }, ...x].slice(0, 50));
    if (v.rowId) {
      window.clearTimeout(flashTimer.current);
      setFlash(v.rowId);
      flashTimer.current = window.setTimeout(() => setFlash(null), 1600);
    }
  }

  function mark(input: { token?: string; receiptId?: string }) {
    startBusy(async () => {
      const hit = await checkPaper(input);
      if ("error" in hit) {
        show({ tone: "bad", title: say("It could not be matched", "মেলানো যায়নি"), detail: say("Check the connection and scan again.", "সংযোগ দেখে আবার স্ক্যান করুন।"), rowId: null, extra: false });
        return;
      }
      const v = classifyHit(hit, rows, { staffId, day });
      if (hit.found && v.rowId) {
        setRows((rs) =>
          rs.map((r) => (r.id === v.rowId && !r.checkedAt ? { ...r, checkedAt: hit.checked_at, how: input.token ? "scan" : "manual" } : r)),
        );
      }
      show(v);
    });
  }

  useScanHandler((scan) => {
    const t = parseScan(scan.text, [window.location.host.toLowerCase()]);
    if (t.kind === "receipt" && !t.foreign) mark({ token: t.token });
    else if (t.kind === "receipt")
      show({ tone: "bad", title: say("A receipt of another college", "অন্য প্রতিষ্ঠানের রসিদ"), detail: say(`This QR is for ${t.foreign}.`, `এই QR ${t.foreign} ঠিকানার।`), rowId: null, extra: true });
    else if (t.kind === "card")
      show({ tone: "warn", title: say("This is an ID card", "এটা আইডি কার্ড"), detail: say("Scan only the QR of receipts here.", "এখানে শুধু রসিদের QR স্ক্যান করুন।"), rowId: null, extra: false });
    else show({ tone: "warn", title: say("Not the QR of a receipt", "রসিদের QR নয়"), detail: scan.text.slice(0, 60), rowId: null, extra: false });
    return true;
  });

  function byHand(ev: React.FormEvent) {
    ev.preventDefault();
    const r = findByNumber(rows, typed);
    if (!r) {
      setTypedError(say("No receipt on the list has this number.", "এই নম্বরের রসিদ তালিকায় নেই।"));
      return;
    }
    setTypedError(null);
    setTyped("");
    if (r.checkedAt) show({ tone: "warn", title: say(`${r.no}: already matched`, `${r.no}: আগেই মেলানো`), detail: r.student, rowId: r.id, extra: false });
    else mark({ receiptId: r.id });
  }

  function undo(r: PaperRow) {
    startBusy(async () => {
      if (await uncheckPaper(r.id)) setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, checkedAt: null, how: null } : x)));
      else
        show({
          tone: "bad",
          title: say("It could not be undone", "ফেরানো যায়নি"),
          detail: say("Someone else matched it; accounts or the super admin can undo it.", "অন্য কেউ মিলিয়েছেন; হিসাব বা সুপার অ্যাডমিন ফেরাতে পারেন।"),
          rowId: null,
          extra: false,
        });
    });
  }

  const allDone = sum.total > 0 && sum.missing === 0;

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* Progress */}
        <section className="flex flex-wrap items-center gap-5 rounded-[22px] bg-linear-150 from-nav to-[#312e81] p-5 text-white">
          <Ring done={sum.checked} total={sum.total} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] text-nav-muted">{isToday ? say("Today's receipts", "আজকের রসিদ") : say("That day's receipts", "সেদিনের রসিদ")}</div>
            <div className="text-[22px] leading-tight font-bold">
              {sum.total === 0 ? say("No receipts", "কোনো রসিদ নেই") : allDone ? say("All the papers match ✓", "সব কাগজ মিলেছে ✓") : say(`${bnNumber(sum.missing)} ${plural(bnNumber(sum.missing), "receipt paper", "receipt papers")} to go`, `${bnNumber(sum.missing)}টি রসিদের কাগজ বাকি`)}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center sm:max-w-md">
              <div className="rounded-xl bg-white/8 px-2 py-1.5">
                <div className="text-[11.5px] text-nav-muted">{say("Matched", "মিলেছে")}</div>
                <div className="font-bold">{bnNumber(sum.checked)}</div>
              </div>
              <div className={`rounded-xl px-2 py-1.5 ${sum.missing ? "bg-[#f2a600]/20" : "bg-white/8"}`}>
                <div className="text-[11.5px] text-nav-muted">{say(`To go (${taka(sum.missingAmount)})`, `বাকি (${taka(sum.missingAmount)})`)}</div>
                <div className="font-bold">{bnNumber(sum.missing)}</div>
              </div>
              <div className={`rounded-xl px-2 py-1.5 ${extras.length ? "bg-[#d63b30]/30" : "bg-white/8"}`}>
                <div className="text-[11.5px] text-nav-muted">{say("Extra papers", "বাড়তি কাগজ")}</div>
                <div className="font-bold">{bnNumber(extras.length)}</div>
              </div>
            </div>
          </div>
          {allDone && isToday ? (
            <Link href="/counter/close" className="rounded-xl bg-[#3ddc84] px-4 py-2.5 text-[14px] font-bold text-nav hover:brightness-95">
              {say("Go to the cash closing →", "ক্যাশ মেলাতে যান →")}
            </Link>
          ) : null}
        </section>

        {/* List */}
        <section className="rounded-[20px] border border-line bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex rounded-full bg-page p-1 text-[13.5px]" role="tablist" aria-label={say("Which receipts", "কোন রসিদ")}>
              {(
                [
                  ["missing", say(`Papers to go · ${bnNumber(sum.missing)}`, `কাগজ বাকি · ${bnNumber(sum.missing)}`)],
                  ["checked", say(`Matched · ${bnNumber(sum.checked)}`, `মিলেছে · ${bnNumber(sum.checked)}`)],
                  ["all", say(`All · ${bnNumber(rows.length)}`, `সব · ${bnNumber(rows.length)}`)],
                ] as [Filter, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={filter === k}
                  onClick={() => setFilter(k)}
                  className={`rounded-full px-3 py-1 ${filter === k ? "bg-card font-semibold shadow-sm" : "text-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <form onSubmit={byHand} className="flex items-center gap-2">
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={say("Receipt no. if the QR does not scan", "QR না পড়লে রসিদ নং")}
                aria-label={say("Match by the receipt number", "রসিদ নম্বর লিখে মেলান")}
                className="h-9 w-44 rounded-lg border border-field bg-card px-3 text-[14px]"
              />
              <button
                type="submit"
                disabled={busy || !typed.trim()}
                className="h-9 rounded-lg bg-accent px-3 text-[14px] font-semibold text-white disabled:opacity-50"
              >
                {say("Match", "মেলান")}
              </button>
            </form>
          </div>
          {typedError ? <p className="px-4 pt-2 text-[13px] text-bad">{typedError}</p> : null}
          {shown.length ? (
            <ul className="divide-y divide-dashed divide-line">
              {shown.map((r) => (
                <li
                  key={r.id}
                  className={`flex items-center gap-3 px-4 py-2.5 transition-colors duration-700 ${flash === r.id ? "bg-ok-soft" : ""} ${r.cancelled ? "opacity-60" : ""}`}
                >
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-full ${
                      r.checkedAt ? "bg-ok text-white" : r.cancelled ? "bg-page text-muted" : "border-2 border-dashed border-warn text-warn"
                    }`}
                  >
                    {r.checkedAt ? <Icon name="check" className="size-4" /> : <Icon name="receipt" className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Link href={`/receipts/${r.id}`} className="font-mono text-[14px] hover:text-accent">
                        {r.no}
                      </Link>
                      {r.kind === "refund" ? <span className="rounded-full bg-warn-soft px-1.5 text-[11.5px] text-warn">{say("Refund", "ফেরত")}</span> : null}
                      {r.cancelled ? <span className="rounded-full bg-bad-soft px-1.5 text-[11.5px] text-bad">{say("Cancelled", "বাতিল")}</span> : null}
                      {r.how === "manual" ? (
                        <span className="rounded-full bg-page px-1.5 text-[11.5px] text-muted">{say("Match by hand", "হাতে মেলানো")}</span>
                      ) : null}
                    </div>
                    <div className="truncate text-[13px] text-muted">
                      {r.student} · {METHOD_NAMES[r.method as keyof typeof METHOD_NAMES] ?? r.method} · {bnTime(r.at)}
                    </div>
                  </div>
                  <span className="text-[15px] font-semibold whitespace-nowrap">{taka(r.amount)}</span>
                  {r.checkedAt ? (
                    <button
                      type="button"
                      onClick={() => undo(r)}
                      disabled={busy}
                      title={say("Undo it if it was matched by mistake", "ভুলে মেলানো হলে ফিরিয়ে নিন")}
                      className="rounded-lg px-2 py-1 text-[12.5px] text-muted hover:bg-page hover:text-bad"
                    >
                      {say("Undo", "ফেরান")}
                    </button>
                  ) : !r.cancelled ? (
                    <button
                      type="button"
                      onClick={() => mark({ receiptId: r.id })}
                      disabled={busy}
                      className="rounded-lg border border-line px-2 py-1 text-[12.5px] hover:border-accent hover:text-accent"
                    >
                      {say("Match by hand", "হাতে মেলান")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-8 text-center text-muted">
              {filter === "missing" ? (sum.total ? say("No receipt papers to go.", "কোনো রসিদের কাগজ বাকি নেই।") : say("No receipts on this day.", "এই দিনে কোনো রসিদ নেই।")) : say("Nothing here.", "এখানে কিছু নেই।")}
            </p>
          )}
        </section>
      </div>

      {/* Scan side */}
      <aside className="flex flex-col gap-3 xl:sticky xl:top-5">
        <div className="overflow-hidden rounded-[20px] border border-line bg-card" aria-live="polite">
          {last ? (
            <div key={last.at} className={`animate-[pulse_0.6s_ease-out_1] border-b p-4 ${TONE_BOX[last.tone]}`}>
              <div className="flex items-center gap-2 text-[17px] font-bold">
                <Icon name={last.tone === "ok" ? "check" : "alert"} className="size-5" /> {last.title}
              </div>
              {last.detail ? <div className="mt-0.5 text-[13.5px]">{last.detail}</div> : null}
            </div>
          ) : null}
          <div className="grid place-items-center px-5 py-7 text-center">
            <span
              className={`relative grid size-16 place-items-center rounded-2xl bg-accent-soft text-accent ${busy ? "animate-pulse" : ""}`}
            >
              <Icon name="scan" className="size-8" />
              <span className="absolute inset-x-2 top-1/2 h-0.5 animate-pulse rounded bg-accent" />
            </span>
            <p className="mt-2.5 font-semibold">{busy ? say("Matching…", "মেলানো হচ্ছে…") : say("Scan the QR of the next paper", "পরের কাগজের QR স্ক্যান করুন")}</p>
            <p className="text-[12.5px] text-muted">{say("No need to click anywhere; scanning ticks it on the list.", "কোথাও ক্লিক করতে হবে না; স্ক্যান করলেই তালিকায় টিক পড়বে।")}</p>
          </div>
        </div>

        <div className="rounded-[20px] border border-line bg-card p-4">
          <h2 className="flex items-center gap-2 text-[14.5px] font-semibold">
            {say("Extra papers", "বাড়তি কাগজ")}
            {extras.length ? <span className="rounded-full bg-bad px-1.5 text-[11.5px] text-white">{bnNumber(extras.length)}</span> : null}
          </h2>
          {extras.length ? (
            <ul className="mt-2 flex flex-col gap-1.5">
              {extras.map((x) => (
                <li key={x.key} className={`rounded-xl border px-3 py-2 text-[13px] ${TONE_BOX[x.tone]}`}>
                  <div className="font-semibold">{x.title}</div>
                  <div>{x.detail}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[13px] text-muted">
              {say("If you scan a paper that is not on this list, it shows here with the reason (another day, another person, cancelled or forged).", "এই তালিকার বাইরের কোনো কাগজ স্ক্যান হলে এখানে কারণসহ দেখাবে (অন্য দিনের, অন্য জনের, বাতিল বা জাল)।")}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
