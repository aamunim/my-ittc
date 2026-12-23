"use client";

import { useState, useTransition } from "react";
import { Badge, Notice, Table } from "@/components/ui";
import { printSlips } from "@/components/password-slips";
import { LOGIN_STATE, type LoginState } from "@/lib/app-login";
import { bnNumber } from "@/lib/format";
import { plural, say } from "@/lib/say";
import { type BatchPasswordsState, createBatchPasswords } from "./app-login-actions";

const small = "inline-flex h-9 items-center rounded-lg border border-field bg-card px-3 text-sm hover:bg-page disabled:opacity-60";
const TONE = { ok: "ok", warn: "warn", bad: "bad", muted: "neutral" } as const;

export type BatchLoginRow = { id: string; code: string; name: string; state: LoginState };

export function BatchAppLogins({
  batchId,
  rows,
  canEdit,
  passwordOn,
}: {
  batchId: string;
  rows: BatchLoginRow[];
  canEdit: boolean;
  passwordOn: boolean;
}) {
  const [result, setResult] = useState<BatchPasswordsState>(undefined);
  const [blocked, setBlocked] = useState(false);
  const [pending, start] = useTransition();
  const missing = rows.filter((r) => r.state === "none").length;
  const count = (st: LoginState) => rows.filter((r) => r.state === st).length;

  const make = () => {
    if (!confirm(say(`New passwords will be made for ${bnNumber(missing)} ${plural(bnNumber(missing), "student", "students")}. They can be seen only once, right now, so print the slips at once. Make them?`, `${bnNumber(missing)} জন ছাত্রের জন্য নতুন পাসওয়ার্ড বানানো হবে। পাসওয়ার্ডগুলো শুধু এখন একবার দেখা যাবে, তাই সাথে সাথে স্লিপ প্রিন্ট করুন। বানাবেন?`))) return;
    start(async () => {
      setBlocked(false);
      setResult(await createBatchPasswords(batchId));
    });
  };
  const print = () => setBlocked(!printSlips(result?.slips ?? []));

  return (
    <div className="flex flex-col gap-3 text-sm">
      {!passwordOn ? (
        <Notice tone="warn">{say("Password sign-in to the app is off. The super admin can turn it on in Settings → App. You can give passwords before that.", "অ্যাপে পাসওয়ার্ড দিয়ে লগইন এখন বন্ধ। সুপার অ্যাডমিন সেটিং → অ্যাপ থেকে চালু করবেন। আগে থেকে পাসওয়ার্ড দিয়ে রাখা যায়।")}</Notice>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {(["own", "office", "none", "locked", "stopped"] as LoginState[]).map((st) =>
          count(st) > 0 ? (
            <Badge key={st} tone={TONE[LOGIN_STATE[st].tone]}>
              {LOGIN_STATE[st].label}: {bnNumber(count(st))}
            </Badge>
          ) : null,
        )}
      </div>
      {canEdit && missing > 0 ? (
        <div>
          <button type="button" className={small} disabled={pending} onClick={make}>
            {pending ? say("Making them…", "বানানো হচ্ছে…") : say(`Make passwords for those who have none (${bnNumber(missing)})`, `যাদের নেই তাদের পাসওয়ার্ড বানান (${bnNumber(missing)} জন)`)}
          </button>
        </div>
      ) : null}

      {result?.slips && result.slips.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {say(`${bnNumber(result.slips.length)} ${plural(bnNumber(result.slips.length), "password is", "passwords are")} ready. They can be seen only once, right now.`, `${bnNumber(result.slips.length)} জনের পাসওয়ার্ড তৈরি হয়েছে। শুধু এখন একবার দেখা যাবে।`)}
            </span>
            <button type="button" className={small} onClick={print}>
              {say("Print slips (A4)", "স্লিপ প্রিন্ট (A4)")}
            </button>
          </div>
          <Table>
            <thead>
              <tr>
                <th scope="col">{say("Roll", "রোল")}</th>
                <th scope="col">{say("Name", "নাম")}</th>
                <th scope="col">{say("Password", "পাসওয়ার্ড")}</th>
              </tr>
            </thead>
            <tbody>
              {result.slips.map((s) => (
                <tr key={s.code}>
                  <td className="font-mono">{s.code}</td>
                  <td>{s.name}</td>
                  <td className="font-mono">{s.password}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : null}
      {result?.failed ? <Notice tone="bad">{say(`Passwords for ${bnNumber(result.failed)} could not be made. Press again to make only theirs.`, `${bnNumber(result.failed)} জনের পাসওয়ার্ড বানানো যায়নি। আবার চাপলে শুধু তাদেরটা হবে।`)}</Notice> : null}
      {result?.left ? <Notice tone="warn">{say(`${bnNumber(result.left)} more to go. Print the slips, then press again.`, `আরও ${bnNumber(result.left)} জন বাকি। স্লিপ প্রিন্টের পর আবার চাপুন।`)}</Notice> : null}
      {result?.message ? <Notice tone="bad">{result.message}</Notice> : null}
      {blocked ? <Notice tone="bad">{say("The browser did not allow a new window. Allow pop-ups and try again.", "ব্রাউজার নতুন জানালা খুলতে দেয়নি। পপ-আপ চালু করে আবার চেষ্টা করুন।")}</Notice> : null}
    </div>
  );
}
