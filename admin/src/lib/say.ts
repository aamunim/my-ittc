import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";

// The panel is in English. A staff member can turn it into Bangla: the choice is a cookie, and
// the root layout writes it on <html data-language> for the browser.
export const LANGUAGE_COOKIE = "panel_language";

/**
 * Is this page, action or route handler in Bangla? Works anywhere, without await, in server and
 * client code. Next's own request store is read because cookies() cannot be called from a plain
 * function. Outside a request the answer is English.
 */
export function inBangla(): boolean {
  if (typeof window !== "undefined") return document.documentElement.dataset.language === "bn";
  const store = workUnitAsyncStorage.getStore();
  return store?.type === "request" && store.cookies.get(LANGUAGE_COOKIE)?.value === "bn";
}

/** The words for the page: say("Save", "সেভ করুন"). Never at the top of a file: that runs only once. */
export function say(english: string, bangla: string): string {
  return inBangla() ? bangla : english;
}

/** plural("3", "day", "days"): the number may already be written for the page. English only. */
export function plural(n: number | string, one: string, more: string): string {
  return String(n).trim() === "1" ? one : more;
}

/** A fee head's name: both are always filled in. Receipts print the Bangla one. */
export function headLabel(h: { name_bn: string; name_en: string }): string {
  return say(h.name_en, h.name_bn);
}
