import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { assignPlanToStudent } from "@/app/(admin)/fees/money-actions";
import { StudentPlanForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadPlanOptions } from "@/lib/fee-plan-load";
import { todayDhaka } from "@/lib/format";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Give a plan", "প্ল্যান দিন") };
}

export default async function StudentPlanPage({ params, searchParams }: PageProps<"/students/[id]/plan">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  const failed = (await searchParams).failed === "1";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("students")
    .select("id, student_code, full_name, course_id, admitted_on, status, courses(name)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();
  const back = `/students/${s.id}`;

  const header = (
    <>
      <PageHeader title={say("Give a plan", "প্ল্যান দিন")} subtitle={`${s.student_code} · ${s.full_name}`} />
      {failed ? <Notice tone="warn">{say("The student has been added, but the chosen plan could not be given. Give it again from here.", "স্টুডেন্ট যোগ হয়েছে, কিন্তু বাছাই করা প্ল্যান দেওয়া যায়নি। এখান থেকে আবার দিন।")}</Notice> : null}
    </>
  );
  const stop = (text: string) => (
    <>
      {header}
      <Notice tone="warn">{text}</Notice>
      <Link href={back} className={btn.secondary}>
        {say("← Student's page", "← স্টুডেন্টের পাতা")}
      </Link>
    </>
  );
  if (s.status === "archived") return stop(say("A plan cannot be given to an archived student.", "আর্কাইভ করা স্টুডেন্টকে প্ল্যান দেওয়া যায় না।"));
  if (!s.course_id) return stop(say("This student has no course. Set one under Change details first.", "এই স্টুডেন্টের কোর্স দেওয়া নেই। আগে তথ্য বদলান থেকে কোর্স দিন।"));

  const [plans, given] = await Promise.all([
    loadPlanOptions(supabase, s.course_id),
    supabase.from("student_installments").select("fee_plan_id").eq("student_id", s.id).not("fee_plan_id", "is", null),
  ]);
  if (given.error) throw new Error(given.error.message);
  const has = new Set((given.data ?? []).map((g) => g.fee_plan_id));
  const open = plans.filter((p) => !has.has(p.id));
  const own = (
    <Link href={`/students/${s.id}/plan/own`} className={btn.link}>
      {say("Make an own plan (only for this student) →", "নিজস্ব প্ল্যান বানান (শুধু এই স্টুডেন্টের জন্য) →")}
    </Link>
  );
  if (open.length === 0 && plans.length > 0)
    return (
      <>
        {stop(say(`This student already has all the active plans of ${s.courses?.name ?? "this course"}.`, `${s.courses?.name ?? "এই কোর্স"}-এর সব চালু প্ল্যান এই স্টুডেন্টকে আগেই দেওয়া হয়েছে।`))}
        {own}
      </>
    );
  if (open.length === 0) return stop(say(`${s.courses?.name ?? "this course"} has no active plan. Make one in Fee setup.`, `${s.courses?.name ?? "এই কোর্স"}-এর কোনো চালু প্ল্যান নেই। ফি সেটআপে প্ল্যান বানান।`));

  const today = todayDhaka();
  return (
    <>
      {header}
      <Card className="p-5">
        <StudentPlanForm
          action={assignPlanToStudent.bind(null, s.id)}
          plans={open}
          defaultStart={s.admitted_on ?? today}
          today={today}
          cancelHref={back}
        />
      </Card>
      <div>{own}</div>
    </>
  );
}
