import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { setActive } from "./actions";
import { AddBatchForm, AddCourseForm } from "./forms";

export const metadata: Metadata = { title: "কোর্স ও ব্যাচ" };

function ActiveToggle({ table, id, active }: { table: "courses" | "batches"; id: string; active: boolean }) {
  return (
    <form action={setActive}>
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={String(!active)} />
      <button type="submit" className={`${btn.link} text-sm`}>
        {active ? "বন্ধ করুন" : "আবার চালু করুন"}
      </button>
    </form>
  );
}

export default async function CoursesPage() {
  const staff = await requireStaff();
  const editable = can(staff.role, "editCourses");
  const fees = can(staff.role, "editFees");
  const supabase = await createClient();
  const [courses, batches] = await Promise.all([
    supabase.from("courses").select("id, name, active").order("active", { ascending: false }).order("name"),
    supabase.from("batches").select("id, name, course_id, active").order("name"),
  ]);
  if (courses.error) throw new Error(courses.error.message);
  if (batches.error) throw new Error(batches.error.message);

  return (
    <>
      <PageHeader title="কোর্স ও ব্যাচ" subtitle="বন্ধ করা কোর্স বা ব্যাচ নতুন স্টুডেন্টের জন্য আর দেখাবে না; পুরোনো হিসাব থাকে।" />
      {editable ? (
        <Card className="p-4">
          <AddCourseForm />
        </Card>
      ) : null}
      {(courses.data ?? []).length === 0 ? <Card className="p-4 text-muted">এখনো কোনো কোর্স নেই।</Card> : null}
      {(courses.data ?? []).map((c) => {
        const list = (batches.data ?? []).filter((b) => b.course_id === c.id);
        return (
          <Card key={c.id} className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                {c.name} {c.active ? null : <Badge>বন্ধ</Badge>}
              </h2>
              <div className="flex items-center gap-4">
                <Link href={`/students?course=${c.id}`} className={`${btn.link} text-sm`}>
                  স্টুডেন্ট দেখুন
                </Link>
                {editable ? <ActiveToggle table="courses" id={c.id} active={c.active} /> : null}
              </div>
            </div>
            {list.length > 0 ? (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {list.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <Link href={`/students?batch=${b.id}`} className={btn.link}>
                      {b.name}
                    </Link>
                    <span className="flex flex-wrap items-center gap-3">
                      {b.active ? null : <Badge>বন্ধ</Badge>}
                      {fees ? (
                        <>
                          <Link href={`/courses/batches/${b.id}/plan`} className={`${btn.link} text-sm`}>
                            প্ল্যান দিন
                          </Link>
                          <Link href={`/courses/batches/${b.id}/charge`} className={`${btn.link} text-sm`}>
                            চার্জ
                          </Link>
                        </>
                      ) : null}
                      {editable ? <ActiveToggle table="batches" id={b.id} active={b.active} /> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">কোনো ব্যাচ নেই।</p>
            )}
            {editable && c.active ? <AddBatchForm courseId={c.id} courseName={c.name} /> : null}
          </Card>
        );
      })}
    </>
  );
}
