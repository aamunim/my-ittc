"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { bnNumber, bnTime } from "@/lib/format";
import { parseScan } from "@/lib/scan";
import { type Scan, type ScanHistoryItem, type ScanPref, scanHistory, setScanPref, useScanHandler, useScanPref } from "@/lib/scan-bus";
import { say } from "@/lib/say";

const KIND: Record<string, string> = {
  get receipt() {
    return say("QR of a receipt", "রসিদের QR");
  },
  get card() {
    return say("QR of an ID card", "আইডি কার্ডের QR");
  },
  get student() {
    return say("Student ID (barcode)", "Student ID (বারকোড)");
  },
  get link() {
    return say("Some other link", "অন্য কোনো লিংক");
  },
  get unknown() {
    return say("Unknown text", "অচেনা লেখা");
  },
};

const DOT = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" } as const;

function Toggle({ name, label, hint }: { name: ScanPref; label: string; hint: string }) {
  const on = useScanPref(name);
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-2.5">
      <span>
        <span className="block text-[14.5px] font-medium">{label}</span>
        <span className="text-[12.5px] text-muted">{hint}</span>
      </span>
      <input type="checkbox" checked={on} onChange={(e) => setScanPref(name, e.target.checked)} className="peer sr-only" />
      <span className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-line transition peer-checked:bg-accent peer-focus-visible:ring-4 peer-focus-visible:ring-accent/30 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
    </label>
  );
}

/** The test box: while "test" is on, a scan here is shown, not opened. */
export function ScanTester({ canTake }: { canTake: boolean }) {
  const [testing, setTesting] = useState(true);
  const [last, setLast] = useState<(Scan & { kind: string; at: number }) | null>(null);
  const [history, setHistory] = useState<ScanHistoryItem[]>([]);

  useEffect(() => {
    const load = () => setHistory(scanHistory());
    load();
    window.addEventListener("scan-history", load);
    return () => window.removeEventListener("scan-history", load);
  }, []);

  useScanHandler((scan) => {
    if (!testing) return false;
    setLast({ ...scan, kind: parseScan(scan.text, [window.location.host.toLowerCase()]).kind, at: Date.now() });
    return true;
  });

  const again = (raw: string) => window.dispatchEvent(new CustomEvent("scan-open", { detail: raw }));

  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="overflow-hidden rounded-[20px] border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-ok" />
            </span>
            {say("Test the scanner", "স্ক্যানার পরীক্ষা")}
          </h2>
          <div className="flex rounded-full bg-page p-1 text-[13px]" role="group" aria-label={say("What a scan does", "স্ক্যান করলে কী হবে")}>
            <button
              type="button"
              onClick={() => setTesting(true)}
              aria-pressed={testing}
              className={`rounded-full px-3 py-1 ${testing ? "bg-card font-semibold shadow-sm" : "text-muted"}`}
            >
              {say("Test only", "শুধু পরীক্ষা")}
            </button>
            <button
              type="button"
              onClick={() => setTesting(false)}
              aria-pressed={!testing}
              className={`rounded-full px-3 py-1 ${!testing ? "bg-card font-semibold shadow-sm" : "text-muted"}`}
            >
              {say("Open it", "খুলে দেখান")}
            </button>
          </div>
        </div>
        {last ? (
          <div className="p-5" aria-live="polite">
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-ok-soft text-ok">
                <Icon name="check" className="size-6" />
              </span>
              <div>
                <div className="text-[17px] font-bold">{say(`Scan read · ${KIND[last.kind]}`, `স্ক্যান পড়া গেছে · ${KIND[last.kind]}`)}</div>
                <div className="text-[13px] text-muted">{bnTime(new Date(last.at))}</div>
              </div>
            </div>
            <div className="mt-3 rounded-xl bg-page px-3 py-2 font-mono text-[13px] break-all">{last.text}</div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-line px-2 py-2">
                <dt className="text-[12px] text-muted">{say("Characters", "অক্ষর")}</dt>
                <dd className="text-[16px] font-bold">{bnNumber(last.text.length)}</dd>
              </div>
              <div className="rounded-xl border border-line px-2 py-2">
                <dt className="text-[12px] text-muted">{say("Speed", "গতি")}</dt>
                <dd className="text-[16px] font-bold">{last.msPerKey ? say(`${bnNumber(last.msPerKey)} ms/character`, `${bnNumber(last.msPerKey)} ms/অক্ষর`) : "—"}</dd>
              </div>
              <div className={`rounded-xl border px-2 py-2 ${last.otherLayout ? "border-warn/40 bg-warn-soft" : "border-line"}`}>
                <dt className="text-[12px] text-muted">{say("Keyboard", "কীবোর্ড")}</dt>
                <dd className="text-[14px] font-bold">{last.otherLayout ? say("Bangla, read correctly", "বাংলা, ঠিক করে পড়া হয়েছে") : say("English", "ইংরেজি")}</dd>
              </div>
            </dl>
            <button type="button" onClick={() => again(last.text)} className="mt-3 text-[14px] font-semibold text-accent hover:underline">
              {say("Open this code →", "এই কোড খুলে দেখুন →")}
            </button>
          </div>
        ) : (
          <div className="grid place-items-center px-6 py-12 text-center">
            <span className="relative grid size-20 place-items-center rounded-3xl bg-accent-soft text-accent">
              <Icon name="scan" className="size-10" />
              <span className="absolute inset-x-3 top-1/2 h-0.5 animate-pulse rounded bg-accent" />
            </span>
            <p className="mt-3 text-lg font-semibold">{say("Scan any card or receipt", "যেকোনো কার্ড বা রসিদ স্ক্যান করুন")}</p>
            <p className="text-sm text-muted">
              {testing
                ? say("This only shows what the scanner read. To open it, choose \"Open it\" above.", 'এখানে শুধু দেখাবে স্ক্যানার কী পড়ল। খুলতে চাইলে উপরে "খুলে দেখান" বেছে নিন।')
                : say("A scan opens the pop-up, as on the other pages.", "স্ক্যান করলেই popup খুলবে, অন্য পাতার মতো।")}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="rounded-[20px] border border-line bg-card px-5 py-2 divide-y divide-line">
          <Toggle name="sound" label={say("Sound of a scan", "স্ক্যানের শব্দ")} hint={say("A high beep when all is well, a low one for a problem", "ঠিক থাকলে উঁচু বিপ, সমস্যা হলে নিচু বিপ")} />
          {canTake ? (
            <Toggle
              name="counter"
              label={say("Open at the counter directly", "কাউন্টারে সরাসরি খুলুন")}
              hint={say("In Counter mode a valid card opens the payment page without the pop-up", "কাউন্টার মোডে বৈধ কার্ড স্ক্যান করলে popup ছাড়াই টাকা নেওয়ার পাতা")}
            />
          ) : null}
        </div>
        <div className="rounded-[20px] border border-line bg-card p-4">
          <h2 className="px-1 text-[14.5px] font-semibold">{say("The last scans in this tab", "এই ট্যাবে শেষ স্ক্যানগুলো")}</h2>
          {history.length ? (
            <ul className="mt-1">
              {history.map((h) => (
                <li key={`${h.raw}${h.at}`}>
                  <button
                    type="button"
                    onClick={() => again(h.raw)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left hover:bg-page"
                  >
                    <span className={`size-2 shrink-0 rounded-full ${DOT[h.tone]}`} />
                    <span className="min-w-0 flex-1 truncate text-[14px]">{h.label}</span>
                    <span className="text-[12px] text-muted">{bnTime(new Date(h.at))}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-1 pt-1 text-[13px] text-muted">{say("Nothing scanned yet.", "এখনো কিছু স্ক্যান হয়নি।")}</p>
          )}
        </div>
      </div>
    </section>
  );
}
