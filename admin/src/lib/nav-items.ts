import type { IconName } from "@/components/icons";
import type { StaffRole } from "@/lib/roles";

export type NavItem = { href: string; label: string; icon: IconName; roles?: readonly StaffRole[] };
export type NavGroup = { label: string; items: NavItem[] };

// The admin menu, in groups. roles: who sees the item (everyone when left out); the pages check
// again on their own.
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "প্রতিদিনের কাজ",
    items: [
      { href: "/", label: "ড্যাশবোর্ড", icon: "home" },
      { href: "/counter", label: "কাউন্টার মোড", icon: "cash", roles: ["super_admin", "accounts", "cashier"] },
      { href: "/students", label: "স্টুডেন্ট", icon: "users" },
      { href: "/receipts", label: "রসিদ", icon: "receipt" },
      { href: "/approvals", label: "অনুমোদন", icon: "check" },
      { href: "/scan", label: "স্ক্যানার", icon: "scan" },
    ],
  },
  {
    label: "হিসাব",
    items: [
      { href: "/reports", label: "রিপোর্ট", icon: "chart" },
      { href: "/bank", label: "ব্যাংকে জমা", icon: "money", roles: ["super_admin", "accounts", "cashier"] },
      { href: "/sms", label: "বকেয়ার SMS", icon: "message", roles: ["super_admin", "accounts"] },
      { href: "/fees", label: "ফি সেটআপ", icon: "fee" },
      { href: "/courses", label: "কোর্স ও ব্যাচ", icon: "book" },
    ],
  },
  {
    label: "ছাপা ও তথ্য",
    items: [
      { href: "/receipt-designer", label: "রিসিট ডিজাইনার", icon: "pen", roles: ["super_admin", "accounts"] },
      { href: "/id-cards", label: "আইডি কার্ড", icon: "card", roles: ["super_admin", "accounts"] },
      { href: "/import", label: "ছাত্র ইমপোর্ট", icon: "upload", roles: ["super_admin", "accounts"] },
    ],
  },
  {
    label: "নিয়ন্ত্রণ",
    items: [
      { href: "/audit", label: "অডিট লগ", icon: "eye", roles: ["super_admin", "accounts"] },
      { href: "/staff", label: "স্টাফ", icon: "shield", roles: ["super_admin"] },
      { href: "/security", label: "নিরাপত্তা", icon: "lock", roles: ["super_admin"] },
      { href: "/settings", label: "সেটিং", icon: "gear", roles: ["super_admin"] },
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
