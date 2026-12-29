import Link from "next/link";
import type { ReactNode } from "react";
import { btn, inputClass } from "@/components/ui";
import { bnNumber } from "@/lib/format";
import { PRESETS, type Preset, presetRange } from "@/lib/reports";
import { say } from "@/lib/say";

// Shared pieces of the reports page, drawn on the server.

export const REPORT_TABS = [
  { key: "collection", get label() {
    return say("Collection", "আদায়");
  } },
  { key: "dues", get label() {
    return say("Dues", "বকেয়া");
  } },
  { key: "money", get label() {
    return say("Discounts and refunds", "ছাড় ও ফেরত");
  } },
  { key: "staff", get label() {
    return say("By staff", "স্টাফ অনুযায়ী");
  } },
] as const;
export type ReportTab = (typeof REPORT_TABS)[number]["key"];

export function isReportTab(v: unknown): v is ReportTab {
  return typeof v === "string" && REPORT_TABS.some((t) => t.key === v);
}

/** A link to a tab for a date range; today and the collection tab are the bare page. */
export function reportHref(tab: ReportTab, range: { from: string; to: string } | null, today: string): string {
  const q = new URLSearchParams();
  if (tab !== "collection") q.set("tab", tab);
  if (range && !(range.from === today && range.to === today)) {
    q.set("from", range.from);
    q.set("to", range.to);
  }
  const s = q.toString();
  return s ? `/reports?${s}` : "/reports";
}

export function ReportTabs({
  current,
  range,
  today,
  counts,
}: {
  current: ReportTab;
  range: { from: string; to: string };
  today: string;
  counts?: Partial<Record<ReportTab, number>>;
}) {
  return (
    <nav aria-label={say("Parts of the report", "রিপোর্টের ভাগ")} className="flex gap-1 overflow-x-auto rounded-2xl bg-[#e8eef2] p-1 dark:bg-line print:hidden">
      {REPORT_TABS.map((t) => {
        const on = t.key === current;
        const n = counts?.[t.key];
        return (
          <Link
            key={t.key}
            href={reportHref(t.key, t.key === "dues" ? null : range, today)}
            aria-current={on ? "page" : undefined}
            className={`shrink-0 rounded-xl px-3.5 py-2 text-[14.5px] whitespace-nowrap ${on ? "bg-card font-bold text-ink shadow-[0_1px_4px_#0001]" : "text-muted hover:text-ink"}`}
          >
            {t.label}
            {n ? <span className="ml-1.5 rounded-full bg-bad px-1.5 text-[11.5px] text-white">{bnNumber(n)}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** The date chips and the custom range, for the tabs that follow a date range. */
export function RangeBar({
  tab,
  range,
  preset,
  today,
  tools,
}: {
  tab: ReportTab;
  range: { from: string; to: string };
  preset: Preset | null;
  today: string;
  tools?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1">
        {(Object.keys(PRESETS) as Preset[]).map((p) => (
          <Link
            key={p}
            href={reportHref(tab, presetRange(p, today), today)}
            aria-current={preset === p ? "true" : undefined}
            className="rounded-lg px-3 py-1.5 text-[13.5px] text-muted hover:text-ink aria-[current=true]:bg-accent aria-[current=true]:font-bold aria-[current=true]:text-white"
          >
            {PRESETS[p]}
          </Link>
        ))}
      </div>
      <form action="/reports" className="flex flex-wrap items-center gap-1.5">
        {tab !== "collection" ? <input type="hidden" name="tab" value={tab} /> : null}
        <input
          type="date"
          name="from"
          defaultValue={range.from}
          aria-label={say("Start date", "শুরুর তারিখ")}
          className={`${inputClass} h-9 w-auto! ${preset ? "" : "border-accent"}`}
        />
        <span className="text-muted">–</span>
        <input
          type="date"
          name="to"
          defaultValue={range.to}
          aria-label={say("Due date", "শেষ তারিখ")}
          className={`${inputClass} h-9 w-auto! ${preset ? "" : "border-accent"}`}
        />
        <button type="submit" className={`${btn.secondary} h-9! px-3! text-sm!`}>
          {say("Show", "দেখুন")}
        </button>
      </form>
      <span className="flex-1" />
      {tools}
    </div>
  );
}

export function Panel({
  title,
  aside,
  children,
  className = "",
}: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-[20px] border border-line bg-card p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16.5px] font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A small line of the daily values, for a tile. */
export function Sparkline({ values, color = "currentColor" }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 96 + 2).toFixed(1)},${(30 - (v / max) * 26).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" className="h-8 w-24" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Up or down against the period before; `goodUp` says which way is good. */
export function Change({ pct, goodUp = true, dark = false }: { pct: number | null; goodUp?: boolean; dark?: boolean }) {
  if (pct === null) return <span className={`text-[12.5px] ${dark ? "text-white/70" : "text-muted"}`}>{say("Nothing in the time before", "আগের সময়ে কিছু ছিল না")}</span>;
  const up = pct >= 0;
  const good = up === goodUp;
  const tone =
    pct === 0
      ? dark
        ? "text-white/70"
        : "text-muted"
      : good
        ? dark
          ? "text-[#7ef0b0]"
          : "text-ok"
        : dark
          ? "text-[#ffb4a9]"
          : "text-bad";
  return (
    <span className={`text-[12.5px] font-bold ${tone}`}>
      {pct === 0 ? "●" : up ? "▲" : "▼"} {bnNumber(Math.abs(pct))}% <span className="font-normal opacity-80">{say("against the time before", "আগের সময়ের চেয়ে")}</span>
    </span>
  );
}

export function Kpi({
  label,
  value,
  sub,
  extra,
  dark = false,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  extra?: ReactNode;
  dark?: boolean;
  tone?: "bad";
}) {
  return (
    <div
      className={`relative min-w-0 overflow-hidden rounded-[20px] p-4 ${dark ? "bg-linear-150 from-[#1e1b4b] to-[#3730a3] text-white" : "border border-line bg-card"}`}
    >
      <div className={`text-[13px] ${dark ? "text-[#a9cbd9]" : "text-muted"}`}>{label}</div>
      <div className={`my-0.5 text-[25px] leading-tight font-bold ${tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub ? <div>{sub}</div> : null}
      {extra ? <div className={`absolute top-3 right-3 max-sm:hidden ${dark ? "text-[#4fb3df]" : "text-accent"}`}>{extra}</div> : null}
    </div>
  );
}

/** Horizontal bars in one colour, largest first, with the amount at the end. */
export function Bars({ rows, format }: { rows: { label: string; value: number; note?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 text-[13.5px]">
          <span className="truncate">{r.label}</span>
          <span className="h-3.5 overflow-hidden rounded-md bg-page">
            <i
              className="block h-full rounded-md bg-accent"
              style={{ width: `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%` }}
            />
          </span>
          <span className="text-right font-semibold whitespace-nowrap">
            {format(r.value)}
            {r.note ? <span className="block text-[11.5px] font-normal text-muted">{r.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A thin progress bar; `tone` picks the fill. */
export function Progress({ pct, tone = "accent" }: { pct: number; tone?: "accent" | "ok" | "warn" | "bad" }) {
  const fill = { accent: "bg-accent", ok: "bg-ok", warn: "bg-[#e3843a]", bad: "bg-bad" }[tone];
  const p = Math.max(0, Math.min(100, pct));
  return (
    <span className="block h-1.75 overflow-hidden rounded-full bg-line" role="img" aria-label={`${bnNumber(Math.round(p))}%`}>
      <i className={`block h-full rounded-full ${fill}`} style={{ width: `${p}%` }} />
    </span>
  );
}
