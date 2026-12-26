// The students page's filters, sort and view, read from and written back to the URL, so a
// filtered list can be shared, bookmarked and exported as it is.
import { BLOOD_GROUPS } from "@/lib/student-form";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Status = keyof typeof STUDENT_STATUS_NAMES;
export const SORTS = { code: "Student ID", get name() {
    return say("Name", "নাম");
  }, get due() {
    return say("Largest dues first", "বেশি বাকি আগে");
  }, get new() {
    return say("Newest admissions first", "নতুন ভর্তি আগে");
  } } as const;
export type Sort = keyof typeof SORTS;

export type ListParams = {
  q: string;
  course: string;
  batch: string;
  // "" is everyone but archived (the default tab); "all" is everyone.
  status: Status | "" | "all";
  money: "" | "due" | "overdue";
  noPhoto: boolean;
  noPlan: boolean;
  blood: string;
  sort: Sort;
  view: "table" | "cards";
  page: number;
  peek: string;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function readListParams(raw: Raw): ListParams {
  const status = one(raw.status);
  const money = one(raw.money);
  const blood = one(raw.blood);
  const sort = one(raw.sort);
  return {
    q: one(raw.q).trim().slice(0, 60),
    course: UUID.test(one(raw.course)) ? one(raw.course) : "",
    batch: UUID.test(one(raw.batch)) ? one(raw.batch) : "",
    status: status === "all" ? "all" : Object.hasOwn(STUDENT_STATUS_NAMES, status) && status !== "active" ? (status as Status) : "",
    money: money === "due" || money === "overdue" ? money : "",
    noPhoto: one(raw.photo) === "none",
    noPlan: one(raw.plan) === "none",
    blood: (BLOOD_GROUPS as readonly string[]).includes(blood) ? blood : "",
    sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : "code",
    view: one(raw.view) === "cards" ? "cards" : "table",
    page: Math.max(1, Math.min(10000, Number.parseInt(one(raw.page) || "1", 10) || 1)),
    peek: UUID.test(one(raw.peek)) ? one(raw.peek) : "",
  };
}

// The URL for these params with some changed. A change to what is listed goes back to page 1
// and closes the quick look.
export function listHref(p: ListParams, change: Partial<ListParams> = {}, path = "/students"): string {
  const listChanged = Object.keys(change).some((k) => k !== "page" && k !== "peek" && k !== "view");
  const n: ListParams = { ...p, ...(listChanged ? { page: 1, peek: "" } : {}), ...change };
  const sp = new URLSearchParams();
  if (n.q) sp.set("q", n.q);
  if (n.course) sp.set("course", n.course);
  if (n.batch) sp.set("batch", n.batch);
  if (n.status) sp.set("status", n.status);
  if (n.money) sp.set("money", n.money);
  if (n.noPhoto) sp.set("photo", "none");
  if (n.noPlan) sp.set("plan", "none");
  if (n.blood) sp.set("blood", n.blood);
  if (n.sort !== "code") sp.set("sort", n.sort);
  if (n.view !== "table") sp.set("view", n.view);
  if (n.page > 1) sp.set("page", String(n.page));
  if (n.peek) sp.set("peek", n.peek);
  const s = sp.toString();
  return s ? `${path}?${s}` : path;
}

export function hasFilters(p: ListParams): boolean {
  return Boolean(p.q || p.course || p.batch || p.money || p.noPhoto || p.noPlan || p.blood);
}

// wa.me wants the number with the country code and no plus.
export function whatsappLink(phone: string | null): string | null {
  return phone && /^01[3-9]\d{8}$/.test(phone) ? `https://wa.me/88${phone}` : null;
}

// A mobile number for a CSV: with a dash, or Excel takes it for a number and drops the first 0.
// The import reads it back the same.
export function csvPhone(phone: string | null | undefined): string {
  return phone ? phone.replace(/^(01\d{3})(\d{6})$/, "$1-$2") : "";
}

// One CSV field: quoted when it holds a comma, quote or line break; a leading = + - @ is
// defused so a spreadsheet does not run it as a formula.
export function csvField(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
