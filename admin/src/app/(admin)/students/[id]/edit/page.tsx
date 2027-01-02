import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { updateStudent } from "@/app/(admin)/students/actions";
import { StudentForm } from "@/components/student-form";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { formerHref } from "@/lib/other-pay";
import { CAN, can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Change the student's details", "স্টুডেন্টের তথ্য বদলান") };
}

export default async function EditStudentPage({ params }: PageProps<"/students/[id]/edit">) {
  const staff = await requireRole(CAN.editStudents);
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("students")
    .select("id, student_code, full_name, phone, guardian_name, guardian_phone, course_id, batch_id, admitted_on, blood_group, status, former")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();
  // Corrected at the counter: nobody else knows their roll and course.
  if (s.former) redirect(formerHref(s.id, s.student_code, can(staff.role, "takePayment")));
  const { courses, batches } = await loadCourseOptions({ courseId: s.course_id, batchId: s.batch_id });

  return (
    <>
      <PageHeader title={say("Change details", "তথ্য বদলান")} subtitle={`${s.full_name} · ${s.student_code}`} />
      <Card className="p-5 sm:p-6">
        <StudentForm
          action={updateStudent.bind(null, s.id)}
          courses={courses}
          batches={batches}
          defaults={s}
          showStatus
          cancelHref={`/students/${s.id}`}
          submitLabel={say("Save", "সেভ করুন")}
        />
      </Card>
    </>
  );
}
