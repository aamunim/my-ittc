"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut } from "@/app/login/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { Toaster } from "@/components/toast";
import { CommandPalette } from "@/components/command-palette";
import { Icon } from "@/components/icons";
import { ScanListener } from "@/components/scan/scan-listener";
import { type NavGroup, isActive } from "@/lib/nav-items";

export type Till = { today: number; ratio: number | null };

const bn = (n: number) => new Intl.NumberFormat("bn-BD").format(n);
const takaText = (n: number) => `৳${bn(Math.round(n))}`;

function TillRing({ ratio }: { ratio: number | null }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const filled = Math.min(1, Math.max(0, ratio ?? 0));
  return (
    <svg viewBox="0 0 36 36" className="size-9.5 shrink-0" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="#ffffff22" strokeWidth="4" />
      <circle
        cx="18"
        cy="18"
        r={r}
        fill="none"
        stroke="#f2a600"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - filled)}
        transform="rotate(-90 18 18)"
      />
    </svg>
  );
}

function initial(name: string): string {
  return [...name.trim()][0] ?? "?";
}

// The sidebar ("রসিদের ফিতা"), the phone's bottom bar, and Ctrl K search, around every admin page.
export function AdminShell({
  groups,
  pendingApprovals,
  staffName,
  roleName,
  institution,
  till,
  collapsedAtStart,
  children,
}: {
  groups: NavGroup[];
  pendingApprovals: number;
  staffName: string;
  roleName: string;
  institution: string;
  till: Till | null;
  collapsedAtStart: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mini, setMini] = useState(collapsedAtStart);
  const [palette, setPalette] = useState(false);
  // The "more" sheet belongs to the page it was opened on, so moving to another page closes it.
  const [moreOn, setMoreOn] = useState<string | null>(null);
  const more = moreOn === pathname;
  const items = groups.flatMap((g) => g.items);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function toggleMini() {
    const next = !mini;
    setMini(next);
    document.cookie = `nav=${next ? "mini" : "full"}; path=/; max-age=31536000; samesite=lax`;
  }

  const badge = (href: string) =>
    href === "/approvals" && pendingApprovals > 0 ? (
      <span className="rounded-full bg-[#f47230] px-1.5 text-[11px] leading-[18px] font-bold text-white">
        {bn(pendingApprovals)}
        <span className="sr-only">টি অপেক্ষমাণ</span>
      </span>
    ) : null;

  const tabs = ["/", "/counter", "/students", "/approvals"].map((h) => items.find((i) => i.href === h)).filter((i) => i !== undefined);

  return (
    <div className="flex min-h-screen">
      <ScanListener />
      <aside
        aria-label="অ্যাডমিন মেনু"
        className={`ribbon sticky top-0 hidden h-screen shrink-0 flex-col py-4 pl-3.5 text-nav-ink transition-[width] duration-200 md:flex print:hidden ${mini ? "w-21" : "w-62"}`}
      >
        <button
          type="button"
          onClick={toggleMini}
          title={mini ? "মেনু বড় করুন" : "মেনু ছোট করুন"}
          aria-label={mini ? "মেনু বড় করুন" : "মেনু ছোট করুন"}
          className="absolute top-5.5 -right-3 z-10 grid size-6 place-items-center rounded-full border border-line bg-card text-ink shadow-sm hover:text-accent"
        >
          <Icon name={mini ? "expand" : "collapse"} className="size-3.5" />
        </button>

        <div className={`flex items-center gap-2.5 pr-4 ${mini ? "justify-center pr-5" : "pl-1"}`}>
          <span className="grid size-9.5 shrink-0 place-items-center rounded-xl bg-linear-135 from-[#2fb4d8] to-accent text-lg font-bold text-white shadow-lg">
            {initial(institution)}
          </span>
          {mini ? null : (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[15px] font-bold text-white">{institution}</div>
              <div className="text-xs text-nav-muted">অ্যাডমিন প্যানেল</div>
            </div>
          )}
        </div>

        {till ? (
          <div
            title={`আজকের আদায় ${takaText(till.today)}${till.ratio === null ? "" : `, গড় দিনের ${bn(Math.round(till.ratio * 100))}%`}`}
            className={`mt-3.5 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/6 px-3 py-2.5 ${mini ? "mr-5 justify-center px-0" : "mr-4.5 ml-1"}`}
          >
            <TillRing ratio={till.ratio} />
            {mini ? null : (
              <div className="min-w-0 leading-tight">
                <div className="text-[11.5px] text-nav-muted">আজকের ক্যাশবাক্স</div>
                <div className="text-base font-bold text-white">{takaText(till.today)}</div>
                {till.ratio !== null ? <div className="text-[11.5px] text-nav-muted">গড় দিনের {bn(Math.round(till.ratio * 100))}%</div> : null}
              </div>
            )}
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setPalette(true)}
          className={`mt-2 flex items-center gap-2 rounded-[10px] border border-white/8 bg-black/15 px-2.5 py-2 text-[13px] text-nav-muted hover:text-white ${mini ? "mr-5 justify-center" : "mr-4.5 ml-1"}`}
          title="খুঁজুন (Ctrl K)"
        >
          <Icon name="search" className="size-4" />
          {mini ? null : (
            <>
              খুঁজুন, যেকোনো পাতায়
              <kbd className="ml-auto rounded border border-white/15 px-1 font-mono text-[10.5px]">Ctrl K</kbd>
            </>
          )}
        </button>

        <nav className="mt-1.5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden pt-2 [scrollbar-width:none]">
          {groups.map((g) => (
            <div key={g.label}>
              {mini ? <div className="mx-auto my-2 mr-6 h-px bg-white/10" /> : <div className="px-2 pt-2 pb-1 text-[11.5px] tracking-wide text-nav-muted">{g.label}</div>}
              <ul>
                {g.items.map((item) => {
                  const on = isActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={on ? "page" : undefined}
                        title={mini ? item.label : undefined}
                        aria-label={mini ? (item.href === "/approvals" && pendingApprovals > 0 ? `${item.label}, ${bn(pendingApprovals)}টি অপেক্ষমাণ` : item.label) : undefined}
                        className={`nav-tab relative my-px flex items-center gap-2.75 rounded-l-xl py-1.5 text-[14.5px] ${mini ? "justify-center pr-3" : "pr-3 pl-2.5"} ${
                          on ? "bg-page font-semibold text-ink" : "text-nav-ink hover:bg-white/6"
                        }`}
                      >
                        <Icon name={item.icon} className={`size-4.75 shrink-0 ${on ? "text-accent" : "opacity-85"}`} />
                        {mini ? null : <span className="truncate">{item.label}</span>}
                        {mini ? (
                          pendingApprovals > 0 && item.href === "/approvals" ? (
                            <span className="absolute top-0.5 right-3.5 size-2 rounded-full bg-[#f47230]">
                              <span className="sr-only">{bn(pendingApprovals)}টি অপেক্ষমাণ</span>
                            </span>
                          ) : null
                        ) : (
                          <span className="mr-2 ml-auto">{badge(item.href)}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={`mt-2 flex items-center gap-2.5 rounded-2xl bg-white/5 p-2.5 ${mini ? "mr-5 flex-col" : "mr-4.5 ml-1"}`}>
          <span className="grid size-8.5 shrink-0 place-items-center rounded-full bg-[#f2a600] font-bold text-[#3a2800]" title={mini ? `${staffName} · ${roleName}` : undefined}>
            {initial(staffName)}
          </span>
          {mini ? null : (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13.5px] font-semibold text-white">{staffName}</div>
              <div className="truncate text-xs text-nav-muted">{roleName}</div>
            </div>
          )}
          <ThemeToggle className={`grid size-8 place-items-center rounded-lg text-nav-muted hover:bg-white/10 hover:text-white ${mini ? "" : "ml-auto"}`} />
          <form action={signOut}>
            <button type="submit" title="লগআউট" aria-label="লগআউট" className="grid size-8 place-items-center rounded-lg text-nav-muted hover:bg-white/10 hover:text-white">
              <Icon name="logout" className="size-4.5" />
            </button>
          </form>
        </div>
      </aside>

      <main className="mx-auto flex w-full max-w-[1240px] min-w-0 flex-col gap-6 px-4 pt-6 pb-24 sm:px-8 sm:pt-7 md:pb-10 print:p-0">{children}</main>

      {/* Phone: four buttons and "আরও" for the rest. */}
      <nav aria-label="অ্যাডমিন মেনু" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-card/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden">
        {tabs.map((t) => {
          const on = isActive(pathname, t.href);
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11.5px] ${on ? "text-accent" : "text-muted"}`}>
              <Icon name={t.icon} className="size-5.5" />
              {t.label.replace(" মোড", "")}
              {t.href === "/approvals" && pendingApprovals > 0 ? <span className="absolute top-1.5 right-[calc(50%-16px)] size-2 rounded-full bg-[#f47230]" /> : null}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMoreOn(pathname)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11.5px] text-muted">
          <Icon name="more" className="size-5.5" />
          আরও
        </button>
      </nav>

      {more ? (
        <div className="fixed inset-0 z-50 bg-nav/40 md:hidden" onClick={() => setMoreOn(null)}>
          <div className="ribbon-flat absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl p-4 pb-8 text-nav-ink" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <div className="leading-tight">
                <div className="font-semibold text-white">{staffName}</div>
                <div className="truncate text-xs text-nav-muted">{roleName}</div>
              </div>
              <button type="button" onClick={() => setMoreOn(null)} aria-label="বন্ধ করুন" className="grid size-9 place-items-center rounded-full bg-white/10">
                <Icon name="x" className="size-4.5" />
              </button>
            </div>
            <button type="button" onClick={() => { setMoreOn(null); setPalette(true); }} className="mb-2 flex w-full items-center gap-2 rounded-xl bg-black/20 px-3 py-2.5 text-sm text-nav-muted">
              <Icon name="search" className="size-4" /> খুঁজুন
            </button>
            {groups.map((g) => (
              <div key={g.label}>
                <div className="px-1 pt-3 pb-1 text-[11.5px] text-nav-muted">{g.label}</div>
                <div className="grid grid-cols-3 gap-2">
                  {g.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-3 text-center text-[12.5px] ${isActive(pathname, item.href) ? "bg-page text-ink" : "bg-white/6"}`}
                    >
                      <Icon name={item.icon} className="size-5.5" />
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <ThemeToggle
              withLabel
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2.5 text-sm"
            />
            <form action={signOut} className="mt-2">
              <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2.5 text-sm">
                <Icon name="logout" className="size-4" /> লগআউট
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {palette ? <CommandPalette items={items} onClose={() => setPalette(false)} /> : null}
      <Toaster />
    </div>
  );
}
