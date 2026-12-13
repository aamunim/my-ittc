import type { Metadata } from "next";
import { createStudent } from "@/app/(admin)/students/actions";
import { StudentForm } from "@/components/student-form";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { CAN } from "@/lib/roles";

export const metadata: Metadata = { title: "নতুন স্টুডেন্ট" };

export default async function NewStudentPage() {
  await requireRole(CAN.editStudents);
  const { courses, batches } = await loadCourseOptions();
  return (
    <>
      <PageHeader title="নতুন স্টুডেন্ট" subtitle="অনেক স্টুডেন্ট একসাথে আনতে পরে Tracker থেকে Import ব্যবহার করুন।" />
      <Card className="p-5 sm:p-6">
        <StudentForm action={createStudent} courses={courses} batches={batches} cancelHref="/students" submitLabel="স্টুডেন্ট যোগ করুন" />
      </Card>
    </>
  );
}
