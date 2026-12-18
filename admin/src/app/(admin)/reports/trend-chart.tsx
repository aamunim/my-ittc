"use client";

import { useRef, useState } from "react";
import { bnDate, taka } from "@/lib/format";
import { shortTaka } from "@/lib/dashboard";
import { niceMax } from "@/lib/report-view";

const W = 720;
const H = 230;
const PAD = { l: 52, r: 14, t: 14, b: 28 };

type Point = { day: string; value: number };

/**
 * Daily collection, this period against the one before it, on one scale. The earlier period is
 * matched day by day (its first day under this one's first day). Hover or tap shows both days.
 */
export function TrendChart({ cur, prev }: { cur: Point[]; prev: Point[] }) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  const n = cur.length;
  const max = niceMax(Math.max(1, ...cur.map((p) => p.value), ...prev.map((p) => p.value)));
  const x = (i: number) => PAD.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const line = (pts: Point[]) =>
    pts
      .slice(0, n)
      .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`)
      .join("");
  const area = `${line(cur)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = [0, 0.5, 1].map((f) => f * max);
  // Day labels: about six, always the first and last.
  const every = Math.max(1, Math.ceil(n / 6));
  const labels = cur.map((p, i) => ({ i, p })).filter(({ i }) => i % every === 0 || i === n - 1);

  function pick(clientX: number) {
    const r = box.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    const sx = ((clientX - r.left) / r.width) * W;
    const i = Math.round(((sx - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1));
    setAt(Math.max(0, Math.min(n - 1, i)));
  }

  const hover = at !== null ? { c: cur[at], p: prev[at] } : null;
  const leftPct = at !== null ? (x(at) / W) * 100 : 0;

  return (
    <div className="overflow-x-auto">
      <div className="relative min-w-140">
        <svg
          ref={box}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none"
          role="img"
          aria-label="দিনভিত্তিক জমা: এই সময় আর আগের সময়"
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setAt(null)}
        >
          <defs>
            <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#4f46e5" stopOpacity="0.18" />
              <stop offset="1" stopColor="#4f46e5" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e1e7ec" strokeDasharray={t === 0 ? undefined : "3 4"} />
              <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#5b6b78">
                {shortTaka(t)}
              </text>
            </g>
          ))}
          {labels.map(({ i, p }) => (
            <text
              key={p.day}
              x={x(i)}
              y={H - 8}
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              fontSize="11"
              fill="#5b6b78"
            >
              {dayLabel(p.day)}
            </text>
          ))}
          {prev.length > 0 ? <path d={line(prev)} fill="none" stroke="#9aa8b3" strokeWidth="2" strokeDasharray="5 5" /> : null}
          {n > 1 ? <path d={area} fill="url(#trend-fill)" /> : null}
          <path d={line(cur)} fill="none" stroke="#4f46e5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {n === 1 ? <circle cx={x(0)} cy={y(cur[0].value)} r="5" fill="#4f46e5" /> : null}
          {at !== null ? (
            <g>
              <line x1={x(at)} x2={x(at)} y1={PAD.t} y2={y(0)} stroke="#13202b" strokeOpacity="0.25" />
              {prev[at] ? <circle cx={x(at)} cy={y(prev[at].value)} r="4.5" fill="#fff" stroke="#9aa8b3" strokeWidth="2" /> : null}
              <circle cx={x(at)} cy={y(cur[at].value)} r="5" fill="#fff" stroke="#4f46e5" strokeWidth="2.5" />
            </g>
          ) : null}
        </svg>
        {hover ? (
          <div
            className="pointer-events-none absolute top-1 z-10 rounded-lg bg-ink px-2.5 py-1.5 text-[12.5px] whitespace-nowrap text-white shadow-lg"
            style={{ left: `${leftPct}%`, transform: `translateX(${leftPct > 60 ? "-105%" : "5%"})` }}
          >
            <div>
              <span className="mr-1.5 inline-block h-0.75 w-3 rounded bg-[#4fb3df] align-middle" />
              {bnDate(hover.c.day)}: <b>{taka(hover.c.value)}</b>
            </div>
            {hover.p ? (
              <div className="text-white/75">
                <span className="mr-1.5 inline-block h-0.75 w-3 rounded bg-[#9aa8b3] align-middle" />
                {bnDate(hover.p.day)}: {taka(hover.p.value)}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const SHORT = new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
function dayLabel(d: string): string {
  return SHORT.format(new Date(`${d}T12:00:00+06:00`));
}
