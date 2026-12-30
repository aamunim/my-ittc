import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { dueText, readInstallments, versionChanges, type PlanVersion } from "@/lib/fee-plan-versions";
import { allRows } from "@/lib/all-rows";
import { bnNumber, taka } from "@/lib/format";
import { changeText, previewTotals, UPDATE_MODES, updateMode, type UpdateMode } from "@/lib/plan-update";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { applyPlanUpdate } from "../../../actions";
import { UpdateList } from "./update-list";
import { SuccessNotice } from "@/components/toast";
import { plural, say, headLabel } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Update earlier students", "পুরনো ছাত্রদের হালনাগাদ") };
}

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

// Students who got this plan before its latest version: what would change for each, and the
// button that brings the ticked ones up to date.
export default async function PlanUpdatePage({ params, searchParams }: PageProps<"/fees/plans/[id]/update">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const sp = await searchParams;
  const mode: UpdateMode = updateMode(one(sp.mode));
  const dates = one(sp.dates) !== "0";
  const saved = one(sp.saved) === "1";

  const supabase = await createClient();
  const [plan, versions, heads, courses, onPlan, found] = await Promise.all([
    supabase.from("fee_plans").select("id, name, active, course_id").eq("id", id).maybeSingle(),
    supabase
      .from("fee_plan_versions")
      .select("version, name, course_id, total, installments")
      .eq("fee_plan_id", id)
      .order("version", { ascending: false })
      .limit(2),
    supabase.from("fee_heads").select("id, name_bn, name_en"),
    supabase.from("courses").select("id, name"),
    supabase.from("student_fee_plans").select("student_id", { count: "exact", head: true }).eq("fee_plan_id", id),
    allRows((from, to) =>
      supabase.rpc("plan_update_preview", { p_fee_plan_id: id, p_mode: mode, p_dates: dates }).order("student_code").order("student_id").range(from, to),
    ),
  ]);
  for (const r of [plan, versions, heads, courses, onPlan]) if (r.error) throw new Error(r.error.message);
  const p = plan.data;
  if (!p) notFound();

  const headName = new Map((heads.data ?? []).map((h) => [h.id, headLabel(h)]));
  const courseName = new Map((courses.data ?? []).map((c) => [c.id, c.name]));
  const [cur, prev] = (versions.data ?? []).map(
    (v): PlanVersion => ({
      version: v.version,
      name: v.name,
      course_id: v.course_id,
      total: Number(v.total),
      installments: readInstallments(v.installments),
    }),
  );
  const changes = cur ? versionChanges(prev ?? null, cur, headName, courseName) : [];
  // Those with nothing to change come last.
  const rows = [...found.filter((r) => r.changes), ...found.filter((r) => !r.changes)];
  const t = previewTotals(rows);
  const total = onPlan.count ?? 0;
  const upToDate = Math.max(0, total - rows.length);
  const base = `/fees/plans/${p.id}/update`;

  return (
    <>
      <PageHeader
        title={say(`Update earlier students: ${p.name}`, `পুরনো ছাত্রদের হালনাগাদ: ${p.name}`)}
        subtitle={say(`${courseName.get(p.course_id) ?? ""} · ${bnNumber(total)} ${plural(bnNumber(total), "student", "students")} on this plan · latest version ${bnNumber(cur?.version ?? 1)}`, `${courseName.get(p.course_id) ?? ""} · এই প্ল্যানে ${bnNumber(total)} জন · সর্বশেষ সংস্করণ ${bnNumber(cur?.version ?? 1)}`)}
        actions={
          <Link href={`/fees/plans/${p.id}`} className={btn.secondary}>
            {say("← Plan", "← প্ল্যান")}
          </Link>
        }
      />
      {saved ? (
        <SuccessNotice>
          {say("A new version of the plan is saved. Those you give it to from now on get the new amounts. Those who already have it keep their old instalments; look below and update them too if you wish. You do not have to.", "প্ল্যানের নতুন সংস্করণ সেভ হয়েছে। নতুন যাঁদের দেবেন তাঁরা নতুন হিসাবে পাবেন। আগে থেকে যাঁরা আছেন তাঁদের কিস্তি পুরনো টাকাতেই আছে; নিচে দেখে চাইলে তাঁদেরও হালনাগাদ করুন। না করলেও চলে।")}
        </SuccessNotice>
      ) : null}
      {!p.active ? <Notice tone="warn">{say("The plan is off. Turn it on first to update.", "প্ল্যানটি বন্ধ। হালনাগাদ করতে আগে চালু করুন।")}</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">
            {prev ? say(`Version ${bnNumber(prev.version)} → ${bnNumber(cur?.version)}: what changed`, `সংস্করণ ${bnNumber(prev.version)} → ${bnNumber(cur?.version)}: কী বদলেছে`) : say("Instalment in the plan", "প্ল্যানের কিস্তি")}
          </h2>
          {prev ? (
            <ul className="list-disc pl-5 text-[15px]">
              {changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          ) : null}
          {cur ? (
            <div className="flex flex-col gap-1 text-sm">
              {cur.installments
                .filter((i) => i.items.length > 0)
                .map((i, k) => (
                  <div key={i.seq} className="flex justify-between gap-3 rounded-lg bg-page px-3 py-1.5">
                    <span>
                      {bnNumber(k + 1)}. {i.label} <span className="text-muted">· {dueText(i)}</span>
                    </span>
                    <span>{taka(i.items.reduce((s, x) => s + x.amount, 0))}</span>
                  </div>
                ))}
            </div>
          ) : null}
          <p className="text-xs text-muted">
            {say("A student's instalments are matched in order: the plan's 1st ↔ the student's 1st instalment of this plan. Dates changed by hand and separate charges stay as they are.", "ছাত্রের কিস্তি মেলানো হয় ক্রম ধরে: প্ল্যানের ১ম কিস্তি ↔ ছাত্রের এই প্ল্যানের ১ম কিস্তি। একজনের হাতে বদলানো তারিখ, আর হাতে যোগ করা আলাদা চার্জ যেমন আছে তেমন থাকে।")}
          </p>
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">{say("What will happen", "কী হবে")}</h2>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-xl font-bold">{say(`${bnNumber(t.students)}`, `${bnNumber(t.students)} জন`)}</div>
              <div className="text-xs text-muted">{say(`Will change (${bnNumber(t.installments)} ${plural(bnNumber(t.installments), "instalment", "instalments")})`, `বদলাবে (${bnNumber(t.installments)}টি কিস্তি)`)}</div>
            </div>
            <div>
              <div className="text-xl font-bold">{changeText(t.change)}</div>
              <div className="text-xs text-muted">{say("Total due", "মোট বাকি")}</div>
            </div>
            <div>
              <div className="text-xl font-bold">{say(`${bnNumber(t.left)}`, `${bnNumber(t.left)} জন`)}</div>
              <div className="text-xs text-muted">{say("Left out fully or partly", "পুরো বা আংশিক বাদ")}</div>
            </div>
          </div>
          {upToDate > 0 ? <p className="text-sm text-muted">{say(`${bnNumber(upToDate)} ${plural(bnNumber(upToDate), "student has", "students have")} nothing to change.`, `${bnNumber(upToDate)} জনের কিছু বদলানোর নেই।`)}</p> : null}
          <form action={base} className="flex flex-col gap-2 border-t border-line pt-3 text-sm">
            <div className="font-medium">{say("Which instalments to change", "কোন কিস্তি বদলাবে")}</div>
            {(Object.keys(UPDATE_MODES) as UpdateMode[]).map((m) => (
              <label key={m} className="flex items-start gap-2">
                <input type="radio" name="mode" value={m} defaultChecked={mode === m} className="mt-1 size-4" />
                <span>{UPDATE_MODES[m]}</span>
              </label>
            ))}
            <div className="mt-1 font-medium">{say("Date", "তারিখ")}</div>
            <label className="flex items-start gap-2">
              <input type="radio" name="dates" value="1" defaultChecked={dates} className="mt-1 size-4" />
              <span>{say("If a due date changed in the plan, set that too", "প্ল্যানে শেষ তারিখ বদলালে সেটাও বসান")}</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="dates" value="0" defaultChecked={!dates} className="mt-1 size-4" />
              <span>{say("Change only the amounts, keep the dates", "শুধু টাকা বদলান, তারিখ যেমন আছে")}</span>
            </label>
            <div>
              <button type="submit" className={btn.secondary}>
                {say("Work it out again", "আবার হিসাব করুন")}
              </button>
            </div>
          </form>
        </Card>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">{say("List by student", "ছাত্রভিত্তিক তালিকা")}</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">{say("Everyone has the latest amounts of this plan; there is nothing to change.", "সবাই এই প্ল্যানের সর্বশেষ হিসাবে আছেন; কিছু বদলানোর নেই।")}</p>
        ) : (
          <UpdateList
            key={`${mode}:${dates}`}
            action={applyPlanUpdate.bind(null, p.id)}
            rows={rows.map((r) => ({ ...r, amount_change: Number(r.amount_change) }))}
            mode={mode}
            dates={dates}
            disabled={!p.active}
          />
        )}
      </Card>
    </>
  );
}
