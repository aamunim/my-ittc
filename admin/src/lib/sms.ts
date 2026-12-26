import { say } from "@/lib/say";

// SMS: provider presets, message parts and the preview on the panel. The database fills in the
// real messages (queue_due_reminders); the preview here uses the same placeholders.

/**
 * Send addresses of some Bangladeshi providers, to start from. Check each against the
 * provider's own API page before switching SMS on: providers change their addresses.
 */
export const SMS_PROVIDERS = [
  {
    key: "bulksmsdhaka",
    name: "Bulk SMS Dhaka",
    url: "https://bulksmsdhaka.net/api/sendtext?apikey={api_key}&callerID={sender}&number={to}&message={message}",
    method: "GET",
    // Only an accepted message has an id; refusals also answer HTTP 200.
    success: '"message_id"',
    countryCode: false,
  },
  {
    key: "bulksmsbd",
    name: "BulkSMSBD",
    url: "http://bulksmsbd.net/api/smsapi?api_key={api_key}&type=text&number={to}&senderid={sender}&message={message}",
    method: "GET",
    success: '"response_code":202',
    countryCode: true,
  },
  {
    key: "alpha",
    name: "Alpha SMS (sms.net.bd)",
    url: "https://api.sms.net.bd/sendsms?api_key={api_key}&msg={message}&to={to}",
    method: "GET",
    success: '"error":0',
    countryCode: true,
  },
  {
    key: "greenweb",
    name: "Greenweb (bdbulksms.net)",
    url: "https://api.bdbulksms.net/api.php?token={api_key}&to={to}&message={message}",
    method: "POST",
    success: "Ok",
    countryCode: false,
  },
] as const;

/** The most people one list may have (queue_due_reminders). */
export const SMS_AT_ONCE = 500;

export const SMS_PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "{name}", get label() {
    return say("The student's name", "স্টুডেন্টের নাম");
  } },
  { key: "{id}", label: "Student ID" },
  { key: "{due}", get label() {
    return say("Total dues", "মোট বকেয়া");
  } },
  { key: "{overdue}", get label() {
    return say("Overdue", "মেয়াদোত্তীর্ণ");
  } },
  { key: "{next_date}", get label() {
    return say("Date of the next instalment", "পরের কিস্তির তারিখ");
  } },
  { key: "{next_amount}", get label() {
    return say("Amount of the next instalment", "পরের কিস্তির টাকা");
  } },
  { key: "{course}", get label() {
    return say("Course", "কোর্স");
  } },
  { key: "{batch}", get label() {
    return say("Batch", "ব্যাচ");
  } },
  { key: "{institution}", get label() {
    return say("The college's name", "প্রতিষ্ঠানের নাম");
  } },
  { key: "{link}", get label() {
    return say("Link to pay online", "অনলাইনে টাকা দেওয়ার লিংক");
  } },
];

/** As the database counts: plain English 160 a part (153 when split), Bangla 70 (67). */
export function smsParts(text: string): number {
  const n = [...text].length;
  if (n === 0) return 0;
  if (/^[\x20-\x7e\n]*$/.test(text)) return n <= 160 ? 1 : Math.ceil(n / 153);
  return n <= 70 ? 1 : Math.ceil(n / 67);
}

const BN = "০১২৩৪৫৬৭৮৯";
const bnDigits = (s: string) => s.replace(/\d/g, (d) => BN[Number(d)]);
/** 12500 -> ১২,৫০০, as the database writes amounts. */
export function bnTakaPlain(n: number): string {
  return bnDigits(Math.round(n).toLocaleString("en-US"));
}

export type PreviewData = {
  name: string;
  id: string;
  due: number;
  overdue: number;
  nextDate: string | null; // YYYY-MM-DD
  nextAmount: number | null;
  course: string;
  batch: string;
  institution: string;
  link: string;
};

/** The template filled in for one student, as the database will (spaces folded, trimmed). */
export function fillTemplate(template: string, d: PreviewData): string {
  const date = d.nextDate ? bnDigits(`${d.nextDate.slice(8, 10)}/${d.nextDate.slice(5, 7)}/${d.nextDate.slice(0, 4)}`) : "";
  const map: Record<string, string> = {
    "{name}": d.name,
    "{id}": d.id,
    "{due}": bnTakaPlain(d.due),
    "{overdue}": bnTakaPlain(d.overdue),
    "{next_date}": date,
    "{next_amount}": d.nextAmount === null ? "" : bnTakaPlain(d.nextAmount),
    "{course}": d.course,
    "{batch}": d.batch,
    "{institution}": d.institution,
    "{link}": d.link,
  };
  let out = template;
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
  return out.replace(/[ \t]+/g, " ").trim();
}

export const SKIP_REASONS: Record<string, string> = {
  get archived() {
    return say("Archived", "আর্কাইভ করা");
  },
  get nothing_due() {
    return say("Nothing due", "বকেয়া নেই");
  },
  get no_phone() {
    return say("No phone number", "ফোন নম্বর নেই");
  },
  get recent() {
    return say("Already sent one in the last 20 hours", "গত ২০ ঘণ্টায় একবার পাঠানো হয়েছে");
  },
};

export const SMS_STATUS: Record<string, { label: string; tone: "ok" | "bad" | "warn" | "neutral" }> = {
  queued: { get label() {
    return say("Waiting to be sent", "পাঠানোর অপেক্ষায়");
  }, tone: "warn" },
  sending: { get label() {
    return say("Being sent", "পাঠানো হচ্ছে");
  }, tone: "warn" },
  sent: { get label() {
    return say("Sent", "গেছে");
  }, tone: "ok" },
  failed: { get label() {
    return say("Not sent", "যায়নি");
  }, tone: "bad" },
};

/** Whether a send address template is usable: http(s), with the number and the message. */
export function validUrlTemplate(t: string): boolean {
  return /^https?:\/\//.test(t) && t.includes("{to}") && t.includes("{message}") && t.length <= 500;
}
