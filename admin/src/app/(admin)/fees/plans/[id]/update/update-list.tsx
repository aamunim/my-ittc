"use client";

import Link from "next/link";
import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Notice, Table } from "@/components/ui";
import { bnNumber } from "@/lib/format";
import { changeText, skipReason, type UpdateMode } from "@/lib/plan-update";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import type { PlanUpdateState } from "../../../actions";
import { SuccessNotice } from "@/components/toast";
import { plural, say } from "@/lib/say";

// The database changes no more than this many students at once.
const AT_ONCE = 500;

type Row = {
  student_id: string;
  student_code: string;
  full_name: string;
  changes: number;
  amount_change: number;
  skipped: number;
  reason: string | null;
};

export function UpdateList({
  action,
  rows,
  mode,
  dates,
  disabled,
}: {
  action: (prev: PlanUpdateState, formData: FormData) => Promise<PlanUpdateState>;
  rows: Row[];
  mode: UpdateMode;
  dates: boolean;
  disabled: boolean;
}) {
  const [state, formAction] = useSafeAction<PlanUpdateState>(action);
  const changing = rows.filter((r) => r.changes > 0);
  const first = changing.slice(0, AT_ONCE);
  const [picked, setPicked] = useState(() => new Set(first.map((r) => r.student_id)));
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [rid, setRid] = useState(newRequestId);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.done) {
      setPicked(new Set());
      setRid(newRequestId());
    }
  }
  const shown = onlyLeft ? rows.filter((r) => r.skipped > 0) : rows;
  const all = first.length > 0 && first.every((r) => picked.has(r.student_id));
  const toggle = (id: string) => {
    setRid(newRequestId());
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const toggleAll = () => {
    setRid(newRequestId());
    setPicked(all ? new Set() : new Set(first.map((r) => r.student_id)));
  };
  const total = rows.filter((r) => picked.has(r.student_id)).reduce((s, r) => s + r.amount_change, 0);

  return (
    <div className="flex flex-col gap-3">
      {state?.done ? <SuccessNotice>{state.done}</SuccessNotice> : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}
      {changing.length > AT_ONCE ? (
        <Notice tone="warn">
          {say(
            `No more than ${bnNumber(AT_ONCE)} students can be updated at once. Update the first ${bnNumber(AT_ONCE)}, then tick the box at the top of the list again for the next ones.`,
            `একবারে ${bnNumber(AT_ONCE)} জনের বেশি হালনাগাদ করা যায় না। প্রথম ${bnNumber(AT_ONCE)} জনের করুন, তারপর তালিকার উপরের ঘরে আবার টিক দিয়ে পরের জনদের করুন।`,
          )}
        </Notice>
      ) : null}
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={onlyLeft} onChange={(e) => setOnlyLeft(e.target.checked)} className="size-4" />
        {say("Show only those left out", "শুধু বাদ পড়াদের দেখান")}
      </label>
      <Table>
        <thead>
          <tr>
            <th className="w-10">
              <input type="checkbox" checked={all} onChange={toggleAll} aria-label={say("Select everyone", "সবাইকে বাছুন")} className="size-4" />
            </th>
            <th>{say("Student", "স্টুডেন্ট")}</th>
            <th className="text-right">{say("Will change", "বদলাবে")}</th>
            <th className="text-right">{say("Change in dues", "বাকিতে পার্থক্য")}</th>
            <th>{say("Left out", "বাদ")}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.student_id} className={r.changes === 0 ? "text-muted" : picked.has(r.student_id) ? "bg-accent-soft/60" : undefined}>
              <td>
                <input
                  type="checkbox"
                  checked={picked.has(r.student_id)}
                  disabled={r.changes === 0}
                  onChange={() => toggle(r.student_id)}
                  aria-label={say(`Select ${r.full_name}`, `${r.full_name} বাছুন`)}
                  className="size-4"
                />
              </td>
              <td>
                <Link href={`/students/${r.student_id}`} className="hover:text-accent">
                  {r.full_name}
                </Link>{" "}
                <span className="text-xs text-muted">{r.student_code}</span>
              </td>
              <td className="text-right">{r.changes > 0 ? say(`${bnNumber(r.changes)} ${plural(bnNumber(r.changes), "instalment", "instalments")}`, `${bnNumber(r.changes)}টি কিস্তি`) : "—"}</td>
              <td className="text-right whitespace-nowrap">{r.changes > 0 ? changeText(r.amount_change) : "—"}</td>
              <td>
                {r.skipped > 0 ? (
                  <Badge tone="warn">
                    {r.changes > 0 ? say(`${bnNumber(r.skipped)} ${plural(bnNumber(r.skipped), "instalment", "instalments")}: `, `${bnNumber(r.skipped)}টি কিস্তি: `) : ""}
                    {skipReason(r.reason)}
                  </Badge>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <form
        action={formAction}
        onSubmit={(e) => {
          if (!window.confirm(say(`The instalments of ${bnNumber(picked.size)} ${plural(bnNumber(picked.size), "student", "students")} will change (total due ${changeText(total)}). Go on?`, `${bnNumber(picked.size)} জনের কিস্তি নতুন হিসাবে বদলাবে (মোট বাকি ${changeText(total)})। চালিয়ে যাবেন?`)))
            e.preventDefault();
        }}
        className="sticky bottom-20 md:bottom-28 flex flex-col gap-2 rounded-xl border border-line bg-warn-soft px-4 py-3 shadow-sm"
      >
        <input type="hidden" name="ids" value={[...picked].join(",")} />
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="dates" value={dates ? "1" : "0"} />
        <input type="hidden" name="request_id" value={rid} />
        <p className="text-sm text-warn">
          {say("If the amount goes up, a new charge is added; if it goes down, a charge of the new amount is made and the old one is cancelled. The ledger and the audit log will say \"প্ল্যান হালনাগাদ\". This is not a discount, so it does not count towards approval limits.", "বাড়লে নতুন চার্জ যোগ হবে; কমলে নতুন টাকায় চার্জ বসে পুরনো চার্জ বাতিল হবে। খাতায় \"প্ল্যান হালনাগাদ\" লেখা থাকবে, অডিট লগেও থাকবে। এটা ছাড় নয়, তাই অনুমোদনের সীমায় গোনা হয় না।")}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <b className="text-sm">
            {say(`${bnNumber(picked.size)} selected · total due ${changeText(total)}`, `${bnNumber(picked.size)} জন বাছা · মোট বাকি ${changeText(total)}`)}
          </b>
          <span className="flex-1" />
          <SubmitButton disabled={disabled || picked.size === 0}>{say(`Update ${bnNumber(picked.size)} ${plural(bnNumber(picked.size), "student", "students")}`, `${bnNumber(picked.size)} জনের হালনাগাদ করুন`)}</SubmitButton>
        </div>
      </form>
    </div>
  );
}
