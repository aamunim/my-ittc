import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { todayDhaka } from "@/lib/format";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { ExamForm } from "../exam-form";

export function generateMetadata(): Metadata {
  return { title: say("New exam", "নতুন পরীক্ষা") };
}

export default async function NewExamPage() {
  await requireRole(CAN.manageExams);
  const { courses, batches } = await loadCourseOptions();
  const course = new Map(courses.map((c) => [c.id, c.name]));
  return (
    <>
      <PageHeader title={say("New exam", "নতুন পরীক্ষা")} subtitle={say("Fill this once. The fee, the reminders and the admit cards follow from it.", "একবার পূরণ করুন। ফি, মনে করানো আর প্রবেশপত্র সব এখান থেকেই হবে।")} />
      <ExamForm batches={batches.filter((b) => course.has(b.course_id)).map((b) => ({ id: b.id, label: `${course.get(b.course_id)} · ${b.name}` }))} today={todayDhaka()} exam={null} />
    </>
  );
}
