import type { Metadata } from "next";
import Link from "next/link";
import { assignPlanToBatch } from "@/app/(admin)/fees/money-actions";
import { BatchPlanForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadPlanOptions } from "@/lib/fee-plan-load";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { loadBatch } from "../../load-batch";

export function generateMetadata(): Metadata {
  return { title: say("Give a plan to a batch", "ব্যাচকে প্ল্যান দিন") };
}

const PAGE = 1000;

export default async function BatchPlanPage({ params }: PageProps<"/courses/batches/[id]/plan">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  const supabase = await createClient();
  const b = await loadBatch(supabase, id);
  const back = `/students?batch=${b.id}&status=all`;

  const [plans, students] = await Promise.all([
    loadPlanOptions(supabase, b.course_id),
    supabase.from("students").select("id, student_code, full_name, status").eq("batch_id", b.id).order("student_code"),
  ]);
  if (students.error) throw new Error(students.error.message);
  // Who already has which of this course's plans. One row per installment, so a big batch
  // runs past PostgREST's 1000-row cap: read it page by page.
  const plansOf = new Map<string, Set<string>>();
  const planIds = plans.map((p) => p.id);
  for (let from = 0; planIds.length > 0; from += PAGE) {
    const page = await supabase
      .from("student_installments")
      .select("id, student_id, fee_plan_id, students!inner(batch_id)")
      .eq("students.batch_id", b.id)
      .in("fee_plan_id", planIds)
      .order("id")
      .range(from, from + PAGE - 1);
    if (page.error) throw new Error(page.error.message);
    for (const g of page.data ?? []) {
      if (!g.fee_plan_id) continue;
      const set = plansOf.get(g.student_id) ?? new Set<string>();
      plansOf.set(g.student_id, set.add(g.fee_plan_id));
    }
    if ((page.data ?? []).length < PAGE) break;
  }

  return (
    <>
      <PageHeader
        title={say("Give a plan to the whole batch", "পুরো ব্যাচকে প্ল্যান দিন")}
        subtitle={`${b.courses?.name ?? ""} › ${b.name}`}
        actions={
          <Link href="/courses" className={btn.secondary}>
            {say("← Courses and batches", "← কোর্স ও ব্যাচ")}
          </Link>
        }
      />
      {plans.length === 0 ? (
        <Notice tone="warn">{say("This course has no active plan. Make one in Fee setup first.", "এই কোর্সের কোনো চালু প্ল্যান নেই। আগে ফি সেটআপে প্ল্যান বানান।")}</Notice>
      ) : (students.data ?? []).length === 0 ? (
        <Notice tone="warn">{say("This batch has no students.", "এই ব্যাচে কোনো স্টুডেন্ট নেই।")}</Notice>
      ) : (
        <Card className="p-5">
          <BatchPlanForm
            action={assignPlanToBatch.bind(null, b.id)}
            plans={plans}
            students={(students.data ?? []).map((s) => ({
              id: s.id,
              code: s.student_code,
              name: s.full_name,
              status: s.status,
              plans: [...(plansOf.get(s.id) ?? [])],
            }))}
            requestId={crypto.randomUUID()}
            cancelHref={back}
          />
        </Card>
      )}
    </>
  );
}
