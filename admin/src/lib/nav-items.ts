import type { IconName } from "@/components/icons";
import type { StaffRole } from "@/lib/roles";
import { say } from "@/lib/say";

export type NavItem = { href: string; label: string; icon: IconName; roles?: readonly StaffRole[] };
export type NavGroup = { label: string; items: NavItem[] };

// The admin menu, in groups. roles: who sees the item (everyone when left out); the pages check
// again on their own.
export const NAV_GROUPS: NavGroup[] = [
  {
    get label() {
    return say("Daily work", "প্রতিদিনের কাজ");
  },
    items: [
      { href: "/", get label() {
    return say("Dashboard", "ড্যাশবোর্ড");
  }, icon: "home" },
      { href: "/counter", get label() {
    return say("Counter mode", "কাউন্টার মোড");
  }, icon: "cash", roles: ["super_admin", "accounts", "cashier"] },
      { href: "/students", get label() {
    return say("Students", "স্টুডেন্ট");
  }, icon: "users" },
      { href: "/receipts", get label() {
    return say("Receipts", "রসিদ");
  }, icon: "receipt" },
      { href: "/approvals", get label() {
    return say("Approvals", "অনুমোদন");
  }, icon: "check" },
      { href: "/exams", get label() {
    return say("Exams and admit cards", "পরীক্ষা ও প্রবেশপত্র");
  }, icon: "pen" },
      { href: "/scan", get label() {
    return say("Scanner", "স্ক্যানার");
  }, icon: "scan" },
    ],
  },
  {
    get label() {
    return say("Accounts", "হিসাব");
  },
    items: [
      { href: "/reports", get label() {
    return say("Reports", "রিপোর্ট");
  }, icon: "chart" },
      { href: "/bank", get label() {
    return say("Bank deposits", "ব্যাংকে জমা");
  }, icon: "money", roles: ["super_admin", "accounts", "cashier"] },
      { href: "/online-payments", get label() {
    return say("Online payments", "অনলাইন পেমেন্ট");
  }, icon: "globe" },
      { href: "/sms", get label() {
    return say("Due reminders (SMS)", "বকেয়ার SMS");
  }, icon: "message", roles: ["super_admin", "accounts"] },
      { href: "/fees", get label() {
    return say("Fee setup", "ফি সেটআপ");
  }, icon: "fee" },
      { href: "/courses", get label() {
    return say("Courses and batches", "কোর্স ও ব্যাচ");
  }, icon: "book" },
    ],
  },
  {
    get label() {
    return say("Printing and data", "ছাপা ও তথ্য");
  },
    items: [
      { href: "/receipt-designer", get label() {
    return say("Receipt designer", "রিসিট ডিজাইনার");
  }, icon: "pen", roles: ["super_admin", "accounts"] },
      { href: "/id-cards", get label() {
    return say("ID cards", "আইডি কার্ড");
  }, icon: "card", roles: ["super_admin", "accounts"] },
      { href: "/import", get label() {
    return say("Import students", "ছাত্র ইমপোর্ট");
  }, icon: "upload", roles: ["super_admin", "accounts"] },
    ],
  },
  {
    get label() {
    return say("Control", "নিয়ন্ত্রণ");
  },
    items: [
      { href: "/audit", get label() {
    return say("Audit log", "অডিট লগ");
  }, icon: "eye", roles: ["super_admin", "accounts"] },
      { href: "/staff", get label() {
    return say("Staff", "স্টাফ");
  }, icon: "shield", roles: ["super_admin"] },
      { href: "/security", get label() {
    return say("Security", "নিরাপত্তা");
  }, icon: "lock", roles: ["super_admin"] },
      { href: "/settings", get label() {
    return say("Settings", "সেটিং");
  }, icon: "gear", roles: ["super_admin"] },
    ],
  },
];

/** The groups with only the items this role sees; empty groups dropped. */
export function navFor(role: StaffRole): NavGroup[] {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(role)) })).filter((g) => g.items.length > 0);
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

// ---------------------------------------------------------------------------------------------
// The dock: the pages a staff member pinned, kept in a cookie on this computer ("dock").
// ---------------------------------------------------------------------------------------------
export const DOCK_COOKIE = "dock";
export const DOCK_MAX = 7;
const DOCK_DEFAULT = ["/", "/counter", "/students", "/receipts", "/approvals", "/reports"];

/** The pinned pages from the cookie, only those this role sees, in order, without repeats. */
export function dockFrom(cookie: string | undefined, items: NavItem[]): NavItem[] {
  const byHref = new Map(items.map((i) => [i.href, i]));
  const wanted = cookie === undefined ? DOCK_DEFAULT : cookie.split(",").map((h) => decodeURIComponent(h.trim()));
  const out: NavItem[] = [];
  for (const href of wanted) {
    const item = byHref.get(href);
    if (item && !out.includes(item)) out.push(item);
    if (out.length === DOCK_MAX) break;
  }
  return out;
}

/** The cookie's value for these pages. */
export function dockCookie(hrefs: string[]): string {
  return hrefs.slice(0, DOCK_MAX).map(encodeURIComponent).join(",");
}

/** Pin a page (to the end) or unpin it. A full dock pins nothing more. */
export function togglePin(hrefs: string[], href: string): string[] {
  if (hrefs.includes(href)) return hrefs.filter((h) => h !== href);
  return hrefs.length >= DOCK_MAX ? hrefs : [...hrefs, href];
}

/** The menu item a page belongs to (the longest match), for the dock's "you are here". */
export function currentItem(pathname: string, items: NavItem[]): NavItem | undefined {
  return items.filter((i) => isActive(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0];
}
