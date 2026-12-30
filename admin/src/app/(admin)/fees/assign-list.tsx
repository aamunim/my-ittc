"use client";

import Link from "next/link";
import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Notice, Table, inputClass } from "@/components/ui";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { useResponseKey } from "@/lib/use-response-key";
import { newRequestId, useSafeAction } from "@/lib/use-safe-action";
import type { BulkState } from "../students/bulk-actions";
import { assignChosen } from "./actions";
import { SuccessNotice } from "@/components/toast";
import { plural, say } from "@/lib/say";

export type AssignStudent = {
  id: string;
  code: string;
  name: string;
  batch: string;
  admitted: string | null;
  balance: number;
  plans: string[];
  otherCourse: boolean;
};

// The students with tick boxes, and a bar to give the ticked ones a plan. Those without any
// plan of this course start ticked.
export function AssignList({
  students,
  plans,
  rules,
  drafts,
  editable,
}: {
  students: AssignStudent[];
  plans: { id: string; name: string }[];
  rules: { id: string; name: string }[];
  drafts: number;
  editable: boolean;
}) {
  const [state, action] = useSafeAction<BulkState>(assignChosen);
  const key = useResponseKey(state);
  const [onlyWithout, setOnlyWithout] = useState(false);
  const [picked, setPicked] = useState(() => new Set(students.filter((s) => s.plans.length === 0 && !s.otherCourse).map((s) => s.id)));
  const [planId, setPlanId] = useState(plans.length === 1 ? plans[0].id : "");
  const [mode, setMode] = useState<"own" | "one">("own");
  const [startOn, setStartOn] = useState("");
  const [rid, setRid] = useState(newRequestId);
  const [ruleRid, setRuleRid] = useState(newRequestId);
  const [ruleId, setRuleId] = useState("");
  // Another list of students is another request: with the old number the server would refuse it.
  const newRequest = () => {
    setRid(newRequestId());
    setRuleRid(newRequestId());
  };
  // After a plan is given, start again with nobody ticked (the list below comes back fresh).
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.done) {
      setPicked(new Set());
      newRequest();
    }
  }

  const shown = onlyWithout ? students.filter((s) => s.plans.length === 0) : students;
  const allShown = shown.length > 0 && shown.every((s) => picked.has(s.id));
  const toggle = (id: string) => {
    newRequest();
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const toggleAll = () => {
    newRequest();
    setPicked((p) => {
      const n = new Set(p);
      for (const s of shown) {
        if (allShown) n.delete(s.id);
        else n.add(s.id);
      }
      return n;
    });
  };
  const planName = plans.find((p) => p.id === planId)?.name ?? "";

  return (
    <div className="flex flex-col gap-3">
      {state?.done ? (
        <SuccessNotice>
          {state.done}
          {state.skipped?.length ? (
            <span className="mt-1 block text-sm">
              {say(`${bnNumber(state.skipped.length)} left out: ${state.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}`, `বাদ গেছে ${bnNumber(state.skipped.length)} জন: ${state.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}`)}
            </span>
          ) : null}
        </SuccessNotice>
      ) : null}
      {state?.message ? <Notice tone="bad">{state.message}</Notice> : null}

      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={onlyWithout} onChange={(e) => setOnlyWithout(e.target.checked)} className="size-4" />
        {say("Show only students without a plan", "শুধু প্ল্যান ছাড়া স্টুডেন্ট দেখান")}
      </label>

      {shown.length === 0 ? (
        <p className="text-sm text-muted">{onlyWithout ? say("Everyone has a plan.", "সবার প্ল্যান আছে।") : say("There are no active students in this course (or batch).", "এই কোর্সে (বা ব্যাচে) কোনো চালু স্টুডেন্ট নেই।")}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              {editable ? (
                <th className="w-10">
                  <input type="checkbox" checked={allShown} onChange={toggleAll} aria-label={say("Select everyone shown", "দেখানো সবাইকে বাছুন")} className="size-4" />
                </th>
              ) : null}
              <th>{say("Student", "স্টুডেন্ট")}</th>
              <th>{say("Batch", "ব্যাচ")}</th>
              <th>{say("Admitted", "ভর্তি")}</th>
              <th>{say("Present plan", "এখনকার প্ল্যান")}</th>
              <th className="text-right">{say("Due", "বাকি")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id} className={picked.has(s.id) && editable ? "bg-accent-soft/60" : undefined}>
                {editable ? (
                  <td>
                    <input
                      type="checkbox"
                      checked={picked.has(s.id)}
                      onChange={() => toggle(s.id)}
                      aria-label={say(`Select ${s.name}`, `${s.name} বাছুন`)}
                      className="size-4"
                    />
                  </td>
                ) : null}
                <td>
                  <Link href={`/students/${s.id}`} className="hover:text-accent">
                    {s.name}
                  </Link>{" "}
                  <span className="text-xs text-muted">{s.code}</span>
                </td>
                <td className="text-muted">{s.batch || "—"}</td>
                <td className="whitespace-nowrap text-muted">{s.admitted ? bnDate(s.admitted) : "—"}</td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    {s.plans.map((p) => (
                      <Badge key={p} tone="ok">
                        {p}
                      </Badge>
                    ))}
                    {s.otherCourse ? <Badge tone="bad">{say("A plan of another course", "অন্য কোর্সের প্ল্যান")}</Badge> : null}
                    {s.plans.length === 0 && !s.otherCourse ? <Badge tone="warn">{say("None", "নেই")}</Badge> : null}
                  </span>
                </td>
                <td className="text-right whitespace-nowrap">{taka(s.balance)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {editable ? (
        plans.length === 0 ? (
          <Notice tone="warn">
            {say(`This course has no active plan${drafts ? ` (${bnNumber(drafts)} ${plural(bnNumber(drafts), "draft", "drafts")}; turn one on to see it here)` : ""}. First turn one on in the Plans tab.`, `এই কোর্সের কোনো চালু প্ল্যান নেই${drafts ? ` (খসড়া আছে ${bnNumber(drafts)}টি; চালু করলে এখানে আসবে)` : ""}। আগে প্ল্যান ট্যাবে একটা প্ল্যান চালু করুন।`)}
          </Notice>
        ) : (
          <form
            key={key}
            action={action}
            onChange={newRequest}
            onSubmit={(e) => {
              const rule = rules.find((r) => r.id === ruleId);
              if (
                !window.confirm(
                  say(`${bnNumber(picked.size)} ${plural(bnNumber(picked.size), "student", "students")} will get the plan "${planName}"${rule ? `, with the discount "${rule.name}"` : ""}. Those who already have it are left out. Go on?`, `${bnNumber(picked.size)} জনকে "${planName}" প্ল্যান দেওয়া হবে${rule ? `, সাথে "${rule.name}" ছাড়` : ""}। যাঁদের আগে থেকেই আছে, তাঁরা বাদ যাবেন। চালিয়ে যাবেন?`),
                )
              )
                e.preventDefault();
            }}
            className="sticky bottom-20 md:bottom-28 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-accent-soft px-4 py-3 shadow-sm"
          >
            <input type="hidden" name="ids" value={[...picked].join(",")} />
            <input type="hidden" name="request_id" value={rid} />
            <input type="hidden" name="rule_request_id" value={ruleRid} />
            <b className="text-sm">{say(`${bnNumber(picked.size)} selected`, `${bnNumber(picked.size)} জন বাছা`)}</b>
            <select
              name="fee_plan_id"
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              aria-label={say("Plan", "প্ল্যান")}
              className={`${inputClass} h-10 w-auto!`}
            >
              <option value="">{say("— Choose a plan —", "— প্ল্যান বাছুন —")}</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "own" | "one")}
              aria-label={say("Instalments start", "কিস্তি শুরু")}
              className={`${inputClass} h-10 w-auto!`}
            >
              <option value="own">{say("Start: each one's admission day", "শুরু: প্রত্যেকের ভর্তির দিন")}</option>
              <option value="one">{say("Start: from one date", "শুরু: একটা তারিখ থেকে")}</option>
            </select>
            {mode === "one" ? (
              <input type="date" name="start_on" required value={startOn} onChange={(e) => setStartOn(e.target.value)} aria-label={say("Start date", "শুরুর তারিখ")} className={`${inputClass} h-10 w-auto!`} />
            ) : null}
            {rules.length > 0 ? (
              <select
                name="rule_id"
                value={ruleId}
                onChange={(e) => setRuleId(e.target.value)}
                aria-label={say("Discount", "ছাড়")}
                className={`${inputClass} h-10 w-auto!`}
              >
                <option value="">{say("Discount: none", "ছাড়: নেই")}</option>
                {rules.map((r) => (
                  <option key={r.id} value={r.id}>
                    {say(`Discount: ${r.name}`, `ছাড়: ${r.name}`)}
                  </option>
                ))}
              </select>
            ) : null}
            <span className="flex-1" />
            <SubmitButton disabled={picked.size === 0 || !planId}>{say(`Give to ${bnNumber(picked.size)}`, `${bnNumber(picked.size)} জনকে দিন`)}</SubmitButton>
          </form>
        )
      ) : null}
    </div>
  );
}
