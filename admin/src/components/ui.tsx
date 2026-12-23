import type { ComponentProps, ReactNode } from "react";

// Shared look, from the approved mockup. Plain elements with Tailwind classes.

export const btn = {
  primary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-[15px] font-semibold text-white hover:bg-accent-dark disabled:opacity-60",
  secondary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-field bg-card px-5 text-[15px] text-ink hover:bg-page disabled:opacity-60",
  link: "text-accent hover:text-accent-dark underline-offset-2 hover:underline",
};

export const inputClass =
  "h-11 w-full rounded-lg border border-field bg-card px-3 text-[15px] text-ink placeholder:text-muted focus:border-accent";

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm text-muted">
      <span className="font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="text-[13px]">{hint}</span> : null}
      {error ? <span className="text-[13px] text-bad">{error}</span> : null}
    </label>
  );
}

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`rounded-2xl border border-line bg-card ${className}`} {...props} />;
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn" | "ok" | "bad";
  children: ReactNode;
}) {
  const tones = {
    info: "border-line bg-accent-soft text-ink",
    warn: "border-warn-line bg-warn-soft text-warn",
    ok: "border-ok-line bg-ok-soft text-ok",
    bad: "border-bad/30 bg-bad-soft text-bad",
  };
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-[15px] ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-[26px] font-bold">{title}</h1>
        {subtitle ? <div className="text-sm text-muted">{subtitle}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "warn" | "ok" | "bad" | "accent";
  children: ReactNode;
}) {
  const tones = {
    neutral: "bg-page text-muted",
    warn: "bg-warn-soft text-warn",
    ok: "bg-ok-soft text-ok",
    bad: "bg-bad-soft text-bad",
    accent: "bg-accent-soft text-accent",
  };
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${tones[tone]}`}>{children}</span>;
}

// A table in the mockup's style; scrolls sideways on narrow screens.
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-line bg-card">
      <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-3.5 [&_td]:py-2.5 [&_th]:border-b [&_th]:border-line [&_th]:px-3.5 [&_th]:py-2.5 [&_th]:text-left [&_thead_th]:bg-page [&_thead_th]:text-[13px] [&_thead_th]:font-semibold [&_thead_th]:text-muted [&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:last-child_th]:border-b-0">
        {children}
      </table>
    </div>
  );
}

// A friendly empty list: a small picture, what is missing and the next step.
const EMPTY_ART = {
  list: "M14 18h36v34H14zM20 27h24M20 34h24M20 41h14",
  people: "M32 31a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM18 50a14 14 0 0 1 28 0",
  search: "M28 40a12 12 0 1 0 0-24 12 12 0 0 0 0 24zM37 37l11 11",
  money: "M12 22h40v24H12zM32 40a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM18 28v0M46 40v0",
  done: "M32 52a20 20 0 1 0 0-40 20 20 0 0 0 0 40zM23 32l6 6 12-12",
  calendar: "M16 18h32v32H16zM16 27h32M24 13v8M40 13v8M24 36h6",
} as const;

export function EmptyState({
  art = "list",
  title,
  children,
  action,
}: {
  art?: keyof typeof EMPTY_ART;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[18px] border border-line bg-card px-6 py-10 text-center">
      <span aria-hidden className="relative mb-1 grid size-20 place-items-center rounded-full bg-accent-soft text-accent">
        <svg viewBox="0 0 64 64" className="size-12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={EMPTY_ART[art]} />
        </svg>
        <span className="absolute -top-1 -right-1 size-4 rounded-full bg-[#f2a600]/70" />
        <span className="absolute bottom-1 -left-2 size-2.5 rounded-full bg-accent/40" />
      </span>
      <p className="font-semibold">{title}</p>
      {children ? <p className="max-w-md text-sm text-muted">{children}</p> : null}
      {action ? <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
