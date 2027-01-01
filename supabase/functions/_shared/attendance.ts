// Staff attendance: what the face terminal's messages say (attendance-in), and what the
// principal's app may ask (app-api). Pure functions, tested in attendance_test.ts.

// button: the key pressed on the device before showing the face, if any.
export type Button = "in" | "out" | "break_out" | "break_in";
export type Punch = { no: string; name: string; at: string; button: Button | null };

// Hikvision's access control events: major 5 is "event", and these minors say that someone was let
// in by card, fingerprint, face, PIN or a mix of them. The rest (a stranger's face, an expired
// card, a door left open) are nobody's attendance.
const PASSED = new Set([1, 2, 38, 40, 43, 46, 54, 57, 60, 63, 66, 69, 72, 75, 77, 101]);

// "Attendance Status" on the device. "undefined" is its word for none.
const BUTTONS: Record<string, Button> = {
  checkin: "in", checkout: "out", breakout: "break_out", breakin: "break_in", overtimein: "in", overtimeout: "out",
};

type Fields = { major: unknown; minor: unknown; no: unknown; name: unknown; at: unknown; status: unknown };

function punch(f: Fields): Punch | null {
  if (Number(f.major) !== 5 || !PASSED.has(Number(f.minor))) return null;
  const no = String(f.no ?? "").trim();
  if (!no || no.length > 40) return null;
  // The time on the device's own screen: its time zone setting is often left wrong.
  const at = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)/.exec(String(f.at ?? ""));
  const real = at !== null && !Number.isNaN(Date.parse(`${at[1]}T${at[2]}Z`));
  return { no, name: String(f.name ?? "").trim().slice(0, 100), at: real ? `${at[1]}T${at[2]}` : "1970-01-01T00:00:00", button: BUTTONS[String(f.status ?? "").trim().toLowerCase()] ?? null };
}

// Every whole JSON object in a text that also holds other things (the parts of a multipart body,
// pictures among them).
function objects(text: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  let from = text.indexOf("{");
  // An event is a few thousand letters and comes first: a body made to be slow is given up.
  let left = 300_000;
  while (from >= 0 && found.length < 50 && left > 0) {
    let depth = 0, quoted = false, end = -1;
    for (let i = from; i < text.length && i - from < 65536; i++, left--) {
      const c = text[i];
      if (quoted) {
        if (c === "\\") i++;
        else if (c === '"') quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        end = i;
        break;
      }
    }
    let next = from + 1;
    if (end > 0) {
      try {
        found.push(JSON.parse(text.slice(from, end + 1)));
        next = end + 1;
      } catch {
        // Not JSON: a brace inside a picture.
      }
    }
    // An event starts with a quoted name, so other braces are not worth a look.
    do {
      from = text.indexOf("{", next);
      next = from + 1;
    } while (from >= 0 && !/^\{\s*"/.test(text.slice(from, from + 40)));
  }
  return found;
}

const tag = (xml: string, name: string) =>
  new RegExp(`<${name}[^>]*>([^<]*)</${name}>`).exec(xml)?.[1]
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

// The people in one message from the device: JSON or XML, alone or in a multipart body. Empty for
// a heartbeat and for everything that is not attendance; beat says which.
export function readEvents(text: string): { punches: Punch[]; beat: boolean } {
  const all: Fields[] = [];
  let events = 0;
  for (const m of text.matchAll(/<EventNotificationAlert[\s\S]*?<\/EventNotificationAlert>/g)) {
    if (!m[0].includes("<AccessControllerEvent")) continue;
    events++;
    all.push({
      major: tag(m[0], "majorEventType"),
      minor: tag(m[0], "subEventType"),
      no: tag(m[0], "employeeNoString") ?? tag(m[0], "employeeNo"),
      name: tag(m[0], "name"),
      at: tag(m[0], "dateTime"),
      status: tag(m[0], "attendanceStatus"),
    });
  }
  if (all.length === 0 && text.includes('"AccessControllerEvent"')) {
    for (const o of objects(text)) {
      const a = o.AccessControllerEvent as Record<string, unknown> | undefined;
      if (!a || typeof a !== "object") continue;
      events++;
      all.push({ major: a.majorEventType, minor: a.subEventType, no: a.employeeNoString ?? a.employeeNo, name: a.name, at: o.dateTime, status: a.attendanceStatus });
    }
  }
  return { punches: all.map(punch).filter((p) => p !== null), beat: events === 0 };
}

// The secret at the end of the device's address, as the database keeps it.
export async function keyHash(pathname: string): Promise<string | null> {
  const key = /\/attendance-in\/([a-z0-9]{32})\/?$/.exec(pathname)?.[1];
  if (!key) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// What the principal's app may ask (my-…: what one of the staff may), with the fields each takes. The database function
// attendance_<action> checks the values and who asks.
const text = (v: unknown) => typeof v === "string" && v.length <= 300;
const whole = (v: unknown) => typeof v === "number" && Number.isInteger(v);
const flag = (v: unknown) => typeof v === "boolean";
const days = (v: unknown) => Array.isArray(v) && v.length <= 7 && v.every(whole);
const texts = (most: number) => (v: unknown) => Array.isArray(v) && v.length <= most && v.every(text);
const long = (v: unknown) => typeof v === "string" && v.length <= 1000;
export const ACTIONS: Record<string, Record<string, (v: unknown) => boolean>> = {
  "me": {},
  "profile": {},
  "day": { day: text },
  "month": { month: text },
  "person": { person: text, month: text },
  "insight": { month: text },
  "trend": { person: text, month: text },
  "save-phone": { token: text },
  "test-push": { token: text },
  "times": { month: text },
  "add-time": { person: text, day: text, at: text, button: text, why: text },
  "remove-time": { id: whole },
  "mark": { person: text, from: text, to: text, kind: text, came: text, went: text, why: text, leave_kind: text },
  "leave": { year: whole },
  "leave-person": { person: text, year: whole },
  "leave-count": { person: text, from: text, to: text, leave_kind: text },
  "answer-leave": { id: whole, allow: flag, why: text },
  "save-leave-ask": { on: flag },
  "save-leave": { year: whole, casual: whole, medical: whole },
  "save-leave-person": { person: text, year: whole, casual: whole, medical: whole, before_casual: whole, before_medical: whole },
  "settings": {},
  "save-hours": { starts: text, late_after: whole, ends: text, weekly_off: days },
  "save-week": { starts: texts(7), ends: texts(7), late_after: whole, weekly_off: days },
  "save-own-hours": { person: text, starts: texts(7), ends: texts(7), weekly_off: days },
  "save-looks": { once_min: whole, guess: flag },
  "save-tell": { absent_at: text, cut_off: flag, out_min: whole, early: flag, no_out: flag, summary: flag },
  "save-holiday": { from: text, to: text, title: text },
  "save-person": { id: text, name: text, post: text, phone: text, device_no: text },
  "remove-person": { id: text },
  "take-sign-in": { person: text },
  "save-web": { person: text, email: text },
  "save-me": { person: text },
  "tasks": {},
  "task": { id: whole },
  "give-task": { people: texts(200), title: text, things: texts(20), due: text, photo: flag, weekly: flag },
  "answer-task": { id: whole, ok: flag, why: text },
  "end-weekly": { id: whole },
  "remove-task": { id: whole },
  "task-month": { month: text },
  "give-tasks": { tasks: (v) => Array.isArray(v) && v.length <= 30, voice: text, hear: flag },
  "ahead": {},
  "voices": {},
  "voice": { id: text },
  "save-voice": { id: text, own: (v) => typeof v === "string" && v.length <= 8000 },
  "remove-voice": { id: text },
  "my-tasks": {},
  "my-task": { id: whole },
  "my-tick": { id: whole, on: flag },
  "my-send-task": { id: whole, comment: long },
  "my-remove-photo": { photo: text },
  "my-remove-voice": { id: whole },
  "my-more-time": { id: whole, due: text, why: text },
  "answer-time": { id: whole, ok: flag, why: text },
  "my-day": {},
  "my-month": { month: text },
  "my-leave": { year: whole },
  "my-count": { from: text, to: text, leave_kind: text },
  "my-ask": { from: text, to: text, leave_kind: text, why: text },
  "my-ask-back": { id: whole },
  "my-phone": { token: text },
  "my-out": { out: text, reason: text, note: text, until: text, not_back: flag },
  "my-out-late": { out: text, reason: text, note: text },
  "my-not-out": { out: text, why: text },
  "answer-out": { id: whole, ok: flag },
  "out-month": { month: text },
  "save-outs": { ask: flag, late_ask: flag, grace: whole, tell: flag, reasons: texts(20) },
};

// Whose phones hear at once of what was done: the principal's, or those of the staff the database
// function answered with.
export const WAKES: Record<string, "principal" | "staff"> = {
  "my-ask": "principal",
  "answer-leave": "staff",
  "give-task": "staff",
  "give-tasks": "staff",
  "answer-task": "staff",
  "my-send-task": "principal",
  "my-more-time": "principal",
  "answer-time": "staff",
  "my-not-out": "principal",
  "answer-out": "staff",
};

// The database answers these with the photos and recordings whose files are to be deleted.
export const DROPS_FILES = ["remove-task", "my-remove-photo", "my-remove-voice", "remove-voice"];

// A photo's place in the bucket, as the database gives it.
export const isPhotoPath = (v: unknown): v is string => typeof v === "string" && /^[0-9]{1,18}\/[0-9a-f-]{36}\.jpg$/.test(v);

export const PHOTO_MOST = 1024 * 1024;
export const isJpeg = (b: Uint8Array) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

// No 0/O, 1/I: it is read out or written down. 32 letters, so each random byte maps evenly.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function firstPassword(bytes: Uint8Array): string {
  const all = Array.from(bytes.slice(0, 8), (b) => LETTERS[b % 32]).join("");
  return `${all.slice(0, 4)}-${all.slice(4)}`;
}

// The database function's arguments; what is left out is null. Null when a value is of the wrong kind.
export function actionArgs(action: string, body: Record<string, unknown>): Record<string, unknown> | null {
  const args: Record<string, unknown> = {};
  for (const [field, fits] of Object.entries(ACTIONS[action])) {
    const v = body[field] ?? null;
    if (v !== null && !fits(v)) return null;
    args[`p_${field}`] = v;
  }
  return args;
}
