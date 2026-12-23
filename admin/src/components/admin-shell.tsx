"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { CommandPalette } from "@/components/command-palette";
import { Icon } from "@/components/icons";
import { LanguageButton } from "@/components/language-button";
import { ScanListener } from "@/components/scan/scan-listener";
import { ThemeToggle } from "@/components/theme-toggle";
import { Toaster } from "@/components/toast";
import { DOCK_COOKIE, DOCK_MAX, type NavGroup, type NavItem, currentItem, dockCookie, isActive, togglePin } from "@/lib/nav-items";
import { say } from "@/lib/say";
import { bnNumber } from "@/lib/format";

export type Till = { today: number; ratio: number | null };

const takaText = (n: number) => `৳${bnNumber(Math.round(n))}`;

function initial(name: string): string {
  return [...name.trim()][0] ?? "?";
}

// Soft colours for the launcher's tiles, by position in a group.
const TINTS = [
  "bg-[#eef0ff] text-[#4f46e5] dark:bg-[#4f46e5]/20 dark:text-[#a5b4fc]",
  "bg-[#e6f7f1] text-[#0f766e] dark:bg-[#0f766e]/25 dark:text-[#5eead4]",
  "bg-[#fff2e2] text-[#b45309] dark:bg-[#b45309]/25 dark:text-[#fcd34d]",
  "bg-[#fdeaf3] text-[#be185d] dark:bg-[#be185d]/25 dark:text-[#f9a8d4]",
  "bg-[#e8f4ff] text-[#1d4ed8] dark:bg-[#1d4ed8]/25 dark:text-[#93c5fd]",
  "bg-[#f1ecff] text-[#7c3aed] dark:bg-[#7c3aed]/25 dark:text-[#c4b5fd]",
];

function saveDock(hrefs: string[]) {
  document.cookie = `${DOCK_COOKIE}=${dockCookie(hrefs)}; path=/; max-age=31536000; samesite=lax`;
}

// The bar on top, the floating dock at the bottom, the launcher with every page, and Ctrl K
// search, around every admin page.
export function AdminShell({
  groups,
  pendingApprovals,
  staffName,
  roleName,
  institution,
  till,
  dockAtStart,
  children,
}: {
  groups: NavGroup[];
  pendingApprovals: number;
  staffName: string;
  roleName: string;
  institution: string;
  till: Till | null;
  dockAtStart: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const [pins, setPins] = useState(dockAtStart);
  const [palette, setPalette] = useState(false);
  // The launcher and the account menu belong to the page they were opened on: moving on closes them.
  const [launcherOn, setLauncherOn] = useState<string | null>(null);
  const [meOn, setMeOn] = useState<string | null>(null);
  const launcher = launcherOn === pathname;
  const me = meOn === pathname;

  const byHref = useMemo(() => new Map(items.map((i) => [i.href, i])), [items]);
  const docked = pins.map((h) => byHref.get(h)).filter((i): i is NavItem => i !== undefined);
  const here = currentItem(pathname, items);
  // The page you are on stays in the dock while you are there, even when it is not pinned.
  const visiting = here && !pins.includes(here.href) ? here : null;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setLauncherOn(null);
        setPalette((p) => !p);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function pin(href: string) {
    const next = togglePin(pins, href);
    setPins(next);
    saveDock(next);
  }

  const waiting = (href: string) => href === "/approvals" && pendingApprovals > 0;
  const label = (item: NavItem) => (waiting(item.href) ? say(`${item.label}, ${bnNumber(pendingApprovals)} waiting`, `${item.label}, ${bnNumber(pendingApprovals)}টি অপেক্ষমাণ`) : item.label);

  const dockItem = (item: NavItem, extra = "") => {
    const on = here?.href === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={on ? "page" : undefined}
        aria-label={label(item)}
        className={`dock-item group relative grid shrink-0 place-items-center ${on ? "dock-on" : ""} ${extra}`}
      >
        <Icon name={item.icon} className="size-5.5 md:size-6" />
        <span className="dock-tip" aria-hidden>
          {item.label}
        </span>
        <span className="text-[10.5px] leading-none md:hidden">{item.label.replace(say(" mode", " মোড"), "")}</span>
        {waiting(item.href) ? (
          <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-[#ef4444] px-1.5 text-center text-[11px] leading-5 font-bold text-white ring-2 ring-[#16143a]">
            {bnNumber(pendingApprovals)}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <div className="min-h-screen">
      <ScanListener />

      {/* The bar on top: who and where, search, today's till, light or dark, account. */}
      <header className="topbar sticky top-0 z-40 print:hidden">
        <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-3 px-4 sm:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label={say("Dashboard", "ড্যাশবোর্ড")}>
            <span className="grid size-9.5 shrink-0 place-items-center rounded-xl bg-linear-135 from-[#4f46e5] to-[#7c3aed] text-lg font-bold text-white shadow-[0_6px_16px_-4px_#6366f199]">
              {initial(institution)}
            </span>
            <span className="hidden min-w-0 leading-tight sm:block">
              <span className="block truncate text-[15px] font-bold">{institution}</span>
              <span className="block text-xs text-muted">{say("Admin panel", "অ্যাডমিন প্যানেল")}</span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setPalette(true)}
            className="mx-auto flex h-10 w-full max-w-[460px] min-w-0 items-center gap-2.5 rounded-xl border border-line bg-page px-3.5 text-sm text-muted hover:border-accent/40"
          >
            <Icon name="search" className="size-4.5 shrink-0" />
            <span className="truncate">{say("Find a student, receipt number or page…", "ছাত্র, রসিদ নম্বর বা পাতা খুঁজুন…")}</span>
            <kbd className="ml-auto hidden rounded-md border border-line bg-card px-1.5 font-mono text-[11px] sm:block">Ctrl K</kbd>
          </button>

          {till ? (
            <span
              title={till.ratio === null ? undefined : say(`${bnNumber(Math.round(till.ratio * 100))}% of the daily average`, `গড় দিনের ${bnNumber(Math.round(till.ratio * 100))}%`)}
              className="hidden shrink-0 items-center gap-2 rounded-full border border-ok-line bg-ok-soft px-3 py-1.5 text-[13px] text-ok lg:flex"
            >
              <span className="size-2 rounded-full bg-current" aria-hidden />
              {say("Today's cash box ", "আজকের ক্যাশবাক্স ")}<b className="font-bold">{takaText(till.today)}</b>
            </span>
          ) : null}

          <LanguageButton className="hidden h-10 shrink-0 rounded-xl border border-line bg-card px-3 text-[13px] font-semibold text-muted hover:text-accent sm:block" />
          <ThemeToggle className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-card text-muted hover:text-accent" />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMeOn(me ? null : pathname)}
              aria-expanded={me}
              aria-haspopup="menu"
              aria-label={`${staffName}, ${roleName}`}
              className="flex items-center gap-2 rounded-xl p-1 hover:bg-page"
            >
              <span className="grid size-9 place-items-center rounded-full bg-accent-soft font-bold text-accent">{initial(staffName)}</span>
              <span className="hidden max-w-36 text-left leading-tight xl:block">
                <span className="block truncate text-[13.5px] font-semibold">{staffName}</span>
                <span className="block truncate text-xs text-muted">{roleName}</span>
              </span>
            </button>
            {me ? (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMeOn(null)} aria-hidden />
                <div role="menu" className="pop-in absolute top-12 right-0 z-50 w-60 rounded-2xl border border-line bg-card p-2 shadow-2xl">
                  <div className="px-3 py-2 leading-tight">
                    <div className="truncate font-semibold">{staffName}</div>
                    <div className="truncate text-xs text-muted">{roleName}</div>
                  </div>
                  <Link role="menuitem" href="/account/password" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-page">
                    <Icon name="lock" className="size-4.5 text-muted" />{say(" Change password", " পাসওয়ার্ড বদলান")}
                  </Link>
                  <LanguageButton role="menuitem" className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm hover:bg-page sm:hidden" />
                  <form action={signOut}>
                    <button role="menuitem" type="submit" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-bad hover:bg-bad-soft">
                      <Icon name="logout" className="size-4.5" />{say(" Sign out", " লগআউট")}
                    </button>
                  </form>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1240px] min-w-0 flex-col gap-6 px-4 pt-6 pb-32 sm:px-8 sm:pt-7 print:p-0">{children}</main>

      {/* The dock: pinned pages, the page you are on, and the launcher. */}
      <nav aria-label={say("Admin menu", "অ্যাডমিন মেনু")} className="dock fixed z-40 print:hidden">
        {docked.map((item, i) => dockItem(item, i >= 4 ? "max-md:hidden" : ""))}
        {visiting ? dockItem(visiting, "dock-visiting max-md:hidden") : null}
        <span className="dock-sep max-md:hidden" aria-hidden />
        <button
          type="button"
          onClick={() => setLauncherOn(launcher ? null : pathname)}
          aria-expanded={launcher}
          aria-label={say("All pages", "সব পাতা")}
          className="dock-item dock-all group relative grid shrink-0 place-items-center"
        >
          <Icon name="apps" className="size-5.5 md:size-6" />
          <span className="dock-tip" aria-hidden>
            {say("All pages", "সব পাতা")}
          </span>
          <span className="text-[10.5px] leading-none md:hidden">{say("All", "সব")}</span>
        </button>
      </nav>

      {launcher ? (
        <Launcher
          groups={groups}
          pins={pins}
          pathname={pathname}
          pendingApprovals={pendingApprovals}
          onPin={pin}
          onGo={(href) => {
            setLauncherOn(null);
            router.push(href);
          }}
          onSearch={() => {
            setLauncherOn(null);
            setPalette(true);
          }}
          onClose={() => setLauncherOn(null)}
        />
      ) : null}

      {palette ? <CommandPalette items={items} onClose={() => setPalette(false)} /> : null}
      <Toaster />
    </div>
  );
}

// Every page as an app icon, in groups, with a filter box and a pin on each.
function Launcher({
  groups,
  pins,
  pathname,
  pendingApprovals,
  onPin,
  onGo,
  onSearch,
  onClose,
}: {
  groups: NavGroup[];
  pins: string[];
  pathname: string;
  pendingApprovals: number;
  onPin: (href: string) => void;
  onGo: (href: string) => void;
  onSearch: () => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const t = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, items: t ? g.items.filter((i) => i.label.toLowerCase().includes(t)) : g.items }))
    .filter((g) => g.items.length > 0);
  const first = shown[0]?.items[0];
  const full = pins.length >= DOCK_MAX;

  return (
    <div className="launcher-bg fixed inset-0 z-50 flex items-end justify-center p-3 pb-24 sm:items-center sm:pb-28 print:hidden" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={say("All pages", "সব পাতা")}
        className="pop-in max-h-[78vh] w-full max-w-[880px] overflow-y-auto rounded-[26px] border border-white/40 bg-card/95 p-5 shadow-2xl sm:p-6 dark:border-white/10"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-page px-4 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
          <Icon name="search" className="size-5 shrink-0 text-muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && first) onGo(first.href);
            }}
            placeholder={say("Type a page name…", "পাতার নাম লিখুন…")}
            aria-label={say("Find a page", "পাতা খুঁজুন")}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none focus-visible:outline-none"
          />
          <kbd className="rounded-md border border-line bg-card px-1.5 font-mono text-[11px] text-muted">Esc</kbd>
        </div>

        {shown.map((g) => (
          <section key={g.label} className="mt-5">
            <h2 className="mb-2 px-1 text-xs font-bold tracking-wide text-muted">{g.label}</h2>
            <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 md:grid-cols-6">
              {g.items.map((item, i) => {
                const pinned = pins.includes(item.href);
                const on = isActive(pathname, item.href);
                return (
                  <li key={item.href} className="group relative">
                    <button
                      type="button"
                      onClick={() => onGo(item.href)}
                      aria-current={on ? "page" : undefined}
                      className={`flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-3 text-center text-[13px] leading-tight transition hover:-translate-y-0.5 hover:bg-page ${on ? "bg-accent-soft font-semibold" : ""}`}
                    >
                      <span className={`relative grid size-13 place-items-center rounded-2xl ${TINTS[i % TINTS.length]}`}>
                        <Icon name={item.icon} className="size-6" />
                        {item.href === "/approvals" && pendingApprovals > 0 ? (
                          <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-[#ef4444] px-1.5 text-[11px] leading-5 font-bold text-white">
                            {bnNumber(pendingApprovals)}
                          </span>
                        ) : null}
                      </span>
                      {item.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPin(item.href)}
                      disabled={!pinned && full}
                      aria-pressed={pinned}
                      aria-label={pinned ? say(`Take ${item.label} off the dock`, `${item.label} ডক থেকে সরান`) : say(`Keep ${item.label} in the dock`, `${item.label} ডকে রাখুন`)}
                      title={pinned ? say("Take off the dock", "ডক থেকে সরান") : full ? say(`The dock holds at most ${bnNumber(DOCK_MAX)} pages`, `ডকে সর্বোচ্চ ${bnNumber(DOCK_MAX)}টি পাতা`) : say("Keep in the dock", "ডকে রাখুন")}
                      className={`absolute top-1 right-1 grid size-7 place-items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-30 ${
                        pinned ? "bg-accent text-white" : "text-muted opacity-60 group-hover:opacity-100 hover:bg-card hover:text-accent focus-visible:opacity-100"
                      }`}
                    >
                      <Icon name="pin" className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {shown.length === 0 ? (
          <button type="button" onClick={onSearch} className="mt-6 w-full rounded-2xl border border-dashed border-line py-6 text-sm text-muted hover:text-accent">
            {say(`No page is called “${q.trim()}”. Press here to search students or receipts.`, `“${q.trim()}” নামে কোনো পাতা নেই। ছাত্র বা রসিদ খুঁজতে এখানে চাপুন।`)}
          </button>
        ) : null}

        <p className="mt-5 text-center text-xs text-muted">{say(`📌 keeps a page in the dock below (at most ${bnNumber(DOCK_MAX)}) · Ctrl K also finds students and receipts`, `📌 চাপলে পাতাটা নিচের ডকে থাকে (সর্বোচ্চ ${bnNumber(DOCK_MAX)}টি) · Ctrl K দিয়ে ছাত্র বা রসিদও খোঁজা যায়`)}</p>
      </div>
    </div>
  );
}
