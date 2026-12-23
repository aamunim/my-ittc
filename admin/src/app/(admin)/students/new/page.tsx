import type { Metadata } from "next";
import { createStudent } from "@/app/(admin)/students/actions";
import { StudentForm } from "@/components/student-form";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("New student", "নতুন স্টুডেন্ট") };
}

export default async function NewStudentPage() {
  await requireRole(CAN.editStudents);
  const { courses, batches } = await loadCourseOptions();
  // Each course's plans in use (a student's own plans are not offered), with their totals.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fee_plans")
    .select("id, name, course_id, fee_plan_installments(fee_plan_items(amount))")
    .eq("active", true)
    .is("student_id", null)
    .order("name");
  if (error) throw new Error(error.message);
  const plans = (data ?? [])
    .map((p) => {
      const totals = p.fee_plan_installments.map((i) => i.fee_plan_items.reduce((s, x) => s + Number(x.amount), 0)).filter((t) => t > 0);
      return { id: p.id, name: p.name, course_id: p.course_id, total: totals.reduce((s, t) => s + t, 0), installments: totals.length };
    })
    .filter((p) => p.installments > 0);
  return (
    <>
      <PageHeader title={say("New student", "নতুন স্টুডেন্ট")} subtitle={say("To bring in many students at once, use Import from the Tracker.", "অনেক স্টুডেন্ট একসাথে আনতে পরে Tracker থেকে Import ব্যবহার করুন।")} />
      <Card className="p-5 sm:p-6">
        <StudentForm
          action={createStudent}
          courses={courses}
          batches={batches}
          plans={plans}
          cancelHref="/students"
          submitLabel={say("Add the student", "স্টুডেন্ট যোগ করুন")}
        />
      </Card>
    </>
  );
}
