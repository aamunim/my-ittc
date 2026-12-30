"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { METHOD_NAMES, STUDENT_STATUS_NAMES } from "@/lib/labels";
import { type ScanHistoryItem, scanHistory } from "@/lib/scan-bus";
import { CARD_REVOKE_REASONS, type ScanReply, type ScanResult, type ScanStudent } from "@/lib/scan-types";
import { say } from "@/lib/say";

type Tone = "ok" | "warn" | "bad";

/** How a scan went, for the beep and the band colour. */
export function scanTone(r: ScanResult): Tone {
  switch (r.type) {
    case "student":
      if (r.card?.revokedAt) return "bad";
      return r.student.status === "active" ? "ok" : "warn";
    case "receipt":
      return r.receipt.cancelled ? "bad" : r.receipt.refunded > 0 ? "warn" : "ok";
    case "not_found":
      return "warn";
    default:
      return "bad";
  }
}

/** A few words for the history list. */
export function scanLabel(r: ScanResult): string {
  switch (r.type) {
    case "student":
      return `${r.student.name}${r.card?.revokedAt ? say(" (cancelled card)", " (বাতিল কার্ড)") : ""}`;
    case "receipt":
      return say(`Receipt ${r.receipt.no}${r.receipt.cancelled ? " (cancelled)" : ""}`, `রসিদ ${r.receipt.no}${r.receipt.cancelled ? " (বাতিল)" : ""}`);
    case "foreign":
      return r.what === "card" ? say("A card of another college", "অন্য প্রতিষ্ঠানের কার্ড") : r.what === "receipt" ? say("A receipt of another college", "অন্য প্রতিষ্ঠানের রসিদ") : say("Unknown link", "অচেনা লিংক");
    case "fake_card":
      return say("Unknown card", "অচেনা কার্ড");
    case "fake_receipt":
      return say("Unknown receipt", "অচেনা রসিদ");
    case "not_found":
      return say(`Not found: ${r.text}`, `পাওয়া যায়নি: ${r.text}`);
    case "error":
      return say("The search did not work", "খোঁজা যায়নি");
  }
}

const BAND: Record<Tone, string> = {
  ok: "bg-linear-120 from-[#0f8a5f] to-[#14a46f]",
  warn: "bg-linear-120 from-[#b86e00] to-[#d98a0b]",
  bad: "bg-linear-120 from-[#b3261e] to-[#d63b30]",
};
const BAND_ICON: Record<Tone, IconName> = { ok: "check", warn: "alert", bad: "alert" };

function Band({ tone, title, sub }: { tone: Tone; title: string; sub?: React.ReactNode }) {
  return (
    <div className={`${BAND[tone]} flex items-start gap-3 px-5 py-4 text-white`}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/20">
        <Icon name={BAND_ICON[tone]} className="size-5.5" />
      </span>
      <div className="min-w-0">
        <div id="scan-title" className="text-[18px] leading-tight font-bold">
          {title}
        </div>
        {sub ? <div className="mt-0.5 text-[13.5px] text-white/90">{sub}</div> : null}
      </div>
    </div>
  );
}

const action = "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold";
const primary = `${action} bg-accent text-white hover:bg-accent-dark focus-visible:ring-4 focus-visible:ring-accent/30`;
const secondary = `${action} border border-line bg-card text-ink hover:bg-page`;
const danger = `${action} border border-bad/30 bg-bad-soft text-bad hover:bg-bad/10`;

function Stat({ label, value, sub, tone = "plain" }: { label: string; value: string; sub?: string; tone?: "plain" | "bad" | "ok" }) {
  const color = tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <div className="rounded-2xl border border-line bg-page/60 px-3 py-2.5">
      <div className="text-[12px] text-muted">{label}</div>
      <div className={`text-[17px] leading-tight font-bold ${color}`}>{value}</div>
      {sub ? <div className="text-[11.5px] text-muted">{sub}</div> : null}
    </div>
  );
}

function StudentBody({ s, dim }: { s: ScanStudent; dim: boolean }) {
  return (
    <div className={`flex flex-col gap-4 px-5 pt-4 ${dim ? "opacity-75" : ""}`}>
      <div className="flex items-center gap-4">
        {s.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
          <img src={s.photo} alt="" className="h-24 w-20 shrink-0 rounded-2xl object-cover shadow-sm" />
        ) : (
          <span className="grid h-24 w-20 shrink-0 place-items-center rounded-2xl bg-linear-160 from-[#cfe3ec] to-[#9cc3d4] text-[30px] font-bold text-white">
            {[...s.name.trim()][0]}
          </span>
        )}
        <div className="min-w-0">
          <div className="text-[20px] leading-tight font-bold">{s.name}</div>
          <div className="font-mono text-[14px] text-muted">{s.code}</div>
          <div className="mt-1 text-[14px] text-muted">{[s.course, s.batch].filter(Boolean).join(" · ") || say("No course", "কোর্স নেই")}</div>
          <span
            className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
              s.status === "active" ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"
            }`}
          >
            {STUDENT_STATUS_NAMES[s.status as keyof typeof STUDENT_STATUS_NAMES] ?? s.status}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label={say("Total due", "মোট বাকি")} value={taka(s.balance)} tone={s.balance > 0 ? "plain" : "ok"} />
        <Stat label={say("Overdue", "মেয়াদ পেরোনো")} value={taka(s.overdue)} tone={s.overdue > 0 ? "bad" : "plain"} />
        <Stat label={say("Next instalment", "পরের কিস্তি")} value={s.nextDue ? taka(s.nextDue.amount) : "—"} sub={s.nextDue ? bnDate(s.nextDue.dueOn) : undefined} />
      </div>
      <p className="text-[13px] text-muted">
        {s.lastPaid ? say(`Last paid ${taka(s.lastPaid.amount)}, ${bnDateTime(s.lastPaid.at)}`, `শেষ জমা ${taka(s.lastPaid.amount)}, ${bnDateTime(s.lastPaid.at)}`) : say("Nothing paid yet", "এখনো কোনো জমা নেই")}
        {s.liveCard ? say(` · Active card no. ${bnNumber(s.liveCard)}`, ` · চালু কার্ড নং ${bnNumber(s.liveCard)}`) : say(" · Card not printed yet", " · কার্ড এখনো প্রিন্ট হয়নি")}
      </p>
    </div>
  );
}

function Body({ reply }: { reply: ScanReply }) {
  const r = reply.result;
  switch (r.type) {
    case "student": {
      const s = r.student;
      const card = r.card;
      const band = card?.revokedAt ? (
        <Band
          tone="bad"
          title={say("Cancelled card!", "বাতিল কার্ড!")}
          sub={
            <>
              {say(`Card no. ${bnNumber(card.serial)} was cancelled ${bnDate(card.revokedAt)}${card.reason ? ` (${CARD_REVOKE_REASONS[card.reason]}${card.note ? `: ${card.note}` : ""})` : ""}. ${s.liveCard ? `The present card is no. ${bnNumber(s.liveCard)}.` : "A new card has not been printed yet."} Keep the card.`, `কার্ড নং ${bnNumber(card.serial)} বাতিল হয়েছে ${bnDate(card.revokedAt)}${card.reason ? ` (${CARD_REVOKE_REASONS[card.reason]}${card.note ? `: ${card.note}` : ""})` : ""}। ${s.liveCard ? `এখনকার কার্ড নং ${bnNumber(s.liveCard)}।` : "নতুন কার্ড এখনো প্রিন্ট হয়নি।"} কার্ডটি রেখে দিন।`)}
            </>
          }
        />
      ) : s.status !== "active" ? (
        <Band
          tone="warn"
          title={say("Not an active student", "স্টুডেন্ট এখন চালু নেই")}
          sub={say(`Status: ${STUDENT_STATUS_NAMES[s.status as keyof typeof STUDENT_STATUS_NAMES] ?? s.status}`, `অবস্থা: ${STUDENT_STATUS_NAMES[s.status as keyof typeof STUDENT_STATUS_NAMES] ?? s.status}`)}
        />
      ) : (
        <Band
          tone="ok"
          title={r.via === "exam" ? say("Admit card of", "প্রবেশপত্রটি যার") : r.via === "card" ? say("The ID card is valid", "আইডি কার্ড বৈধ") : say("Student found", "স্টুডেন্ট পাওয়া গেছে")}
          sub={r.via === "card" && card ? say(`Card no. ${bnNumber(card.serial)} · issued ${bnDate(card.issuedAt)}`, `কার্ড নং ${bnNumber(card.serial)} · ইস্যু ${bnDate(card.issuedAt)}`) : r.exam ? <Link href={`/e/${r.exam}`} className="underline">{say("See whether it is open for the exam", "পরীক্ষার জন্য খোলা কি না দেখুন")}</Link> : say("From the student ID barcode", "Student ID বারকোড থেকে")}
        />
      );
      return (
        <>
          {band}
          <StudentBody s={s} dim={Boolean(card?.revokedAt)} />
        </>
      );
    }
    case "receipt": {
      const x = r.receipt;
      const tone = scanTone(r);
      return (
        <>
          <Band
            tone={tone}
            title={x.cancelled ? say("Cancelled receipt", "বাতিল রসিদ") : x.refunded > 0 ? say("Genuine receipt · money refunded", "আসল রসিদ · টাকা ফেরত হয়েছে") : say("Genuine receipt ✓", "আসল রসিদ ✓")}
            sub={
              x.cancelled
                ? say(`Reason: ${x.cancelReason ?? "—"}`, `কারণ: ${x.cancelReason ?? "—"}`)
                : x.refunded > 0
                  ? say(`${taka(x.refunded)} refunded`, `${taka(x.refunded)} ফেরত দেওয়া হয়েছে`)
                  : say("It is in our accounts and correct", "আমাদের হিসাবে আছে, ঠিক আছে")
            }
          />
          <div className="px-5 pt-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-mono text-[15px] text-muted">{x.no}</span>
              <span className={`text-[26px] font-bold ${x.cancelled ? "text-muted line-through" : ""}`}>{taka(x.amount)}</span>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[14.5px]">
              <dt className="text-muted">{say("Student", "স্টুডেন্ট")}</dt>
              <dd className="truncate">
                {x.studentName} <span className="font-mono text-[13px] text-muted">{x.studentCode}</span>
              </dd>
              <dt className="text-muted">{x.kind === "refund" ? say("Refund", "ফেরত") : say("Paid", "জমা")}</dt>
              <dd>
                {METHOD_NAMES[x.method as keyof typeof METHOD_NAMES] ?? x.method} · {bnDateTime(x.at)}
              </dd>
              <dt className="text-muted">{say("Taken by", "নিয়েছেন")}</dt>
              <dd>{x.online ? say("Online", "অনলাইন") : (x.receivedBy ?? "—")}</dd>
              <dt className="text-muted">{say("Office copy", "অফিস কপি")}</dt>
              <dd>
                {x.paperCheckedAt ? <span className="text-ok">{say(`Matched · ${bnDateTime(x.paperCheckedAt)}`, `মেলানো হয়েছে · ${bnDateTime(x.paperCheckedAt)}`)}</span> : say("Not matched yet", "এখনো মেলানো হয়নি")}
              </dd>
            </dl>
            {x.pendingCancel || x.pendingRefund ? (
              <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-[13.5px] text-warn">
                {say(`Waiting for approval: ${[x.pendingCancel ? "Request to cancel" : "", x.pendingRefund ? "Request for a refund" : ""].filter(Boolean).join(", ")}`, `অনুমোদনের অপেক্ষায়: ${[x.pendingCancel ? "বাতিলের অনুরোধ" : "", x.pendingRefund ? "ফেরতের অনুরোধ" : ""].filter(Boolean).join(", ")}`)}
              </p>
            ) : null}
          </div>
        </>
      );
    }
    case "foreign":
      return (
        <Band
          tone="bad"
          title={r.what === "card" ? say("A card of another college", "অন্য প্রতিষ্ঠানের কার্ড") : r.what === "receipt" ? say("A receipt of another college", "অন্য প্রতিষ্ঠানের রসিদ") : say("This is not our code", "এটা আমাদের কোড নয়")}
          sub={say(`This code is for ${r.host}. It is not a card or receipt of our panel.`, `এই কোড ${r.host} ঠিকানার। আমাদের প্যানেলের কোনো কার্ড বা রসিদ নয়।`)}
        />
      );
    case "fake_card":
      return <Band tone="bad" title={say("Unknown card, it may be forged", "অচেনা কার্ড, জাল হতে পারে")} sub={say("This QR does not match any of our cards. Keep the card and tell the office.", "এই QR আমাদের কোনো কার্ডের সাথে মেলে না। কার্ডটি রেখে অফিসে জানান।")} />;
    case "fake_receipt":
      return <Band tone="bad" title={say("This receipt is not in our accounts", "এই রসিদ আমাদের হিসাবে নেই")} sub={say("The receipt may be forged. Do not take it as proof of payment.", "রসিদটি জাল হতে পারে। টাকা নেওয়ার প্রমাণ হিসেবে নেবেন না।")} />;
    case "not_found":
      return <Band tone="warn" title={say("Nothing found", "কিছু পাওয়া যায়নি")} sub={<span className="font-mono">{r.text}</span>} />;
    case "error":
      return <Band tone="bad" title={say("The search did not work", "খোঁজা যায়নি")} sub={say("Check the internet connection and scan again.", "ইন্টারনেট সংযোগ দেখে আবার স্ক্যান করুন।")} />;
  }
}

function Actions({ reply, close }: { reply: ScanReply; close: () => void }) {
  const r = reply.result;
  const first = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, [reply]);
  if (r.type === "student") {
    const s = r.student;
    const revoked = Boolean(r.card?.revokedAt);
    const take = reply.canTake && s.status !== "archived" && !revoked;
    return (
      <>
        {take ? (
          <Link ref={first} href={`/counter?id=${s.id}`} onClick={close} className={primary}>
            <Icon name="cash" className="size-4.5" />{say(" Take payment ", " টাকা নিন ")}<kbd className="rounded bg-white/20 px-1.5 text-[12px] font-normal">↵</kbd>
          </Link>
        ) : null}
        <Link ref={take ? undefined : first} href={`/students/${s.id}`} onClick={close} className={take ? secondary : primary}>
          <Icon name="users" className="size-4.5" />{say(" Student's page", " স্টুডেন্টের পাতা")}
        </Link>
        {revoked && reply.canCards ? (
          <Link href={`/id-cards?student=${s.id}`} onClick={close} className={secondary}>
            <Icon name="card" className="size-4.5" />{say(" Print a new card", " নতুন কার্ড প্রিন্ট")}
          </Link>
        ) : null}
      </>
    );
  }
  if (r.type === "receipt") {
    const x = r.receipt;
    return (
      <>
        <Link ref={first} href={`/receipts/${x.id}`} onClick={close} className={primary}>
          <Icon name="receipt" className="size-4.5" />{say(" Open the receipt", " রসিদ খুলুন")}
        </Link>
        {!x.cancelled ? (
          <Link href={`/receipts/${x.id}?print=1`} onClick={close} className={secondary}>
            <Icon name="print" className="size-4.5" />{say(" Print again", " আবার প্রিন্ট")}
          </Link>
        ) : null}
        {reply.canApprove && !x.cancelled && (!x.pendingCancel || reply.canCancelNow) ? (
          <Link href={`/receipts/${x.id}?ask=cancel`} onClick={close} className={danger}>
            {reply.canCancelNow ? say("Cancel receipt", "রসিদ বাতিল") : say("Request to cancel", "বাতিলের অনুরোধ")}
          </Link>
        ) : null}
        {reply.canApprove && !x.cancelled && x.kind === "payment" && x.refunded < x.amount ? (
          <Link href={`/receipts/${x.id}?ask=refund`} onClick={close} className={secondary}>
            <Icon name="undo" className="size-4.5" />{say(" Request for a refund", " ফেরতের অনুরোধ")}
          </Link>
        ) : null}
      </>
    );
  }
  if (r.type === "not_found") {
    return (
      <Link ref={first} href={`/students?q=${encodeURIComponent(r.text)}`} onClick={close} className={primary}>
        <Icon name="search" className="size-4.5" />{say(" Search among students", " স্টুডেন্টদের মধ্যে খুঁজুন")}
      </Link>
    );
  }
  return null;
}

const TONE_DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" };

/** The popup a scan opens on any page. */
export function ScanPopup({
  reply,
  pending,
  onClose,
  onOpen,
}: {
  reply: ScanReply | null;
  pending: string | null;
  onClose: () => void;
  onOpen: (raw: string) => void;
}) {
  const [history, setHistory] = useState<ScanHistoryItem[]>([]);
  useEffect(() => {
    const load = () => setHistory(scanHistory());
    load();
    window.addEventListener("scan-history", load);
    return () => window.removeEventListener("scan-history", load);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // First, and only here: the page's own Esc (the counter's "next student") must not run too.
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const raw = reply?.raw ?? pending ?? "";
  const earlier = history.filter((h) => h.raw !== raw).slice(0, 4);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0b1b24]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="scan-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[520px] overflow-hidden rounded-t-[26px] bg-card shadow-2xl sm:rounded-[26px]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={say("Close", "বন্ধ করুন")}
          className="absolute top-3.5 right-3.5 z-10 grid size-8 place-items-center rounded-full bg-white/20 text-white hover:bg-white/30"
        >
          <Icon name="x" className="size-4" />
        </button>

        {pending !== null && !reply ? (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <span className="relative grid size-16 place-items-center rounded-2xl bg-accent-soft text-accent">
              <Icon name="scan" className="size-8" />
              <span className="absolute inset-x-2 top-1/2 h-0.5 animate-pulse rounded bg-accent" />
            </span>
            <div id="scan-title" className="text-[17px] font-semibold">
              {say("Looking up the scan…", "স্ক্যান খোঁজা হচ্ছে…")}
            </div>
            <div className="max-w-full truncate font-mono text-[12.5px] text-muted">{pending}</div>
          </div>
        ) : reply ? (
          <>
            <Body reply={reply} />
            <div className="flex flex-wrap gap-2 px-5 pt-4 pb-4">
              <Actions reply={reply} close={onClose} />
              <button type="button" onClick={onClose} className={`${secondary} ml-auto`}>
                {say("Off ", "বন্ধ ")}<kbd className="rounded border border-line px-1 text-[11px] font-normal text-muted">Esc</kbd>
              </button>
            </div>
          </>
        ) : null}

        <div className="border-t border-line bg-page/70 px-5 py-2.5">
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <Icon name="scan" className="size-3.5" />
            <span className="truncate font-mono">{raw}</span>
          </div>
          {earlier.length ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {earlier.map((h) => (
                <button
                  key={`${h.raw}${h.at}`}
                  type="button"
                  onClick={() => onOpen(h.raw)}
                  className="flex max-w-[220px] items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] hover:border-accent"
                  title={h.raw}
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${TONE_DOT[h.tone]}`} />
                  <span className="truncate">{h.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
