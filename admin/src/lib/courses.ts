import "server-only";
import { createClient } from "@/lib/supabase/server";

// Courses and batches for pickers. Inactive ones are kept when a student already uses them.
export async function loadCourseOptions(keep: { courseId?: string | null; batchId?: string | null } = {}) {
  const supabase = await createClient();
  const [courses, batches] = await Promise.all([
    supabase.from("courses").select("id, name, active").order("name"),
    supabase.from("batches").select("id, name, course_id, active").order("name"),
  ]);
  if (courses.error) throw new Error(courses.error.message);
  if (batches.error) throw new Error(batches.error.message);
  return {
    courses: (courses.data ?? []).filter((c) => c.active || c.id === keep.courseId),
    batches: (batches.data ?? []).filter((b) => b.active || b.id === keep.batchId),
    allCourses: courses.data ?? [],
    allBatches: batches.data ?? [],
  };
}
