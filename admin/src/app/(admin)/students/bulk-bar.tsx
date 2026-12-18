"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { Notice, inputClass } from "@/components/ui";
import { bnNumber } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import { type BulkState, bulkBatch, bulkCharge, bulkPayLinks, bulkPlan, bulkStatus } from "./bulk-actions";
import { SuccessNotice } from "@/components/toast";

export type BulkOptions = {
  batches: { id: string; label: string }[];
  plans: { id: string; label: string }[];
  heads: { id: string; label: string }[];
};
export type BulkRights = { edit: boolean; fees: boolean; payLinks: boolean; idCards: boolean; exportList: boolean };

type Kind = "batch" | "status" | "charge" | "plan" | "links";
const TITLES: Record<Kind, string> = {
  batch: "ব্যাচ বদল",
  status: "অবস্থা বদল",
  charge: "চার্জ যোগ",
  plan: "ফি প্ল্যান বসান",
  links: "পেমেন্ট লিংক",
};
const ACTIONS: Record<Kind, (prev: BulkState, fd: FormData) => Promise<BulkState>> = {
  batch: bulkBatch,
  status: bulkStatus,
  charge: bulkCharge,
  plan: bulkPlan,
  links: bulkPayLinks,
};

const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[data-bulk]")];

// The checkboxes are in the server-rendered table (input[data-bulk], and #bulk-all in its
// head); this keeps count of the ticked ones and offers what can be done to all of them.
export function BulkBar({ options, rights }: { options: BulkOptions; rights: BulkRights }) {
  const [ids, setIds] = useState<string[]>([]);
  const [open, setOpen] = useState<Kind | null>(null);

  useEffect(() => {
    function sync() {
      const all = boxes();
      const on = all.filter((b) => b.checked).map((b) => b.value);
      const head = document.getElementById("bulk-all");
      if (head instanceof HTMLInputElement) {
        head.checked = on.length > 0 && on.length === all.length;
        head.indeterminate = on.length > 0 && on.length < all.length;
      }
      setIds(on);
    }
    function onChange(e: Event) {
      const t = e.target;
      if (!(t instanceof HTMLInputElement)) return;
      if (t.id === "bulk-all") {
        for (const b of boxes()) b.checked = t.checked;
        sync();
      } else if (t.dataset.bulk !== undefined) sync();
    }
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, []);

  function clear() {
    for (const b of boxes()) b.checked = false;
    const head = document.getElementById("bulk-all");
    if (head instanceof HTMLInputElement) {
      head.checked = false;
      head.indeterminate = false;
    }
    setIds([]);
  }

  if (ids.length === 0) return null;
  const joined = ids.join(",");
  const item = "inline-flex items-center gap-1.5 rounded-[10px] bg-white/10 px-3 py-1.5 text-[13px] whitespace-nowrap hover:bg-white/20";

  return (
    <>
      <div role="toolbar" aria-label="বাছাই করা স্টুডেন্টদের কাজ" className="sticky bottom-20 z-30 flex flex-wrap items-center gap-1.5 rounded-2xl bg-nav px-3.5 py-2.5 text-white shadow-[0_14px_30px_#1e1b4b44] md:bottom-28">
        <b className="mr-1.5 text-[14px]">{bnNumber(ids.length)} জন বাছাই</b>
        {rights.edit ? (
          <>
            <button type="button" className={item} onClick={() => setOpen("batch")}>
              ⇄ ব্যাচ বদল
            </button>
            <button type="button" className={item} onClick={() => setOpen("status")}>
              ◐ অবস্থা বদল
            </button>
          </>
        ) : null}
        {rights.fees ? (
          <>
            <button type="button" className={item} onClick={() => setOpen("charge")}>
              <Icon name="plus" className="size-3.5" /> চার্জ যোগ
            </button>
            <button type="button" className={item} onClick={() => setOpen("plan")}>
              <Icon name="fee" className="size-3.5" /> ফি প্ল্যান বসান
            </button>
          </>
        ) : null}
        {rights.idCards && ids.length <= 50 ? (
          <a href={`/id-cards?ids=${joined}`} className={item}>
            <Icon name="card" className="size-3.5" /> আইডি কার্ড
          </a>
        ) : null}
        {rights.exportList ? (
          <a href={`/students/export?ids=${joined}`} className={item}>
            <Icon name="upload" className="size-3.5 rotate-180" /> এক্সপোর্ট
          </a>
        ) : null}
        {rights.payLinks ? (
          <button type="button" className={item} onClick={() => setOpen("links")}>
            🔗 পেমেন্ট লিংক
          </button>
        ) : null}
        <button type="button" onClick={clear} className="ml-auto px-2 text-[13px] text-nav-muted hover:text-white">
          ✕ বাদ দিন
        </button>
      </div>
      {open ? <BulkDialog key={`${open}:${joined}`} kind={open} ids={ids} options={options} onClose={() => setOpen(null)} onDone={clear} /> : null}
    </>
  );
}

function BulkDialog({ kind, ids, options, onClose, onDone }: { kind: Kind; ids: string[]; options: BulkOptions; onClose: () => void; onDone: () => void }) {
  const [state, action] = useSafeAction<BulkState>(ACTIONS[kind]);
  // One request id per dialog: a resend after a lost answer is the same request.
  const [rid] = useState(newRequestId);
  const [copied, setCopied] = useState(false);
  const v = state?.values ?? {};
  const finished = Boolean(state?.done || state?.links);
  const finish = () => {
    if (finished) onDone();
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const linkText = (state?.links ?? []).map((l) => `${l.name} (${l.code}): ${l.link}`).join("\n");

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-nav/40 p-4 sm:items-center" onMouseDown={finish}>
      <div role="dialog" aria-modal="true" aria-label={TITLES[kind]} className="w-full max-w-md rounded-2xl border border-line bg-card p-5 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="text-[16px] font-semibold">
          {bnNumber(ids.length)} জনের {TITLES[kind]}
        </h2>

        {finished ? (
          <div className="mt-3 flex flex-col gap-3">
            {state?.done ? <SuccessNotice>{state.done}</SuccessNotice> : null}
            {state?.links ? (
              <>
                <textarea readOnly value={linkText} rows={Math.min(8, Math.max(3, state.links.length))} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} h-auto py-2 font-mono text-xs`} />
                <button
                  type="button"
                  className="self-start rounded-lg border border-field px-3 py-1.5 text-sm hover:bg-page"
                  onClick={() => navigator.clipboard.writeText(linkText).then(() => setCopied(true), () => setCopied(false))}
                >
                  {copied ? "কপি হয়েছে" : "সব লিংক কপি করুন"}
                </button>
              </>
            ) : null}
            {state?.skipped?.length ? (
              <div className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">
                <b>বাদ গেছে {bnNumber(state.skipped.length)} জন:</b>
                <ul className="mt-1 max-h-32 overflow-y-auto">
                  {state.skipped.map((s, i) => (
                    <li key={i}>
                      {s.name} · {s.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <button type="button" onClick={finish} className="self-end rounded-xl bg-accent px-5 py-2 font-semibold text-white">
              ঠিক আছে
            </button>
          </div>
        ) : (
          <form action={action} className="mt-3 flex flex-col gap-3 text-sm">
            <input type="hidden" name="ids" value={ids.join(",")} />
            <input type="hidden" name="request_id" value={rid} />
            {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}

            {kind === "batch" ? (
              <>
                <Select name="batch_id" label="নতুন ব্যাচ" value={v.batch_id} options={options.batches} />
                <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">ফি বদলাবে না। আগের কিস্তি আর বাকি যেমন আছে তেমন থাকবে। অন্য কোর্সের স্টুডেন্টদের বাদ রাখা হবে।</p>
              </>
            ) : null}
            {kind === "status" ? (
              <Select name="status" label="নতুন অবস্থা" value={v.status} options={Object.entries(STUDENT_STATUS_NAMES).map(([id, label]) => ({ id, label }))} />
            ) : null}
            {kind === "charge" ? (
              <>
                <Select name="fee_head_id" label="ফি হেড" value={v.fee_head_id} options={options.heads} />
                <div className="grid grid-cols-2 gap-2">
                  <Text name="amount" label="প্রতিজনের টাকা" value={v.amount} inputMode="decimal" />
                  <Text name="due_on" label="শেষ তারিখ" value={v.due_on} type="date" />
                </div>
                <Text name="label" label="কিস্তির নাম" value={v.label} placeholder="যেমন: পরীক্ষার ফি" />
                <Text name="note" label="নোট (ঐচ্ছিক)" value={v.note} />
                <p className="text-[12.5px] text-muted">প্রত্যেকের হিসাবে একটা নতুন কিস্তি হিসেবে যোগ হবে। আর্কাইভ করা কারো হিসাবে যোগ হবে না।</p>
              </>
            ) : null}
            {kind === "plan" ? (
              <>
                <Select name="fee_plan_id" label="ফি প্ল্যান" value={v.fee_plan_id} options={options.plans} />
                <Text name="start_on" label="শুরুর তারিখ (ফাঁকা রাখলে প্রত্যেকের ভর্তির তারিখ)" value={v.start_on} type="date" />
                <p className="text-[12.5px] text-muted">যাদের আগেই এই প্ল্যান আছে বা যারা অন্য কোর্সের, তাদের বাদ রাখা হবে।</p>
              </>
            ) : null}
            {kind === "links" ? (
              <p className="text-[13px] text-muted">প্রত্যেকের পেমেন্ট লিংক একসাথে তৈরি হবে (যার আগেই আছে, তার আগেরটাই দেখাবে)। কপি করে WhatsApp বা SMS-এ পাঠাতে পারবেন।</p>
            ) : null}

            <div className="mt-1 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-field px-4 py-2 hover:bg-page">
                বাতিল
              </button>
              <SubmitButton className="rounded-xl bg-accent px-5 py-2 font-semibold text-white hover:bg-accent-dark disabled:opacity-60">
                {kind === "links" ? "লিংক বানান" : `${bnNumber(ids.length)} জনের জন্য করুন`}
              </SubmitButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: { id: string; label: string }[] }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <select name={name} defaultValue={value ?? ""} required className={inputClass}>
        <option value="" disabled>
          বাছুন
        </option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Text({ label, value, ...rest }: { name: string; label: string; value?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <input defaultValue={value ?? ""} autoComplete="off" className={inputClass} {...rest} />
    </label>
  );
}
