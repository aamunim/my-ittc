import { Card, btn, inputClass } from "@/components/ui";
import { chunks } from "@/lib/course-overview";
import { bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { AssignList, type AssignStudent } from "./assign-list";

const LIMIT = 300;

// "Plan assignment": a course's (or one batch's) active students with the plans they have, to
// give a plan to the ones ticked. Students with no plan are ticked to begin with.
export async function AssignTab({ editable, course, batch }: { editable: boolean; course: string; batch: string }) {
  const supabase = await createClient();
  const courses = await supabase.from("courses").select("id, name, active").order("name");
  if (courses.error) throw new Error(courses.error.message);

  const picker = (batches: { id: string; name: string }[]) => (
    <form className="flex flex-wrap items-center gap-2" action="/fees">
      <input type="hidden" name="tab" value="assign" />
      <select name="course" defaultValue={course} aria-label={say("Course", "কোর্স")} className={`${inputClass} h-10 w-auto!`}>
        <option value="">{say("— Choose a course —", "— কোর্স বাছুন —")}</option>
        {(courses.data ?? [])
          .filter((c) => c.active || c.id === course)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </select>
      {course ? (
        <select name="batch" defaultValue={batch} aria-label={say("Batch", "ব্যাচ")} className={`${inputClass} h-10 w-auto!`}>
          <option value="">{say("All batches", "সব ব্যাচ")}</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
          <option value="none">{say("Without a batch", "ব্যাচ ছাড়া")}</option>
        </select>
      ) : null}
      <button type="submit" className={`${btn.secondary} h-10`}>
        {say("Show", "দেখান")}
      </button>
    </form>
  );

  if (!course) {
    return (
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">{say("Give plans", "প্ল্যান প্রয়োগ")}</h2>
        <p className="text-sm text-muted">
          {say("Choose a course to see which plan its active students are on; then select students and give a plan to them together.", "কোর্স বাছলে তার চালু স্টুডেন্টরা কোন প্ল্যানে আছেন দেখাবে; বেছে নিয়ে একসাথে প্ল্যান দেওয়া যাবে।")}
        </p>
        {picker([])}
      </Card>
    );
  }

  let students = supabase
    .from("student_list")
    .select("id, student_code, full_name, batch_id, admitted_on, balance")
    .eq("course_id", course)
    .eq("status", "active")
    .order("student_code")
    .limit(LIMIT + 1);
  if (batch === "none") students = students.is("batch_id", null);
  else if (batch) students = students.eq("batch_id", batch);
  const [batches, list, plans, gaps, ruleRows] = await Promise.all([
    supabase.from("batches").select("id, name, active").eq("course_id", course).order("name"),
    students,
    supabase.from("fee_plans").select("id, name, active, activated_at").eq("course_id", course).is("student_id", null).order("name"),
    supabase.from("fee_plan_gaps").select("student_id").eq("course_id", course).eq("gap", "other_course"),
    supabase.from("discount_rules").select("id, name").eq("active", true).order("sort_order").order("name"),
  ]);
  for (const r of [batches, list, plans, gaps, ruleRows]) if (r.error) throw new Error(r.error.message);
  const rules = ruleRows.data ?? [];
  const planIds = (plans.data ?? []).map((p) => p.id);
  const rows = list.data ?? [];
  // Only of those shown, some at a time: the database gives at most 1,000 rows at once.
  const has = planIds.length
    ? await Promise.all(
        chunks(rows.slice(0, LIMIT).map((s) => s.id)).map((ids) =>
          supabase.from("student_fee_plans").select("student_id, fee_plan_id").in("fee_plan_id", planIds).in("student_id", ids),
        ),
      )
    : [];
  for (const r of has) if (r.error) throw new Error(r.error.message);

  const planName = new Map((plans.data ?? []).map((p) => [p.id, p.name]));
  const batchName = new Map((batches.data ?? []).map((b) => [b.id, b.name]));
  const plansOf = new Map<string, string[]>();
  for (const r of has.flatMap((x) => x.data ?? [])) plansOf.set(r.student_id, [...(plansOf.get(r.student_id) ?? []), planName.get(r.fee_plan_id) ?? "?"]);
  const otherCourse = new Set((gaps.data ?? []).map((g) => g.student_id));

  const shown: AssignStudent[] = rows.slice(0, LIMIT).map((s) => ({
    id: s.id,
    code: s.student_code,
    name: s.full_name,
    batch: s.batch_id ? (batchName.get(s.batch_id) ?? "") : "",
    admitted: s.admitted_on,
    balance: Number(s.balance),
    plans: plansOf.get(s.id) ?? [],
    otherCourse: otherCourse.has(s.id),
  }));
  const without = shown.filter((s) => s.plans.length === 0).length;
  const activePlans = (plans.data ?? []).filter((p) => p.active);

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{say("Give plans", "প্ল্যান প্রয়োগ")}</h2>
          <p className="text-sm text-muted">
            {say(`${bnNumber(shown.length)} active ${plural(bnNumber(shown.length), "student", "students")}${rows.length > LIMIT ? `+ (the first ${bnNumber(LIMIT)} are shown)` : ""}, without a plan `, `চালু স্টুডেন্ট ${bnNumber(shown.length)} জন${rows.length > LIMIT ? `+ (প্রথম ${bnNumber(LIMIT)} জন দেখানো হচ্ছে)` : ""}, প্ল্যান ছাড়া `)}<b className={without ? "text-warn" : ""}>{say(`${bnNumber(without)}`, `${bnNumber(without)} জন`)}</b>{say(`. Total due ${taka(shown.reduce((t, s) => t + s.balance, 0))}.`, `। বাকি মোট ${taka(shown.reduce((t, s) => t + s.balance, 0))}।`)}
          </p>
        </div>
        {picker((batches.data ?? []).filter((b) => b.active || b.id === batch))}
      </div>
      <AssignList
        key={`${course}:${batch}`}
        students={shown}
        plans={activePlans.map((p) => ({ id: p.id, name: p.name }))}
        rules={rules}
        drafts={(plans.data ?? []).filter((p) => !p.active && !p.activated_at).length}
        editable={editable}
      />
    </Card>
  );
}
