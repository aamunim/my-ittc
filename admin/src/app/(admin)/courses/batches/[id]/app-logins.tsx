"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppLinkField, useAppLink } from "@/components/app-link-field";
import { type Slip, linkQr, printSignList, printSlips, slipWhatsApp } from "@/components/password-slips";
import { Badge, Notice, Table, btn, inputClass } from "@/components/ui";
import { LOGIN_STATE, type LoginState } from "@/lib/app-login";
import { bnNumber } from "@/lib/format";
import { plural, say } from "@/lib/say";
import { createBatchPasswords } from "./app-login-actions";

const small = "inline-flex h-9 items-center rounded-lg border border-field bg-card px-3 text-sm hover:bg-page disabled:opacity-60";
const TONE = { ok: "ok", warn: "warn", bad: "bad", muted: "neutral" } as const;
const AT_ONCE = 20; // as in the server action

export type BatchLoginRow = { id: string; code: string; name: string; phone: string | null; state: LoginState; entered: boolean };

export function BatchAppLogins({
  batchId,
  batchName,
  rows,
  canEdit,
  passwordOn,
}: {
  batchId: string;
  batchName: string;
  rows: BatchLoginRow[];
  canEdit: boolean;
  passwordOn: boolean;
}) {
  const router = useRouter();
  const { link } = useAppLink();
  // Passwords made since the page was opened, by roll number. They live only here.
  const [made, setMade] = useState<Record<string, Slip>>({});
  const [printed, setPrinted] = useState(true);
  const [going, setGoing] = useState<{ done: number; of: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [find, setFind] = useState("");

  const slips = Object.values(made).sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  const count = (st: LoginState) => rows.filter((r) => r.state === st).length;
  const missing = rows.filter((r) => r.state === "none");
  const waiting = rows.filter((r) => r.state === "office" && !made[r.code]);
  const out = rows.filter((r) => !r.entered && r.state !== "stopped");
  const q = find.trim().toLowerCase();
  const shown = q ? out.filter((r) => `${r.code} ${r.name} ${r.phone ?? ""}`.toLowerCase().includes(q)) : out;

  // The passwords cannot be seen again: ask before the page is closed.
  const guard = going !== null || !printed;
  useEffect(() => {
    if (!guard) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [guard]);

  const make = async (who: BatchLoginRow[], mode: "new" | "again") => {
    setProblem(null);
    setGoing({ done: 0, of: who.length });
    let failed = 0;
    for (let i = 0; i < who.length; i += AT_ONCE) {
      try {
        const r = await createBatchPasswords(batchId, who.slice(i, i + AT_ONCE).map((x) => x.id), mode);
        if (r?.slips?.length) {
          const got = Object.fromEntries(r.slips.map((s) => [s.code, s]));
          setMade((m) => ({ ...m, ...got }));
          if (who.length > 1) setPrinted(false);
        }
        failed += r?.failed ?? 0;
        if (r?.message) {
          setProblem(r.message);
          break;
        }
      } catch {
        setProblem(say("The connection was lost part-way. Those already listed are ready; print them, then press again for the rest.", "মাঝপথে সংযোগ কেটে গেছে। তালিকায় যাঁরা এসেছেন তাঁদেরটা তৈরি; সেগুলো প্রিন্ট করে বাকিদের জন্য আবার চাপুন।"));
        break;
      }
      setGoing({ done: Math.min(i + AT_ONCE, who.length), of: who.length });
    }
    if (failed) setProblem(say(`Passwords for ${bnNumber(failed)} could not be made. Press again to make only theirs.`, `${bnNumber(failed)} জনের পাসওয়ার্ড বানানো যায়নি। আবার চাপলে শুধু তাঁদেরটা হবে।`));
    setGoing(null);
    router.refresh();
  };
  const makeMissing = () => {
    const n = bnNumber(missing.length);
    if (!confirm(say(`New passwords will be made for ${n} ${plural(n, "student", "students")}. They can be seen only once, until this page is closed, so print the slips at once. Make them?`, `${n} জন ছাত্রের নতুন পাসওয়ার্ড তৈরি হবে। এগুলো একবারই দেখা যাবে, এই পাতা বন্ধ করা পর্যন্ত, তাই সাথে সাথে স্লিপ প্রিন্ট করবেন। বানাবেন?`))) return;
    void make(missing, "new");
  };
  const makeAgain = () => {
    const n = bnNumber(waiting.length);
    if (!confirm(say(`Only for lost slips. The slips already given to these ${n} will stop working, and new ones must be given. Go on?`, `শুধু স্লিপ হারিয়ে গেলে করবেন। এই ${n} জনকে আগে দেওয়া স্লিপ আর চলবে না, নতুন স্লিপ দিতে হবে। করবেন?`))) return;
    void make(waiting, "again");
  };
  const makeOne = (r: BatchLoginRow) => {
    if (r.state !== "none" && !confirm(say(`The slip given to ${r.code} before will stop working. Make a new password?`, `${r.code}-কে আগে দেওয়া স্লিপ আর চলবে না। নতুন পাসওয়ার্ড বানাবেন?`))) return;
    void make([r], r.state === "none" ? "new" : "again");
  };
  const blocked = () => setProblem(say("The browser did not allow a new window. Allow pop-ups and try again.", "ব্রাউজার নতুন জানালা খুলতে দেয়নি। পপ-আপ চালু করে আবার চেষ্টা করুন।"));
  const print = async () => {
    setProblem(null);
    if (printSlips(slips, await linkQr(link).catch(() => null))) setPrinted(true);
    else blocked();
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      {!passwordOn ? (
        <Notice tone="warn">{say("Password sign-in to the app is off. The super admin can turn it on in Settings → App. You can give passwords before that.", "অ্যাপে পাসওয়ার্ড দিয়ে লগইন এখন বন্ধ। সুপার অ্যাডমিন সেটিং → অ্যাপ থেকে চালু করতে পারেন। তার আগেও পাসওয়ার্ড দিয়ে রাখা যায়।")}</Notice>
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

      {canEdit ? (
        <>
          <div className="max-w-xl">
            <AppLinkField />
          </div>
          <div className="flex flex-wrap gap-2">
            {missing.length > 0 ? (
              <button type="button" className={btn.primary} disabled={going !== null} onClick={makeMissing}>
                {say(`Make passwords for all who have none (${bnNumber(missing.length)})`, `যাদের নেই তাদের সবার পাসওয়ার্ড বানান (${bnNumber(missing.length)})`)}
              </button>
            ) : null}
            <button type="button" className={btn.secondary} onClick={() => (printSignList(batchName, rows) ? null : blocked())}>
              {say("Print the signature list", "সই নেওয়ার তালিকা প্রিন্ট")}
            </button>
            {waiting.length > 0 ? (
              <button type="button" className={btn.secondary} disabled={going !== null} onClick={makeAgain}>
                {say(`Slips lost: make them again (${bnNumber(waiting.length)})`, `স্লিপ হারিয়েছে: আবার বানান (${bnNumber(waiting.length)})`)}
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      {going ? (
        <div role="status" className="flex flex-col gap-1">
          <span>{say(`Making them: ${bnNumber(going.done)} of ${bnNumber(going.of)}. Do not close the page.`, `বানানো হচ্ছে: ${bnNumber(going.of)} জনের মধ্যে ${bnNumber(going.done)}। পাতা বন্ধ করবেন না।`)}</span>
          <progress className="w-full max-w-xl accent-accent" value={going.done} max={going.of} />
        </div>
      ) : null}
      {problem ? <Notice tone="bad">{problem}</Notice> : null}

      {slips.length > 0 && !going ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent bg-accent-soft p-3">
          <span>
            {say(`${bnNumber(slips.length)} ${plural(bnNumber(slips.length), "slip is", "slips are")} ready. They are gone once this page is closed.`, `${bnNumber(slips.length)} জনের স্লিপ তৈরি। এই পাতা বন্ধ করলে আর পাওয়া যাবে না।`)}
            {!link ? <span className="block text-[13px] text-muted">{say("No link above, so the slips will have no QR.", "ওপরে লিংক নেই, তাই স্লিপে QR থাকবে না।")}</span> : null}
          </span>
          <button type="button" className={btn.primary} onClick={print}>
            {say("Print slips (A4)", "স্লিপ প্রিন্ট (A4)")}
          </button>
        </div>
      ) : null}

      {out.length > 0 ? (
        <details className="rounded-xl border border-line" open={slips.length > 0 && slips.length <= 3 ? true : undefined}>
          <summary className="cursor-pointer p-3 font-medium">{say(`Not in the app yet (${bnNumber(out.length)})`, `এখনো অ্যাপে ঢোকেননি (${bnNumber(out.length)})`)}</summary>
          <div className="flex flex-col gap-3 border-t border-line p-3">
            <p className="text-[13px] text-muted">{say("WhatsApp opens with the message written to the number shown; you press send. Check the number first.", "পাশের নম্বরে লেখা তৈরি অবস্থায় WhatsApp খুলবে, পাঠাবেন আপনি। আগে নম্বরটা মিলিয়ে নিন।")}</p>
            <input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              aria-label={say("Find by roll, name or mobile", "রোল, নাম বা মোবাইল দিয়ে খুঁজুন")}
              placeholder={say("Roll, name or mobile", "রোল, নাম বা মোবাইল")}
              className={`${inputClass} max-w-xs`}
            />
            <Table>
              <thead>
                <tr>
                  <th scope="col">{say("Student", "স্টুডেন্ট")}</th>
                  <th scope="col" className="hidden sm:table-cell">{say("Mobile", "মোবাইল")}</th>
                  <th scope="col">{say("Password", "পাসওয়ার্ড")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const slip = made[r.code];
                  const wa = slip ? slipWhatsApp(slip, r.phone, link) : null;
                  return (
                    <tr key={r.id}>
                      <td>
                        {r.name}
                        <div className="text-xs text-muted">
                          <span className="font-mono">{r.code}</span>
                          <span className="sm:hidden"> · {r.phone ?? say("no mobile", "মোবাইল নেই")}</span>
                        </div>
                      </td>
                      <td className="hidden font-mono sm:table-cell">{r.phone ?? "—"}</td>
                      <td>
                        {slip ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <b className="font-mono whitespace-nowrap">{slip.password}</b>
                            {wa ? (
                              <a href={wa} target="_blank" rel="noopener noreferrer" className={small}>
                                {say("Send on WhatsApp", "WhatsApp-এ পাঠান")}
                              </a>
                            ) : (
                              <span className="text-xs text-warn">{say("No good mobile number", "ঠিক মোবাইল নম্বর নেই")}</span>
                            )}
                          </div>
                        ) : canEdit ? (
                          <button type="button" className={small} disabled={going !== null || r.state === "locked"} onClick={() => makeOne(r)}>
                            {r.state === "none" ? say("Make a password", "পাসওয়ার্ড বানান") : say("New password", "নতুন পাসওয়ার্ড")}
                          </button>
                        ) : (
                          LOGIN_STATE[r.state].label
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
