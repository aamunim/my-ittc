import type { Metadata } from "next";
import Link from "next/link";
import { assignPlanToBatch } from "@/app/(admin)/fees/money-actions";
import { BatchPlanForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadPlanOptions } from "@/lib/fee-plan-load";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { loadBatch } from "../../load-batch";

export const metadata: Metadata = { title: "ব্যাচকে প্ল্যান দিন" };

export default async function BatchPlanPage({ params }: PageProps<"/courses/batches/[id]/plan">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  const supabase = await createClient();
  const b = await loadBatch(supabase, id);
  const back = `/students?batch=${b.id}&status=all`;

  const [plans, students] = await Promise.all([
    loadPlanOptions(supabase, b.course_id),
    supabase.from("students").select("id, student_code, full_name, status, course_id").eq("batch_id", b.id).order("student_code"),
  ]);
  if (students.error) throw new Error(students.error.message);
  const ids = (students.data ?? []).map((s) => s.id);
  const given = ids.length
    ? await supabase.from("student_installments").select("student_id, fee_plan_id").in("student_id", ids).not("fee_plan_id", "is", null)
    : { data: [], error: null };
  if (given.error) throw new Error(given.error.message);
  const plansOf = new Map<string, string[]>();
  for (const g of given.data ?? []) {
    if (!g.fee_plan_id) continue;
    plansOf.set(g.student_id, [...(plansOf.get(g.student_id) ?? []), g.fee_plan_id]);
  }

  return (
    <>
      <PageHeader
        title="পুরো ব্যাচকে প্ল্যান দিন"
        subtitle={`${b.courses?.name ?? ""} › ${b.name}`}
        actions={
          <Link href="/courses" className={btn.secondary}>
            ← কোর্স ও ব্যাচ
          </Link>
        }
      />
      {plans.length === 0 ? (
        <Notice tone="warn">এই কোর্সের কোনো চালু প্ল্যান নেই। আগে ফি সেটআপে প্ল্যান বানান।</Notice>
      ) : (students.data ?? []).length === 0 ? (
        <Notice tone="warn">এই ব্যাচে কোনো স্টুডেন্ট নেই।</Notice>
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
              course_id: s.course_id,
              plans: plansOf.get(s.id) ?? [],
            }))}
            courseId={b.course_id}
            requestId={crypto.randomUUID()}
            cancelHref={back}
          />
        </Card>
      )}
    </>
  );
}
