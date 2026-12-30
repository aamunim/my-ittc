"use client";

import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Notice, btn, inputClass } from "@/components/ui";
import { type ExamStatus, suggestion } from "@/lib/exams";
import { bnNumber } from "@/lib/format";
import { say } from "@/lib/say";
import { type Answer, acceptSuggested, allowCard, closeExam, decide, deleteExam, openExam, refreshList } from "../actions";

/** Runs an action, one at a time; what went wrong stays on the page, the rest is a short toast. */
function useRun() {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (job: () => Promise<Answer>, done?: () => void) =>
    start(async () => {
      setError(null);
      try {
        const r = await job();
        if (!r.ok) return setError(r.message);
        toast(r.message);
        done?.();
      } catch (e) {
        unstable_rethrow(e);
        setError(say("The server did not answer. Open the page again and see whether it was done.", "সার্ভারের উত্তর আসেনি। পাতাটি আবার খুলে দেখুন কাজটা হয়েছে কি না।"));
      }
    });
  return { busy, error, run };
}

export function OpenButton({ id, ready, question, note, label }: { id: string; ready: boolean; question: string; note: string; label: string }) {
  const { busy, error, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{ready ? note : say("Say yes to at least one student first.", "আগে অন্তত একজনকে হ্যাঁ বলুন।")}</p>
        <button type="button" disabled={busy || !ready} className={btn.primary} onClick={() => window.confirm(question) && run(() => openExam(id))}>
          {busy ? say("Please wait…", "অপেক্ষা করুন…") : label}
        </button>
      </div>
    </div>
  );
}

export function CloseButton({ id, close }: { id: string; close: boolean }) {
  const { busy, error, run } = useRun();
  return (
    <div className="flex flex-col items-end gap-2">
      <button type="button" disabled={busy} className={btn.secondary} onClick={() => (!close || window.confirm(say("Is the exam over? All its cards will shut.", "পরীক্ষা কি শেষ? এর সব কার্ড বন্ধ হয়ে যাবে।"))) && run(() => closeExam(id, close))}>
        {close ? say("The exam is over", "পরীক্ষা শেষ") : say("Run it again", "আবার চালু করুন")}
      </button>
      {error ? <span className="text-sm text-bad">{error}</span> : null}
    </div>
  );
}

export function DeleteButton({ id }: { id: string }) {
  const { busy, error, run } = useRun();
  return (
    <div className="flex flex-col items-end gap-2">
      <button type="button" disabled={busy} className={`${btn.secondary} text-bad`} onClick={() => window.confirm(say("Delete this exam and its list?", "এই পরীক্ষা ও তালিকা মুছবেন?")) && run(() => deleteExam(id))}>
        {say("Delete the draft", "খসড়া মুছুন")}
      </button>
      {error ? <span className="text-sm text-bad">{error}</span> : null}
    </div>
  );
}

export function SpecialPermission({ examId, studentId, given }: { examId: string; studentId: string; given: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useRun();
  if (given)
    return (
      <>
        <button type="button" disabled={busy} className={`${btn.link} text-bad`} onClick={() => window.confirm(say("Take the special permission back?", "বিশেষ অনুমতি তুলে নেবেন?")) && run(() => allowCard(examId, studentId, ""))}>
          {say("Take permission back", "অনুমতি তুলে নিন")}
        </button>
        {error ? <span className="text-[13px] text-bad">{error}</span> : null}
      </>
    );
  if (!open)
    return (
      <button type="button" className={btn.link} onClick={() => setOpen(true)}>
        {say("Special permission", "বিশেষ অনুমতি")}
      </button>
    );
  return (
    <form
      className="flex min-w-60 flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => allowCard(examId, studentId, reason),
          () => (setOpen(false), setReason("")),
        );
      }}
    >
      <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required autoFocus aria-label={say("Reason", "কারণ")} placeholder={say("Why (for example: will pay by the 20th)", "কেন (যেমন: ২০ তারিখে দেবে)")} className={inputClass} />
      {error ? <span className="text-[13px] text-bad">{error}</span> : null}
      <span className="flex gap-2">
        <button type="submit" disabled={busy || !reason.trim()} className={`${btn.primary} h-9! px-3! text-sm!`}>
          {say("Open the card", "কার্ড খুলুন")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={`${btn.secondary} h-9! px-3! text-sm!`}>
          {say("Leave it", "থাক")}
        </button>
      </span>
    </form>
  );
}

type Sitter = { id: string; code: string; name: string; attendance: number | null; maySit: boolean | null; reason: string | null; photo: string | null };

function SitRow({ s, exam, manage }: { s: Sitter; exam: { id: string; status: ExamStatus; min: number | null }; manage: boolean }) {
  const [reason, setReason] = useState(s.reason ?? "");
  const { busy, error, run } = useRun();
  const says = suggestion(s.attendance, exam.min);
  const locked = !manage || exam.status === "closed" || busy;
  const low = s.attendance !== null && exam.min !== null && s.attendance < exam.min;
  const choose = (yes: boolean) => run(() => decide(exam.id, s.id, yes, reason));
  const box = "h-11 rounded-lg border px-3.5 text-sm font-semibold whitespace-nowrap disabled:opacity-60";
  return (
    <tr className="max-md:flex max-md:flex-wrap max-md:items-center max-md:border-b max-md:border-line max-md:py-2 max-md:last:border-b-0">
      <td className="max-md:w-full">
        <span className="flex items-center gap-3">
          {s.photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
            <img src={s.photo} alt="" className="h-10 w-8.5 shrink-0 rounded-md object-cover" />
          ) : (
            <span aria-hidden className="grid h-10 w-8.5 shrink-0 place-items-center rounded-md border border-line bg-page text-muted">
              <Icon name="users" className="size-4" />
            </span>
          )}
          <span>
            <span className="font-semibold">{s.name}</span>
            <span className="block text-[13px] text-muted">{s.code}</span>
          </span>
        </span>
      </td>
      <td className="whitespace-nowrap">
        {s.attendance === null ? (
          <span className="text-muted">{say("No roll call yet", "এখনো হাজিরা নেই")}</span>
        ) : (
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-line">
              <span className={`block h-full rounded-full ${low ? "bg-[#c2570c]" : "bg-[#0f766e]"}`} style={{ width: `${s.attendance}%` }} />
            </span>
            <b>{bnNumber(s.attendance)}%</b>
          </span>
        )}
      </td>
      {exam.min === null ? null : <td>{says === null ? <Badge tone="warn">{say("You decide", "আপনি ঠিক করুন")}</Badge> : says ? <Badge tone="ok">{say("Suggested: may sit", "পরামর্শ: বসুক")}</Badge> : <Badge tone="bad">{say("Suggested: may not", "পরামর্শ: না বসুক")}</Badge>}</td>}
      <td>
        <span role="group" aria-label={say(`${s.name}: your decision`, `${s.name}: আপনার সিদ্ধান্ত`)} className="flex gap-2">
          <button type="button" disabled={locked} aria-pressed={s.maySit === true} onClick={() => s.maySit !== true && choose(true)} className={`${box} ${s.maySit === true ? "border-[#0f5132] bg-[#0f5132] text-white" : "border-field bg-card"}`}>
            {say("May sit", "বসবে")}
          </button>
          <button type="button" disabled={locked} aria-pressed={s.maySit === false} onClick={() => s.maySit !== false && choose(false)} className={`${box} ${s.maySit === false ? "border-[#a4262c] bg-[#a4262c] text-white" : "border-field bg-card"}`}>
            {say("May not", "বসবে না")}
          </button>
        </span>
      </td>
      <td className="min-w-56 max-md:w-full">
        {manage && exam.status !== "closed" ? (
          <span className="flex gap-2">
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} aria-label={say(`${s.name}: reason`, `${s.name}: কারণ`)} placeholder={low ? say("Needed to let them sit", "বসতে দিলে লিখতে হবে") : say("If any", "যদি থাকে")} className={inputClass} />
            {s.maySit !== null && reason.trim() !== (s.reason ?? "") ? (
              <button type="button" disabled={busy} onClick={() => choose(s.maySit === true)} className={btn.secondary}>
                {say("Save", "সেভ")}
              </button>
            ) : null}
          </span>
        ) : (
          s.reason
        )}
        {error ? (
          <span role="alert" className="mt-1 block text-[13px] text-bad">
            {error}
          </span>
        ) : null}
      </td>
    </tr>
  );
}

export function SitList({ exam, manage, rows, finish }: { exam: { id: string; status: ExamStatus; min: number | null }; manage: boolean; rows: Sitter[]; finish: ReactNode }) {
  const { busy, error, run } = useRun();
  const yes = rows.filter((r) => r.maySit === true).length;
  const no = rows.filter((r) => r.maySit === false).length;
  const wait = rows.length - yes - no;
  const suggested = rows.filter((r) => r.maySit === null && suggestion(r.attendance, exam.min) === true).length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">
            {say(`${bnNumber(yes)} may sit · ${bnNumber(no)} may not`, `${bnNumber(yes)} জন বসবে · ${bnNumber(no)} জন বসবে না`)}
            {wait ? <span className="text-warn">{say(` · ${bnNumber(wait)} wait for you`, ` · ${bnNumber(wait)} জন আপনার অপেক্ষায়`)}</span> : null}
          </p>
          <p className="text-sm text-muted">
            {exam.status === "open" ? say("A new yes is asked for the fee at once. A no takes an unpaid fee back.", "নতুন কাউকে হ্যাঁ বললে সাথে সাথে ফি চাওয়া হয়। না বললে বাকি ফি উঠে যায়।") : say("Only those who may sit are asked for the exam fee.", "যারা বসতে পারবে শুধু তাদের কাছেই পরীক্ষার ফি চাওয়া হয়।")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/exams/${exam.id}/export`} className={btn.secondary}>
            {say("Download Excel", "এক্সেল নামান")}
          </a>
          {manage && exam.status !== "closed" ? (
            <>
              <button type="button" disabled={busy} onClick={() => run(() => refreshList(exam.id))} className={btn.secondary}>
                {say("Bring attendance again", "হাজিরা আবার আনুন")}
              </button>
              {suggested ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => (exam.status !== "open" || window.confirm(say(`${bnNumber(suggested)} more will be asked for the fee now. Go on?`, `আরও ${bnNumber(suggested)} জনের কাছে এখনই ফি চাওয়া হবে। এগোবেন?`))) && run(() => acceptSuggested(exam.id))}
                  className={btn.primary}
                >
                  {exam.min === null ? say(`Say yes to all ${bnNumber(suggested)}`, `${bnNumber(suggested)} জনকেই হ্যাঁ বলুন`) : say(`Say yes to the ${bnNumber(suggested)} suggested`, `পরামর্শের ${bnNumber(suggested)} জনকে হ্যাঁ বলুন`)}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {rows.length === 0 ? (
        <Notice tone="warn">{say("This batch has no active students. Add them, then press “Bring attendance again”.", "এই ব্যাচে কোনো চালু স্টুডেন্ট নেই। স্টুডেন্ট যোগ করে “হাজিরা আবার আনুন” চাপুন।")}</Notice>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-line bg-card">
          <table className="w-full border-collapse max-md:block max-md:[&_tbody]:block max-md:[&_td]:border-b-0! max-md:[&_td]:py-1.5! text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-3.5 [&_td]:py-2.5 [&_th]:border-b [&_th]:border-line [&_th]:bg-page [&_th]:px-3.5 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-[13px] [&_th]:text-muted [&_tbody_tr:last-child_td]:border-b-0">
            <thead className="max-md:hidden">
              <tr>
                <th>{say("Student", "স্টুডেন্ট")}</th>
                <th>{say("Class attendance", "ক্লাসে হাজিরা")}</th>
                {exam.min === null ? null : <th>{say("From attendance", "হাজিরা থেকে")}</th>}
                <th>{say("Your decision", "আপনার সিদ্ধান্ত")}</th>
                <th>{say("Reason", "কারণ")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <SitRow key={`${s.id}|${s.reason ?? ""}`} s={s} exam={exam} manage={manage} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {finish}
    </div>
  );
}
