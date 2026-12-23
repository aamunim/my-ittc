// Discount rules: what a rule gives, the amount it suggests for a student, and the checks on
// the rule form. Pure functions, so they can be tested without a database.

import { bnNumber, taka } from "./format";
import { parseAmount, toAsciiDigits } from "./money";
import { say } from "@/lib/say";

export type RuleKind = "percent" | "fixed";

export type DiscountRule = {
  id: string;
  name: string;
  kind: RuleKind;
  value: number;
  fee_head_id: string | null;
  always_approve: boolean;
};

export function ruleKind(v: string): RuleKind {
  return v === "fixed" ? "fixed" : "percent";
}

// "১০%" or "৳৫০০".
export function ruleValueText(kind: RuleKind, value: number): string {
  return kind === "percent" ? `${bnNumber(value)}%` : taka(value);
}

// What the rule gives on what is due: a percent rounded down to a whole taka, or the fixed
// amount but never more than is due.
export function suggestedAmount(rule: Pick<DiscountRule, "kind" | "value">, due: number): number {
  if (!(due > 0)) return 0;
  if (rule.kind === "percent") return Math.floor((due * rule.value) / 100);
  return Math.min(rule.value, due);
}

// Due per fee head from a student's ledger rows (null key: all heads), each at most the whole
// balance. Only a guide for the form; the database checks the amount again.
export function headDues(
  rows: { fee_head_id: string | null; signed_amount: number | string | null }[],
  balance: number,
): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const r of rows) {
    if (!r.fee_head_id) continue;
    sums[r.fee_head_id] = (sums[r.fee_head_id] ?? 0) + Number(r.signed_amount ?? 0);
  }
  const cap = Math.max(0, balance);
  for (const k of Object.keys(sums)) sums[k] = Math.round(Math.max(0, Math.min(sums[k], cap)) * 100) / 100;
  return sums;
}

export type RuleValues = {
  name: string;
  note: string;
  kind: string;
  value: string;
  fee_head_id: string;
  always_approve: string;
  sort_order: string;
};
export type RuleErrors = Partial<Record<keyof RuleValues, string>>;
export type RuleRow = {
  name: string;
  note: string | null;
  kind: RuleKind;
  value: number;
  fee_head_id: string | null;
  always_approve: boolean;
  sort_order: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function checkRule(v: RuleValues): { ok: true; row: RuleRow } | { ok: false; errors: RuleErrors } {
  const errors: RuleErrors = {};
  const name = v.name.trim().replace(/\s+/g, " ");
  const note = v.note.trim().replace(/\s+/g, " ");
  if (!name) errors.name = say("Give the rule a name, such as Sibling discount.", "নিয়মের একটা নাম দিন, যেমন ভাই-বোন ছাড়।");
  else if (name.length > 60) errors.name = say("Keep it within 60 characters.", "৬০ অক্ষরের মধ্যে রাখুন।");
  if (note.length > 200) errors.note = say("Keep it within 200 characters.", "২০০ অক্ষরের মধ্যে রাখুন।");
  if (v.kind !== "percent" && v.kind !== "fixed") errors.kind = say("Choose per cent or a fixed amount.", "শতাংশ না নির্দিষ্ট টাকা, বাছুন।");
  const value = parseAmount(v.value);
  if (value === null || value <= 0) errors.value = say("Enter a number above zero.", "শূন্যের বেশি একটি সংখ্যা লিখুন।");
  else if (v.kind === "percent" && value > 100) errors.value = say("A percentage cannot be more than 100.", "শতাংশ ১০০-এর বেশি হতে পারে না।");
  if (v.fee_head_id && !UUID.test(v.fee_head_id)) errors.fee_head_id = say("The fee head was not found.", "ফি হেডটি পাওয়া যায়নি।");
  const sort = toAsciiDigits(v.sort_order.trim());
  const order = sort === "" ? 100 : Number(sort);
  if (!Number.isInteger(order) || order < 0 || order > 10000) errors.sort_order = say("A number from 0 to 10000.", "০ থেকে ১০০০০-এর মধ্যে একটি সংখ্যা।");
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    row: {
      name,
      note: note || null,
      kind: ruleKind(v.kind),
      value: value ?? 0,
      fee_head_id: v.fee_head_id || null,
      always_approve: v.always_approve === "on" || v.always_approve === "true",
      sort_order: order,
    },
  };
}
