// The student app's helpline numbers: what the settings form accepts.
import { toAsciiDigits } from "@/lib/money";
import { say } from "@/lib/say";

export type Helpline = { id: string; title: string; name: string | null; phone: string; sort_order: number; active: boolean };

export function parseHelpline(form: FormData): { value: Omit<Helpline, "id"> } | { message: string } {
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const title = text("title");
  if (!title || title.length > 40) return { message: say("Write the position (at most 40 characters).", "পদবি লিখুন (সর্বোচ্চ ৪০ অক্ষর)।") };
  const name = text("name");
  if (name.length > 60) return { message: say("The name can be at most 60 characters.", "নাম সর্বোচ্চ ৬০ অক্ষর।") };
  const phone = toAsciiDigits(text("phone")).replace(/[\s()-]/g, "");
  if (!/^\+?[0-9]{3,15}$/.test(phone)) return { message: say("Enter the phone number correctly.", "ফোন নম্বরটি ঠিক করে লিখুন।") };
  const order = Number(toAsciiDigits(text("sort_order") || "0"));
  if (!Number.isInteger(order) || order < 0 || order > 999) return { message: say("The order must be from 0 to 999.", "ক্রম ০ থেকে ৯৯৯-এর মধ্যে দিন।") };
  return { value: { title, name: name || null, phone, sort_order: order, active: form.get("active") === "on" } };
}
