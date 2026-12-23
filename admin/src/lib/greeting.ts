import { locale } from "@/lib/format";
import { say } from "@/lib/say";

// The sign-in page's greeting and date, by the clock in Dhaka (the server runs elsewhere).

const DHAKA = "Asia/Dhaka";

// "শুভ সকাল" and so on.
export function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: DHAKA }).format(now));
  if (hour >= 5 && hour < 12) return say("Good morning", "শুভ সকাল");
  if (hour >= 12 && hour < 17) return say("Good afternoon", "শুভ দুপুর");
  if (hour >= 17 && hour < 20) return say("Good evening", "শুভ সন্ধ্যা");
  return say("Good night", "শুভ রাত্রি");
}

export function today(now: Date): string {
  return new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: DHAKA }).format(now);
}

