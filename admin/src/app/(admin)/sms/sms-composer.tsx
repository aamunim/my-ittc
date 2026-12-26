"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice, btn, inputClass } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import {
  SKIP_REASONS,
  SMS_AT_ONCE,
  SMS_PLACEHOLDERS,
  fillTemplate,
  smsParts,
} from "@/lib/sms";
import { newRequestId } from "@/lib/use-safe-action";
import { plural, say } from "@/lib/say";
import { queueReminders, retryBatch, sendChunk } from "./actions";

export type Row = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  course: string | null;
  batch: string | null;
  due: number;
  overdue: number;
  lastSms: string | null;
};

type Progress = {
  total: number;
  sent: number;
  failed: number;
  queued: number;
  error?: string;
  done: boolean;
  skipped?: { name: string; reason: string }[];
};

/** What a list has done so far, on top of the lists before it. */
function addProgress(before: Progress, now: Progress, last: boolean): Progress {
  const sent = before.sent + now.sent;
  const failed = before.failed + now.failed;
  return {
    ...before,
    sent,
    failed,
    queued: Math.max(before.total - sent - failed, 0),
    error: now.error,
    done: now.done && (last || Boolean(now.error)),
  };
}

/** Sends a queued batch a few messages at a time until nothing is left or no progress is made. */
async function drain(
  batchId: string,
  total: number,
  update: (p: Progress) => void,
) {
  let last = -1;
  for (let i = 0; i < 100; i += 1) {
    const r = await sendChunk(batchId);
    if (!r.ok) {
      update({
        total,
        sent: 0,
        failed: 0,
        queued: 0,
        error: r.message,
        done: true,
      });
      return;
    }
    update({
      total,
      sent: r.sent,
      failed: r.failed,
      queued: r.queued,
      done: r.queued === 0,
    });
    if (r.queued === 0 || r.queued === last) {
      if (r.queued > 0)
        update({
          total,
          sent: r.sent,
          failed: r.failed,
          queued: r.queued,
          done: true,
          error:
            say("Some messages have not gone yet. Send them again from the list below in a moment.", "কিছু বার্তা এখনো যায়নি। একটু পরে নিচের তালিকা থেকে আবার পাঠান।"),
        });
      return;
    }
    last = r.queued;
  }
}

export function SmsComposer({
  rows,
  defaultTemplate,
  institution,
}: {
  rows: Row[];
  defaultTemplate: string;
  institution: string;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.phone).map((r) => r.id)),
  );
  const [template, setTemplate] = useState(defaultTemplate);
  const [rid, setRid] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chosen = rows.filter((r) => picked.has(r.id));
  const first = chosen[0] ?? rows[0];
  const preview = first
    ? fillTemplate(template, {
        name: first.name,
        id: first.code,
        due: first.due,
        overdue: first.overdue,
        nextDate: null,
        nextAmount: null,
        course: first.course ?? "",
        batch: first.batch ?? "",
        institution,
        link: template.includes("{link}") ? "https://…/pay/…" : "",
      })
    : "";
  const parts = smsParts(preview);

  function toggle(id: string) {
    setRid(newRequestId());
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function send() {
    if (!chosen.length) return;
    if (
      !window.confirm(
        say(`Send an SMS to ${bnNumber(chosen.length)} ${plural(bnNumber(chosen.length), "person", "people")}? Each is about as long as ${bnNumber(parts)} SMS.`, `${bnNumber(chosen.length)} জনকে SMS পাঠাবেন? প্রতিটি প্রায় ${bnNumber(parts)}টি SMS-এর সমান।`),
      )
    )
      return;
    setBusy(true);
    setError(null);
    setProgress(null);
    try {
      // The database takes SMS_AT_ONCE people at a time: more go as several lists, one after another.
      const names = new Map(rows.map((r) => [r.id, r.name]));
      const skipped: { name: string; reason: string }[] = [];
      const lists: { id: string; queued: number }[] = [];
      let refused: string | undefined;
      for (let from = 0; from < chosen.length; from += SMS_AT_ONCE) {
        const q = await queueReminders(
          chosen.slice(from, from + SMS_AT_ONCE).map((r) => r.id),
          template,
          from === 0 ? rid : newRequestId(),
        );
        if (!q.ok) {
          refused = q.message;
          break;
        }
        skipped.push(
          ...q.skipped.map((s) => ({
            name: names.get(s.student_id) ?? "",
            reason: SKIP_REASONS[s.reason] ?? s.reason,
          })),
        );
        if (q.batchId) lists.push({ id: q.batchId, queued: q.queued });
      }
      if (refused) setError(refused);
      if (refused && !lists.length) return;
      const total = lists.reduce((n, l) => n + l.queued, 0);
      let p: Progress = { total, sent: 0, failed: 0, queued: total, done: !lists.length, skipped };
      setProgress(p);
      for (const [i, list] of lists.entries()) {
        const before = p;
        await drain(list.id, list.queued, (now) => {
          p = addProgress(before, now, i === lists.length - 1);
          setProgress(p);
        });
        if (p.error) break;
      }
    } catch {
      setError(
        say("The server did not answer. See in the list below what has gone; send the rest from there.", "সার্ভারের উত্তর আসেনি। নিচের তালিকায় দেখুন কী গেছে; বাকি থাকলে সেখান থেকে আবার পাঠান।"),
      );
    } finally {
      setBusy(false);
      setRid(newRequestId());
      router.refresh();
    }
  }

  const all = rows.filter((r) => r.phone);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {say(`${bnNumber(chosen.length)} / ${bnNumber(rows.length)} selected`, `${bnNumber(chosen.length)} / ${bnNumber(rows.length)} জন বাছা`)}
          </span>
          <span className="flex gap-2">
            <button
              type="button"
              className={btn.link}
              onClick={() => (
                setRid(newRequestId()),
                setPicked(new Set(all.map((r) => r.id)))
              )}
            >
              {say("Everyone", "সবাই")}
            </button>
            <button
              type="button"
              className={btn.link}
              onClick={() => (setRid(newRequestId()), setPicked(new Set()))}
            >
              {say("Nobody", "কেউ না")}
            </button>
          </span>
        </div>
        <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-line bg-card">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id}>
                <label
                  className={`flex items-center gap-3 px-3 py-2 text-sm ${r.phone ? "cursor-pointer hover:bg-page" : "opacity-60"}`}
                >
                  <input
                    type="checkbox"
                    checked={picked.has(r.id)}
                    disabled={!r.phone || busy}
                    onChange={() => toggle(r.id)}
                    className="size-4"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.name}</span>
                    <span className="block text-[12px] text-muted">
                      {r.code} · {r.phone ?? say("No phone", "ফোন নেই")}
                      {r.lastSms ? say(` · last SMS ${r.lastSms}`, ` · শেষ SMS ${r.lastSms}`) : ""}
                    </span>
                  </span>
                  <span className="text-right whitespace-nowrap">
                    <span className="block font-semibold">{taka(r.due)}</span>
                    {r.overdue > 0 ? (
                      <span className="block text-[12px] text-bad">
                        {say(`Overdue ${taka(r.overdue)}`, `মেয়াদোত্তীর্ণ ${taka(r.overdue)}`)}
                      </span>
                    ) : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{say("Message", "বার্তা")}</span>
          <textarea
            value={template}
            onChange={(e) => (
              setRid(newRequestId()),
              setTemplate(e.target.value)
            )}
            rows={5}
            maxLength={600}
            disabled={busy}
            className={`${inputClass} h-auto py-2`}
          />
        </label>
        <div className="flex flex-wrap gap-1">
          {SMS_PLACEHOLDERS.map((p) => (
            <button
              key={p.key}
              type="button"
              title={p.label}
              disabled={busy}
              onClick={() => (
                setRid(newRequestId()),
                setTemplate(
                  (t) => `${t}${t.endsWith(" ") || !t ? "" : " "}${p.key}`,
                )
              )}
              className="rounded-full border border-field px-2 py-0.5 text-[12px] hover:border-accent"
            >
              {p.label}
            </button>
          ))}
        </div>
        {first ? (
          <div className="rounded-xl bg-page p-3 text-sm">
            <div className="mb-1 text-[12px] text-muted">
              {say(`Goes to ${first.name} (the next instalment and link are filled in when sending) · ${bnNumber([...preview].length)} ${plural(bnNumber([...preview].length), "character", "characters")} · ${bnNumber(parts)} SMS`, `${first.name}-এর কাছে যাবে (পরের কিস্তি আর লিংক পাঠানোর সময় বসবে) · ${bnNumber([...preview].length)} অক্ষর · ${bnNumber(parts)}টি SMS`)}
            </div>
            <p className="whitespace-pre-wrap">{preview}</p>
          </div>
        ) : null}
        {error ? <Notice tone="bad">{error}</Notice> : null}
        {progress ? <ProgressView p={progress} /> : null}
        <button
          type="button"
          disabled={busy || chosen.length === 0}
          onClick={send}
          className={btn.primary}
        >
          {busy ? say("Sending…", "পাঠানো হচ্ছে…") : say(`Send an SMS to ${bnNumber(chosen.length)} ${plural(bnNumber(chosen.length), "person", "people")}`, `${bnNumber(chosen.length)} জনকে SMS পাঠান`)}
        </button>
        <p className="text-[12.5px] text-muted">
          {say("It goes to the guardian's number if there is one, or else to the student's. Nobody gets another within 20 hours.", "অভিভাবকের নম্বর থাকলে সেখানে, না থাকলে স্টুডেন্টের নম্বরে যাবে। গত ২০ ঘণ্টায় যাকে পাঠানো হয়েছে, তাকে আবার যাবে না।")}
        </p>
      </section>
    </div>
  );
}

function ProgressView({ p }: { p: Progress }) {
  const pct = p.total ? Math.round(((p.sent + p.failed) / p.total) * 100) : 100;
  return (
    <div
      className="flex flex-col gap-1.5 rounded-xl border border-line p-3 text-sm"
      role="status"
    >
      <span className="block h-2 overflow-hidden rounded-full bg-line">
        <i
          className="block h-full rounded-full bg-ok transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </span>
      <span>
        {say(`Of ${bnNumber(p.total)}, ${bnNumber(p.sent)} sent${p.failed ? `, ${bnNumber(p.failed)} not sent` : ""}${p.queued && !p.done ? `, ${bnNumber(p.queued)} to go` : ""}${p.done && !p.error ? " · finished" : ""}`, `${bnNumber(p.total)}টির মধ্যে গেছে ${bnNumber(p.sent)}${p.failed ? `, যায়নি ${bnNumber(p.failed)}` : ""}${p.queued && !p.done ? `, বাকি ${bnNumber(p.queued)}` : ""}${p.done && !p.error ? " · শেষ" : ""}`)}
      </span>
      {p.error ? <span className="text-bad">{p.error}</span> : null}
      {p.skipped?.length ? (
        <details>
          <summary className="cursor-pointer text-muted">
            {say(`Not sent to ${bnNumber(p.skipped.length)} ${plural(bnNumber(p.skipped.length), "person", "people")}`, `${bnNumber(p.skipped.length)} জনকে পাঠানো হয়নি`)}
          </summary>
          <ul className="mt-1 list-disc pl-5 text-[13px]">
            {p.skipped.map((s, i) => (
              <li key={i}>
                {s.name}: {s.reason}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/** Sends a batch's failed and unsent messages again. */
export function RetryBatch({
  batchId,
  label,
}: {
  batchId: string;
  label: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const r = await retryBatch(batchId);
      if (!r.ok) {
        setState({
          total: 0,
          sent: 0,
          failed: 0,
          queued: 0,
          done: true,
          error: r.message,
        });
        return;
      }
      await drain(batchId, 0, (p) => setState(p));
    } catch {
      setState({
        total: 0,
        sent: 0,
        failed: 0,
        queued: 0,
        done: true,
        error: say("The server did not answer. Please try again.", "সার্ভারের উত্তর আসেনি। আবার চেষ্টা করুন।"),
      });
    } finally {
      setBusy(false);
      router.refresh();
    }
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={run}
        className={`${btn.link} text-[13px]`}
      >
        {busy ? say("Sending…", "পাঠানো হচ্ছে…") : label}
      </button>
      {state?.error ? (
        <span className="text-[12px] text-bad">{state.error}</span>
      ) : null}
    </span>
  );
}
