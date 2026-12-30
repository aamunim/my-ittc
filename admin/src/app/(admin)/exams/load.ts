import "server-only";
import { notFound } from "next/navigation";
import type { ExamSheet } from "@/lib/exams";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One exam with all its students, or the "not found" page. */
export async function loadExam(id: string): Promise<ExamSheet> {
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("exam_sheet", { p_exam_id: id });
  if (error) throw new Error(error.message);
  if (!data) notFound();
  return data as unknown as ExamSheet;
}
