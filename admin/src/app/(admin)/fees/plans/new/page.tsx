import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { todayDhaka } from "@/lib/format";
import { requireRole } from "@/lib/auth";
import type { PlanDraft } from "@/lib/fee-plan";
import { defaultHeads, loadHeads, loadPlan, loadPlanCourses } from "@/lib/fee-plan-load";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { AT_ADMISSION } from "@/lib/plan-builder";
import { say, headLabel } from "@/lib/say";
import { savePlan } from "../../actions";
import { PlanEditor } from "../plan-editor";

export function generateMetadata(): Metadata {
  return { title: say("New fee plan", "নতুন ফি প্ল্যান") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A new plan, empty or (?from=<plan>) a copy of another one.
export default async function NewPlanPage({ searchParams }: PageProps<"/fees/plans/new">) {
  await requireRole(CAN.editFees);
  const from = (await searchParams).from;
  const supabase = await createClient();
  const heads = await loadHeads(supabase);
  const source = typeof from === "string" && UUID.test(from) ? await loadPlan(supabase, from, heads) : null;

  const initial: PlanDraft = source
    ? { ...source.draft, name: say(`${source.draft.name} (copy)`, `${source.draft.name} (কপি)`) }
    : {
        name: "",
        courseId: "",
        mode: "offset",
        heads: defaultHeads(heads),
        rows: [{ label: AT_ADMISSION, due: "0", amounts: {} }],
      };
  const courses = await loadPlanCourses(supabase, source?.draft.courseId);

  return (
    <>
      <PageHeader
        title={source ? say(`Copy the plan: ${source.plan.name}`, `প্ল্যান কপি: ${source.plan.name}`) : say("New fee plan", "নতুন ফি প্ল্যান")}
        subtitle={say("After saving, the plan can be given from a student's page or a batch.", "সেভ করার পর স্টুডেন্টের পাতা বা ব্যাচ থেকে প্ল্যানটি দেওয়া যাবে।")}
      />
      <PlanEditor
        action={savePlan.bind(null, null)}
        initial={initial}
        heads={heads.map((h) => ({ id: h.id, code: h.code, name: headLabel(h), active: h.active && h.code !== "OPENING" }))}
        today={todayDhaka()}
        courses={courses}
        studentsWithPlan={0}
        state="new"
      />
    </>
  );
}
