import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader, Table, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { rowTotal } from "@/lib/fee-plan";
import { loadHeads, loadPlan, loadPlanCourses } from "@/lib/fee-plan-load";
import { bnDate, bnNumber, taka, todayDhaka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { savePlan } from "../../actions";
import { PlanEditor } from "../plan-editor";
import { VersionHistory } from "../version-history";
import { planState } from "@/lib/fee-overview";
import { plural, say, headLabel } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Fee plan", "ফি প্ল্যান") };
}

// Accounts and super admin edit the plan here; other staff see it read-only.
export default async function PlanPage({ params }: PageProps<"/fees/plans/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const heads = await loadHeads(supabase);
  const loaded = await loadPlan(supabase, id, heads);
  if (!loaded) notFound();
  const { plan, draft, students } = loaded;
  const headName = new Map(heads.map((h) => [h.id, headLabel(h)]));
  const state = planState(plan);
  const history = <VersionHistory planId={plan.id} headName={headName} />;

  const header = (
    <PageHeader
      title={say(`Plan: ${plan.name}`, `প্ল্যান: ${plan.name}`)}
      subtitle={
        <>
          {say(`${plan.courses?.name ?? ""} · given to ${bnNumber(students)} ${plural(bnNumber(students), "student", "students")} `, `${plan.courses?.name ?? ""} · ${bnNumber(students)} জন স্টুডেন্টকে দেওয়া `)}
          {state === "draft" ? <Badge tone="warn">{say("Draft", "খসড়া")}</Badge> : state === "off" ? <Badge>{say("Off", "বন্ধ")}</Badge> : null}
        </>
      }
      actions={
        <>
          {can(staff.role, "editFees") && plan.active && students > 0 ? (
            <Link href={`/fees/plans/${plan.id}/update`} className={btn.secondary}>
              {say("Update earlier students", "পুরনো ছাত্রদের হালনাগাদ")}
            </Link>
          ) : null}
          <Link href="/fees?tab=plans" className={btn.secondary}>
            {say("← Fee setup", "← ফি সেটআপ")}
          </Link>
        </>
      }
    />
  );

  if (can(staff.role, "editFees")) {
    const courses = await loadPlanCourses(supabase, plan.course_id);
    return (
      <>
        {header}
        <PlanEditor
          action={savePlan.bind(null, plan.id)}
          initial={draft}
          heads={heads.map((h) => ({ id: h.id, code: h.code, name: headLabel(h), active: h.active && h.code !== "OPENING" }))}
          today={todayDhaka()}
          courses={courses}
          studentsWithPlan={students}
          state={state}
        />
        {history}
      </>
    );
  }

  return (
    <>
      {header}
      <Card className="p-5">
        <Table>
          <thead>
            <tr>
              <th>#</th>
              <th>{say("Instalment", "কিস্তি")}</th>
              <th>{draft.mode === "offset" ? say("After admission", "ভর্তির পর") : say("Due date", "শেষ তারিখ")}</th>
              {draft.heads.map((h) => (
                <th key={h}>{headName.get(h)}</th>
              ))}
              <th className="text-right">{say("Total", "মোট")}</th>
            </tr>
          </thead>
          <tbody>
            {draft.rows.map((r, i) => (
              <tr key={i}>
                <td className="text-muted">{bnNumber(i + 1)}</td>
                <td>{r.label}</td>
                <td>{draft.mode === "offset" ? say(`${bnNumber(Number(r.due))} ${plural(bnNumber(Number(r.due)), "day", "days")}`, `${bnNumber(Number(r.due))} দিন`) : bnDate(r.due)}</td>
                {draft.heads.map((h) => (
                  <td key={h}>{r.amounts[h] ? taka(parseAmount(r.amounts[h]) ?? 0) : "—"}</td>
                ))}
                <td className="text-right font-semibold">{taka(rowTotal(r, draft.heads))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3 + draft.heads.length} className="text-right font-medium">
                {say("Plan total", "প্ল্যানের মোট")}
              </td>
              <td className="text-right font-bold">{taka(draft.rows.reduce((t, r) => t + rowTotal(r, draft.heads), 0))}</td>
            </tr>
          </tfoot>
        </Table>
      </Card>
      {history}
    </>
  );
}
