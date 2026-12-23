"use client";

import { useState } from "react";
import { type DayTotal, niceStep, shortTaka } from "@/lib/dashboard";
import { plural, say } from "@/lib/say";
import { bnNumber, locale } from "@/lib/format";

const bnDay = (iso: string) => bnNumber(Number(iso.slice(8, 10)));
const bnFull = (iso: string) =>
  new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const takaText = (n: number) => `৳${bnNumber(Math.round(n))}`;

// One series, one hue; today in the warm accent. Hover (or focus) a bar for its day and amount;
// a table with the same numbers is there for screen readers.
export function CollectionChart({ days }: { days: DayTotal[] }) {
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);
  const max = Math.max(...days.map((d) => d.amount), 0);
  const step = niceStep(max);
  const top = Math.max(step * Math.ceil(max / step), step);
  const lines = [step, step * 2, step * 3].filter((v) => v < top);

  return (
    <div className="relative">
      <div className="relative flex h-48 items-end gap-1.5 border-b border-line pt-3" onMouseLeave={() => setTip(null)}>
        {lines.map((v) => (
          <div key={v} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${(v / top) * 100}%` }}>
            <span className="absolute -top-4 left-0 text-[10.5px] text-muted">{shortTaka(v)}</span>
          </div>
        ))}
        {days.map((d, i) => {
          const today = i === days.length - 1;
          return (
            <button
              key={d.day}
              type="button"
              aria-label={`${bnFull(d.day)}: ${takaText(d.amount)}`}
              onMouseMove={(e) => setTip({ i, x: e.clientX, y: e.clientY })}
              onFocus={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setTip({ i, x: r.left + r.width / 2, y: r.top });
              }}
              onBlur={() => setTip(null)}
              className="group relative flex h-full flex-1 items-end"
            >
              <span
                className={`block w-full rounded-t-[4px] group-hover:brightness-110 ${today ? "bg-[#f47230]" : "bg-accent"}`}
                style={{ height: `${Math.max((d.amount / top) * 100, d.amount > 0 ? 1.5 : 0.8)}%` }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1.5 text-[11px] text-muted" aria-hidden>
        {days.map((d) => (
          <span key={d.day} className="flex-1 text-center">
            {bnDay(d.day)}
          </span>
        ))}
      </div>
      {tip ? (
        <div className="pointer-events-none fixed z-30 rounded-lg bg-ink px-2.5 py-1.5 text-[12.5px] text-white shadow-lg" style={{ left: tip.x + 12, top: tip.y - 40 }}>
          {tip.i === days.length - 1 ? say("Today", "আজ") : bnFull(days[tip.i].day)}: <b>{takaText(days[tip.i].amount)}</b>
          {days[tip.i].receipts > 0 ? say(` · ${bnNumber(days[tip.i].receipts)} ${plural(bnNumber(days[tip.i].receipts), "receipt", "receipts")}`, ` · ${bnNumber(days[tip.i].receipts)}টি রসিদ`) : ""}
        </div>
      ) : null}
      <table className="sr-only">
        <caption>{say("Collected day by day", "দিনভিত্তিক আদায়")}</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{bnFull(d.day)}</th>
              <td>{takaText(d.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
