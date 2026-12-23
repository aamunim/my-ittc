import { bnDate, bnNumber, taka } from "@/lib/format";
import { plural, say } from "@/lib/say";

// A fee plan's saved versions: what each one changed against the one before it.

export type VersionItem = { fee_head_id: string; amount: number };
export type VersionInstallment = {
  seq: number;
  label: string;
  due_offset_days: number | null;
  due_on: string | null;
  items: VersionItem[];
};
export type PlanVersion = { version: number; name: string; course_id: string; total: number; installments: VersionInstallment[] };

// A version row's installments, read defensively: whatever cannot be read is left out.
export function readInstallments(json: unknown): VersionInstallment[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      seq: Number(x.seq) || 0,
      label: typeof x.label === "string" ? x.label : "",
      due_offset_days: typeof x.due_offset_days === "number" ? x.due_offset_days : null,
      due_on: typeof x.due_on === "string" ? x.due_on : null,
      items: Array.isArray(x.items)
        ? x.items
            .filter((i): i is Record<string, unknown> => !!i && typeof i === "object" && typeof i.fee_head_id === "string")
            .map((i) => ({ fee_head_id: i.fee_head_id as string, amount: Number(i.amount) || 0 }))
        : [],
    }))
    .sort((a, b) => a.seq - b.seq);
}

export function dueText(i: VersionInstallment): string {
  if (i.due_on) return bnDate(i.due_on);
  if (!i.due_offset_days) return say("On the day of admission", "ভর্তির দিন");
  return say(`${bnNumber(i.due_offset_days)} ${plural(bnNumber(i.due_offset_days), "day", "days")} after admission`, `ভর্তির ${bnNumber(i.due_offset_days)} দিন পর`);
}

function headTotals(v: PlanVersion): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of v.installments) for (const x of i.items) out.set(x.fee_head_id, (out.get(x.fee_head_id) ?? 0) + x.amount);
  return out;
}

// What `cur` changed against `prev`, as short Bangla lines. The first version was "made".
export function versionChanges(
  prev: PlanVersion | null,
  cur: PlanVersion,
  headName: Map<string, string>,
  courseName: Map<string, string>,
): string[] {
  if (!prev) return [say("The plan was made", "প্ল্যান তৈরি হয়েছে")];
  const out: string[] = [];
  if (prev.name !== cur.name) out.push(say(`Name: “${prev.name}” → “${cur.name}”`, `নাম: “${prev.name}” → “${cur.name}”`));
  if (prev.course_id !== cur.course_id)
    out.push(say(`Course: ${courseName.get(prev.course_id) ?? "?"} → ${courseName.get(cur.course_id) ?? "?"}`, `কোর্স: ${courseName.get(prev.course_id) ?? "?"} → ${courseName.get(cur.course_id) ?? "?"}`));
  const a = prev.installments;
  const b = cur.installments;
  if (a.length !== b.length) out.push(say(`Instalments: ${bnNumber(a.length)} → ${bnNumber(b.length)}`, `কিস্তি: ${bnNumber(a.length)}টি → ${bnNumber(b.length)}টি`));

  const ta = headTotals(prev);
  const tb = headTotals(cur);
  let totalsChanged = false;
  for (const h of new Set([...ta.keys(), ...tb.keys()])) {
    const x = ta.get(h) ?? 0;
    const y = tb.get(h) ?? 0;
    if (Math.abs(x - y) < 0.005) continue;
    totalsChanged = true;
    const name = headName.get(h) ?? say("Unknown fee", "অজানা ফি");
    if (x === 0) out.push(say(`${name} added: ${taka(y)}`, `${name} যোগ হয়েছে: ${taka(y)}`));
    else if (y === 0) out.push(say(`${name} removed (was ${taka(x)})`, `${name} বাদ গেছে (ছিল ${taka(x)})`));
    else out.push(`${name}: ${taka(x)} → ${taka(y)}`);
  }

  const n = Math.min(a.length, b.length);
  let dates = false;
  let labels = false;
  let split = false;
  for (let i = 0; i < n; i++) {
    if (a[i].due_on !== b[i].due_on || a[i].due_offset_days !== b[i].due_offset_days) dates = true;
    if (a[i].label !== b[i].label) labels = true;
    const key = (v: VersionInstallment) =>
      v.items
        .map((x) => `${x.fee_head_id}:${x.amount}`)
        .sort()
        .join(",");
    if (key(a[i]) !== key(b[i])) split = true;
  }
  if (dates) out.push(say("The instalment dates changed", "কিস্তির তারিখ বদলেছে"));
  if (labels) out.push(say("The instalment names changed", "কিস্তির নাম বদলেছে"));
  // A moved amount only matters when the head totals stayed the same.
  if (split && !totalsChanged && a.length === b.length) out.push(say("The amounts were divided differently among the instalments", "কিস্তিগুলোর মধ্যে টাকার ভাগ বদলেছে"));
  return out.length ? out : [say("Nothing changed (saved again)", "কিছু বদলায়নি (আবার সেভ করা হয়েছে)")];
}
