import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Badge } from "@/components/ui";
import { bnDate, bnNumber, bnTime, taka, bnShortDay } from "@/lib/format";
import { INSTALLMENT_STATUS, purposeName } from "@/lib/labels";
import { type Money, type TimelineEvent, groupByDay, paidPercent, paidShare } from "@/lib/student-profile";
import { say } from "@/lib/say";

// The pieces of the student page, all drawn on the server.

export const TABS = [
  { key: "summary", get label() {
    return say("Summary", "সারাংশ");
  } },
  { key: "installments", get label() {
    return say("Instalments", "কিস্তি");
  } },
  { key: "receipts", get label() {
    return say("Receipts", "রিসিট");
  } },
  { key: "ledger", get label() {
    return say("Ledger", "হিসাবের খাতা");
  } },
  { key: "card", get label() {
    return say("Card and photo", "কার্ড ও ছবি");
  } },
  { key: "history", get label() {
    return say("History", "ইতিহাস");
  } },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export function isTab(v: unknown): v is TabKey {
  return typeof v === "string" && TABS.some((t) => t.key === v);
}

export function tabHref(studentId: string, tab: TabKey): string {
  return tab === "summary" ? `/students/${studentId}` : `/students/${studentId}?tab=${tab}`;
}

const STATUS_PILL = {
  active: "bg-[#3ddc84] text-[#06381f]",
  completed: "bg-[#9fd8f5] text-[#053a55]",
  dropped: "bg-[#ffb4a9] text-[#5c0f08]",
  archived: "bg-[#cfd8de] text-[#2c3a44]",
} as const;

/** The paid ring: green for paid, amber for discount, a faint track for what is left. */
export function Donut({ money, size = 164 }: { money: Money; size?: number }) {
  const r = 64;
  const c = 2 * Math.PI * r;
  const share = paidShare(money);
  const paid = (share.paid / 100) * c;
  const disc = (share.discount / 100) * c;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 160 160" width={size} height={size} aria-hidden className="-rotate-90">
        <circle cx="80" cy="80" r={r} fill="none" stroke="#ffffff26" strokeWidth="16" />
        {disc > 0 ? (
          <circle
            cx="80"
            cy="80"
            r={r}
            fill="none"
            stroke="#f2a600"
            strokeWidth="16"
            strokeDasharray={`${disc} ${c}`}
            strokeDashoffset={-paid}
          />
        ) : null}
        {paid > 0 ? (
          <circle
            cx="80"
            cy="80"
            r={r}
            fill="none"
            stroke="#3ddc84"
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={`${paid} ${c}`}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center leading-tight">
        <b className="text-[28px]">{bnNumber(paidPercent(money))}%</b>
        <span className="text-[12px] text-[#bfe3f2]">{say("Paid", "পরিশোধিত")}</span>
      </div>
    </div>
  );
}

export function Hero({
  name,
  code,
  status,
  statusLabel,
  photoUrl,
  photoHref,
  chips,
  actions,
  money,
}: {
  name: string;
  code: string;
  status: keyof typeof STATUS_PILL;
  statusLabel: string;
  photoUrl: string | null;
  photoHref: string | null;
  chips: ReactNode[];
  actions: ReactNode;
  money: Money;
}) {
  const avatar = (
    <div className="relative h-31 w-26 shrink-0 rounded-[20px] border-[3px] border-white/35 bg-linear-to-br from-[#cfe3ec] to-[#8fbcd0] max-sm:h-25 max-sm:w-21">
      {photoUrl ? (
        // A signed link to a private file: next/image would fetch and cache it on the server.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt={say("Photo of the student", "স্টুডেন্টের ছবি")} className="size-full rounded-[17px] object-cover" />
      ) : (
        <span className="grid size-full place-items-center text-[44px] font-bold text-white max-sm:text-[36px]">
          {[...name.trim()][0] ?? "?"}
        </span>
      )}
      <span
        className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 rounded-full px-2.5 text-[11.5px] font-bold whitespace-nowrap ${STATUS_PILL[status]}`}
      >
        ● {statusLabel}
      </span>
    </div>
  );
  const net = money.paid - money.refunded;
  return (
    <section className="relative grid items-center gap-5 rounded-3xl bg-linear-135 from-[#1e1b4b] via-[#3730a3] to-[#4f46e5] p-5 text-white sm:p-6 lg:grid-cols-[auto_1fr_auto]">
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
        <span className="absolute -top-20 -right-16 size-72 rounded-full bg-white/5" />
      </span>
      {photoHref ? (
        <Link href={photoHref} title={say("Change the photo", "ছবি বদলান")} className="w-fit rounded-[20px]">
          {avatar}
        </Link>
      ) : (
        avatar
      )}
      <div className="relative min-w-0">
        <h1 className="text-[27px] leading-tight font-bold">{name}</h1>
        <div className="font-mono text-[14px] text-[#bfe3f2]">{code}</div>
        {chips.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {chips.map((c, i) => (
              <span key={i} className="rounded-full bg-white/10 px-3 py-0.5 text-[13px]">
                {c}
              </span>
            ))}
          </div>
        ) : null}
        <div className="mt-3.5 flex flex-wrap gap-2">{actions}</div>
      </div>
      <div className="relative flex items-center gap-5">
        <Donut money={money} />
        <dl className="grid grid-cols-2 gap-x-5 gap-y-2 text-[13px] text-[#cfe6f0]">
          <div>
            <dt>{say("Total fee", "মোট ফি")}</dt>
            <dd className="text-[16px] font-bold text-white">{taka(money.charged)}</dd>
          </div>
          <div>
            <dt>{say("Given", "দেওয়া")}</dt>
            <dd className="text-[16px] font-bold text-white">{taka(net)}</dd>
          </div>
          <div>
            <dt>{say("Discount", "ছাড়")}</dt>
            <dd className="text-[16px] font-bold text-white">{taka(money.discounted)}</dd>
          </div>
          <div>
            <dt>{say("Due", "বাকি")}</dt>
            <dd className="text-[16px] font-bold text-[#ffd166]">{taka(money.balance)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

/** Light buttons for the dark hero. */
export const heroBtn = {
  primary: "inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#f2a600] px-4 text-[14.5px] font-bold text-[#13202b] hover:bg-[#ffb81f]",
  secondary:
    "inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 text-[14.5px] text-white hover:bg-white/20",
};

export function OverdueAlert({ title, detail, action }: { title: string; detail: string; action: ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-bad/25 bg-bad-soft px-4 py-3 text-bad">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bad font-bold text-white">!</span>
      <div className="min-w-0 flex-1">
        <div className="font-bold">{title}</div>
        <div className="text-[13px]">{detail}</div>
      </div>
      {action}
    </div>
  );
}

export function Tabs({
  studentId,
  current,
  counts,
}: {
  studentId: string;
  current: TabKey;
  counts: Partial<Record<TabKey, { n: number; alert?: boolean }>>;
}) {
  return (
    <nav aria-label={say("Student's details", "স্টুডেন্টের তথ্য")} className="flex gap-1 overflow-x-auto rounded-2xl bg-[#e8eef2] p-1 dark:bg-line">
      {TABS.map((t) => {
        const on = t.key === current;
        const c = counts[t.key];
        return (
          <Link
            key={t.key}
            href={tabHref(studentId, t.key)}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`shrink-0 rounded-xl px-3.5 py-2 text-[14.5px] whitespace-nowrap ${on ? "bg-card font-bold text-ink shadow-[0_1px_4px_#0001]" : "text-muted hover:text-ink"}`}
          >
            {t.label}
            {c && c.n > 0 ? (
              <span className={`ml-1.5 rounded-full px-1.5 text-[11.5px] ${c.alert ? "bg-bad text-white" : "bg-black/5 dark:bg-white/10"}`}>
                {bnNumber(c.n)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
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

export type RailStep = { key: string; label: string; due: string | null; amount: number; balance: number; status: string; lateFee: number };

/** The installments as a path: done, late, partly paid and still to come. */
export function InstallmentRail({ steps }: { steps: RailStep[] }) {
  return (
    <ol className="flex overflow-x-auto pb-1.5">
      {steps.map((s, i) => {
        const late = s.status === "overdue";
        const paid = s.status === "paid";
        const part = s.status === "partly_paid";
        const prevDone =
          i > 0 && (steps[i - 1].status === "paid" || steps[i - 1].status === "partly_paid" || steps[i - 1].status === "overdue");
        return (
          <li key={s.key} className="relative min-w-28 flex-1 text-center">
            {i > 0 ? (
              <span
                aria-hidden
                className={`absolute top-4 right-1/2 h-1 w-full ${prevDone && (paid || late || part) ? "bg-ok" : "bg-line"}`}
              />
            ) : null}
            <span
              className={`relative z-10 mx-auto grid size-9.5 place-items-center rounded-full border-[3px] text-[14px] font-bold ${
                paid
                  ? "border-ok bg-ok text-white"
                  : late
                    ? "border-bad bg-bad text-white shadow-[0_0_0_5px_#a4262c22]"
                    : part
                      ? "border-warn bg-warn-soft text-warn"
                      : "border-line bg-card text-muted"
              }`}
            >
              {paid ? <Tick className="size-4.5" /> : bnNumber(i + 1)}
            </span>
            <div className="mt-1.5 text-[13.5px] font-semibold">{s.label}</div>
            <div className={`text-[12px] ${late ? "text-bad" : "text-muted"}`}>
              {s.due ? shortDate(s.due) : "—"}
              {late ? say(" · late", " · পেরিয়েছে") : ""}
            </div>
            <div className={`text-[13px] ${late ? "font-bold text-bad" : part ? "text-warn" : "text-muted"}`}>
              {paid ? taka(s.amount) : say(`${taka(s.balance)} to go`, `${taka(s.balance)} বাকি`)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Tick({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-label={say("Paid", "পরিশোধ")}
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export function shortDate(d: string): string {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00+06:00`) : new Date(d);
  return bnShortDay(t);
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "bad" | "ok" }) {
  return (
    <div className="rounded-2xl bg-page p-3.5">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className={`text-[19px] font-bold ${tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : ""}`}>{value}</div>
      {sub ? <div className="text-[12.5px] text-muted">{sub}</div> : null}
    </div>
  );
}

export type InstallmentCardData = RailStep & {
  charged: number;
  discounted: number;
  paidNet: number;
  heads: { name: string; amount: number }[];
};

export function InstallmentCards({ items }: { items: InstallmentCardData[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((i, n) => {
        const st = INSTALLMENT_STATUS[i.status] ?? { label: i.status, tone: "neutral" as const };
        const due = i.charged - i.discounted;
        const pct = due > 0 ? Math.min(100, Math.max(0, (i.paidNet / due) * 100)) : i.charged > 0 ? 100 : 0;
        const bar =
          i.status === "paid" ? "bg-ok" : i.status === "overdue" ? "bg-bad" : i.status === "partly_paid" ? "bg-warn" : "bg-accent";
        const badge =
          i.status === "paid"
            ? "bg-ok-soft text-ok"
            : i.status === "overdue"
              ? "bg-bad-soft text-bad"
              : i.status === "partly_paid"
                ? "bg-warn-soft text-warn"
                : "bg-accent-soft text-accent";
        return (
          <li
            key={i.key}
            className={`rounded-[20px] border bg-card p-4 ${i.status === "overdue" ? "border-bad/30" : "border-line"} ${i.status === "cancelled" ? "opacity-60" : ""}`}
          >
            <div className="flex items-start gap-3">
              <span className={`grid size-11 shrink-0 place-items-center rounded-2xl font-bold ${badge}`}>
                {i.status === "paid" ? <Tick className="size-5" /> : bnNumber(n + 1)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-[15.5px]">{i.label}</b>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </div>
                <div className="text-[13px] text-muted">{say(`Due date ${bnDate(i.due)}`, `শেষ তারিখ ${bnDate(i.due)}`)}</div>
              </div>
              <div className="text-right">
                <div className={`text-[17px] font-bold ${i.balance > 0 ? (i.status === "overdue" ? "text-bad" : "") : "text-ok"}`}>
                  {taka(i.balance)}
                </div>
                <div className="text-[12px] text-muted">{say("Due", "বাকি")}</div>
              </div>
            </div>
            <div
              className="mt-3 h-1.75 overflow-hidden rounded-full bg-line"
              role="img"
              aria-label={say(`${bnNumber(Math.round(pct))}% paid`, `${bnNumber(Math.round(pct))}% দেওয়া`)}
            >
              <i className={`block h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[12.5px] text-muted">
              <span>
                {say(`Fee ${taka(i.charged)}${i.discounted > 0 ? ` · discount ${taka(i.discounted)}` : ""}`, `ফি ${taka(i.charged)}${i.discounted > 0 ? ` · ছাড় ${taka(i.discounted)}` : ""}`)}
              </span>
              <span>{say(`Paid ${taka(i.paidNet)}`, `দেওয়া ${taka(i.paidNet)}`)}</span>
            </div>
            {i.heads.length > 0 || i.lateFee > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {i.heads.map((h) => (
                  <span key={h.name} className="rounded-full bg-page px-2.5 py-0.5 text-[12.5px] text-muted">
                    {h.name} {taka(h.amount)}
                  </span>
                ))}
                {i.lateFee > 0 ? (
                  <span className="rounded-full bg-bad-soft px-2.5 py-0.5 text-[12.5px] text-bad">{say(`Late fee ${taka(i.lateFee)}`, `বিলম্ব ফি ${taka(i.lateFee)}`)}</span>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export type ReceiptItem = {
  id: string;
  no: string;
  oldNo: string | null;
  kind: string;
  purpose: string;
  amount: number;
  at: string;
  method: string;
  reference: string | null;
  by: string | null;
  cancelled: boolean;
  checked: boolean; // the paper copy was matched on the papers page
};

export function ReceiptList({ items }: { items: ReceiptItem[] }) {
  return (
    <ul>
      {items.map((r) => (
        <li key={r.id} className="flex items-center gap-3 border-b border-dashed border-line py-2.5 last:border-0">
          <span
            className={`grid size-9.5 shrink-0 place-items-center rounded-xl ${r.cancelled ? "bg-bad-soft text-bad" : r.kind === "refund" ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent"}`}
          >
            <Icon name={r.kind === "refund" ? "undo" : "receipt"} className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Link
                href={`/receipts/${r.id}`}
                className={`font-mono text-[14px] hover:underline ${r.cancelled ? "text-muted line-through" : ""}`}
              >
                {r.no}
              </Link>
              {r.oldNo ? <span className="text-[12.5px] text-muted">{say(`(before ${r.oldNo})`, `(আগের ${r.oldNo})`)}</span> : null}
              {r.cancelled ? <Badge tone="bad">{say("Cancelled", "বাতিল")}</Badge> : r.kind === "refund" ? <Badge tone="warn">{say("Refund", "রিফান্ড")}</Badge> : null}
              {r.purpose === "fee" ? null : <Badge tone="accent">{purposeName(r.purpose)}</Badge>}
              {r.checked ? <Badge tone="ok">{say("Papers matched", "কাগজ মিলেছে")}</Badge> : null}
            </div>
            <div className="text-[12.5px] text-muted">
              {shortDate(r.at)} · {bnTime(r.at)} · {r.method}
              {r.reference ? ` · ${r.reference}` : ""}
              {r.by ? ` · ${r.by}` : ""}
            </div>
          </div>
          <b
            className={`text-[15px] whitespace-nowrap ${r.cancelled ? "text-muted line-through" : r.kind === "refund" ? "text-warn" : ""}`}
          >
            {r.kind === "refund" ? "− " : ""}
            {taka(r.amount)}
          </b>
        </li>
      ))}
    </ul>
  );
}

const TONE_RING = { accent: "border-accent", ok: "border-ok", bad: "border-bad", warn: "border-warn" } as const;

/** Everything that happened to the student, newest first, a heading per day. */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  const days = groupByDay(events);
  return (
    <div className="ml-2.5 border-l-2 border-line pl-5.5">
      {days.map((d) => (
        <div key={d.day} className="pb-1">
          <div className="-ml-5.5 mb-2.5 inline-block rounded-full bg-page px-2.5 py-px text-[12px] font-bold text-muted">
            {bnDate(d.day)}
          </div>
          <ul>
            {d.events.map((e, i) => (
              <li key={i} className="relative pb-4">
                <span aria-hidden className={`absolute top-1 -left-7.5 size-3.5 rounded-full border-[3px] bg-card ${TONE_RING[e.tone]}`} />
                <div className="text-[14.5px] font-semibold">
                  {e.href ? (
                    <Link href={e.href} className="hover:underline">
                      {e.title}
                    </Link>
                  ) : (
                    e.title
                  )}
                </div>
                <div className="text-[12.5px] text-muted">
                  {/^\d{4}-\d{2}-\d{2}$/.test(e.at) ? "" : `${bnTime(e.at)}`}
                  {e.detail ? `${/^\d{4}-\d{2}-\d{2}$/.test(e.at) ? "" : " · "}${e.detail}` : ""}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
