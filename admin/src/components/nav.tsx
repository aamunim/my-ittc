"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { StaffRole } from "@/lib/roles";

type Item = { href: string; label: string; roles?: readonly StaffRole[]; soon?: boolean };

const ITEMS: Item[] = [
  { href: "/", label: "ড্যাশবোর্ড" },
  { href: "/counter", label: "কাউন্টার মোড", roles: ["super_admin", "accounts", "cashier"] },
  { href: "/students", label: "স্টুডেন্ট" },
  { href: "/courses", label: "কোর্স ও ব্যাচ" },
  { href: "/fees", label: "ফি সেটআপ" },
  { href: "/approvals", label: "অনুমোদন" },
  { href: "/reports", label: "রিপোর্ট" },
  { href: "/receipt-designer", label: "রিসিট ডিজাইনার", roles: ["super_admin", "accounts"] },
  { href: "/id-cards", label: "আইডি কার্ড", roles: ["super_admin", "accounts"] },
  { href: "/import", label: "ছাত্র ইমপোর্ট", roles: ["super_admin", "accounts"] },
  { href: "/audit", label: "অডিট লগ", roles: ["super_admin", "accounts"] },
  { href: "/staff", label: "স্টাফ", roles: ["super_admin"] },
  { href: "/settings", label: "সেটিং", roles: ["super_admin"] },
];

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function Nav({ role, pendingApprovals = 0 }: { role: StaffRole; pendingApprovals?: number }) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => !i.roles || i.roles.includes(role));
  return (
    <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
      {items.map((item) => (
        <li key={item.href} className="shrink-0">
          {item.soon ? (
            <span
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-[15px] text-nav-muted"
              title="শীঘ্রই আসছে"
            >
              {item.label}
              <span className="rounded-full border border-nav-active px-1.5 text-[11px]">শীঘ্রই</span>
            </span>
          ) : (
            <Link
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className="block rounded-lg px-3 py-2.5 text-[15px] text-nav-ink hover:bg-nav-active aria-[current=page]:bg-nav-active aria-[current=page]:text-white"
            >
              {item.label}
              {item.href === "/approvals" && pendingApprovals > 0 ? (
                <span className="ml-2 rounded-full bg-bad px-1.5 text-[11px] font-semibold text-white">
                  {new Intl.NumberFormat("bn-BD").format(pendingApprovals)}
                  <span className="sr-only">টি অপেক্ষমাণ</span>
                </span>
              ) : null}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
