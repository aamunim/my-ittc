import Link from "next/link";
import { Card, btn } from "@/components/ui";
import { allRows } from "@/lib/all-rows";
import { collectedPercent, courseCollection, coursesWithoutPlan, groupGaps, staleFixedPlans } from "@/lib/fee-overview";
import { bnDate, bnNumber, taka, todayDhaka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";

const SHOW_STUDENTS = 12;

// The overview: totals over every plan, what needs a look, and collection per course.
export async function OverviewTab() {
  const supabase = await createClient();
  // A plan of one student's own is a plan too, so there can be more than the database gives at once.
  const [allPlans, stats, gaps, courses, fixed] = await Promise.all([
    allRows((from, to) => supabase.from("fee_plans").select("id, name, active, course_id, student_id, courses(name)").order("id").range(from, to)),
    allRows((from, to) =>
      supabase.from("fee_plan_stats").select("fee_plan_id, students, billed, paid, balance, overdue").order("fee_plan_id").range(from, to),
    ),
    allRows((from, to) =>
      supabase.from("fee_plan_gaps").select("student_id, student_code, full_name, course_id, gap").order("full_name").order("student_id").order("gap").range(from, to),
    ),
    supabase.from("courses").select("id, name, active").order("name"),
    allRows((from, to) =>
      supabase
        .from("fee_plan_installments")
        .select("fee_plan_id, label, due_on, fee_plans!inner(student_id)")
        .is("fee_plans.student_id", null)
        .not("due_on", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  if (courses.error) throw new Error(courses.error.message);

  const everyPlan = allPlans.map((p) => ({
    id: p.id,
    name: p.name,
    active: p.active,
    course_id: p.course_id,
    course: p.courses?.name ?? "?",
    own: p.student_id !== null,
  }));
  const planRows = everyPlan.filter((p) => !p.own);
  const statRows = stats.map((s) => ({
    ...s,
    billed: Number(s.billed),
    paid: Number(s.paid),
    balance: Number(s.balance),
    overdue: Number(s.overdue),
  }));
  const courseName = new Map((courses.data ?? []).map((c) => [c.id, c.name]));

  const activePlans = planRows.filter((p) => p.active);
  const billed = statRows.reduce((s, x) => s + x.billed, 0);
  const paid = statRows.reduce((s, x) => s + x.paid, 0);
  const balance = statRows.reduce((s, x) => s + x.balance, 0);
  const overdue = statRows.reduce((s, x) => s + x.overdue, 0);
  const pct = collectedPercent(billed, paid);

  const { noPlan, otherCourse } = groupGaps(gaps, courseName);
  const gapCount = gaps.length;
  const stale = staleFixedPlans(planRows, fixed, todayDhaka());
  const bare = coursesWithoutPlan(courses.data ?? [], planRows);
  const byCourse = courseCollection(everyPlan, statRows);
  const issues = noPlan.length + (otherCourse.length > 0 ? 1 : 0) + stale.length + bare.length;

  return (
    <>
      <section aria-label={say("Overview", "সারসংক্ষেপ")} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Card className="px-4 py-3">
          <div className="text-[13px] text-muted">{say("Active plans", "চালু প্ল্যান")}</div>
          <div className="text-[22px] font-bold">{say(`${bnNumber(activePlans.length)}`, `${bnNumber(activePlans.length)}টি`)}</div>
          <div className="text-xs text-muted">{say(`in ${bnNumber(new Set(activePlans.map((p) => p.course_id)).size)} ${plural(bnNumber(new Set(activePlans.map((p) => p.course_id)).size), "course", "courses")}`, `${bnNumber(new Set(activePlans.map((p) => p.course_id)).size)}টি কোর্সে`)}</div>
        </Card>
        <Card className="px-4 py-3">
          <div className="text-[13px] text-muted">{say("Total billed from plans", "প্ল্যান থেকে মোট বিল")}</div>
          <div className="text-[22px] font-bold">{taka(billed)}</div>
          <div className="text-xs text-muted">
            {say(`Due ${taka(balance)} · overdue ${taka(overdue)}`, `বাকি ${taka(balance)} · মেয়াদ পার ${taka(overdue)}`)}
          </div>
        </Card>
        <Card className="px-4 py-3">
          <div className="text-[13px] text-muted">{say("Collected", "আদায় হয়েছে")}</div>
          <div className="text-[22px] font-bold">{pct === null ? "—" : `${bnNumber(pct)}%`}</div>
          <Meter pct={pct ?? 0} label={say("Total collected", "মোট আদায়")} />
        </Card>
        <Card className={`px-4 py-3 ${gapCount > 0 ? "border-warn-line! bg-warn-soft!" : ""}`}>
          <div className="text-[13px] text-muted">{say("Fee problems", "ফি-তে গোলমাল")}</div>
          <div className={`text-[22px] font-bold ${gapCount > 0 ? "text-warn" : ""}`}>
            {say(bnNumber(gapCount), `${bnNumber(gapCount)} জন`)}
          </div>
          <div className="text-xs text-muted">{say("No plan, or a plan of another course", "প্ল্যান নেই বা অন্য কোর্সের প্ল্যান")}</div>
        </Card>
      </section>

      <div className="grid items-start gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="flex flex-col p-5">
          <h2 className="text-lg font-semibold">{say("What needs a look", "যা দেখা দরকার")}</h2>
          {issues === 0 ? (
            <p className="mt-2 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">
              {say("All is well: every active student has a plan of their own course.", "সব ঠিক আছে: প্রত্যেক চালু স্টুডেন্টের নিজের কোর্সের প্ল্যান আছে।")}
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {noPlan.map((g) => (
                <Issue key={g.courseId} tone="warn">
                  <details>
                    <summary className="cursor-pointer">
                      <b>{g.course}</b>{say(`: ${bnNumber(g.students.length)} active ${plural(bnNumber(g.students.length), "student has", "students have")} no plan`, `: ${bnNumber(g.students.length)} জন চালু স্টুডেন্টকে কোনো প্ল্যান দেওয়া হয়নি`)}
                    </summary>
                    <StudentLinks students={g.students} plan />
                    <Link href={`/fees?tab=assign&course=${g.courseId}`} className={`${btn.link} mt-2 inline-block text-sm`}>
                      {say("Give plans together →", "একসাথে প্ল্যান দিন →")}
                    </Link>
                  </details>
                </Issue>
              ))}
              {otherCourse.length > 0 ? (
                <Issue tone="bad">
                  <details>
                    <summary className="cursor-pointer">
                      {say(`${bnNumber(otherCourse.length)} ${plural(bnNumber(otherCourse.length), "student has", "students have")} a plan of another course (the course was probably changed later)`, `${bnNumber(otherCourse.length)} জনের প্ল্যান অন্য কোর্সের (সম্ভবত পরে কোর্স বদলানো হয়েছে)`)}
                    </summary>
                    <StudentLinks students={otherCourse} />
                  </details>
                </Issue>
              ) : null}
              {stale.map((p) => (
                <Issue key={p.id} tone="warn">
                  <Link href={`/fees/plans/${p.id}`} className="hover:text-accent">
                    <b>{p.name}</b>{say(`: the date of instalment “${p.label}” (${bnDate(p.due_on)}) has passed${p.count > 1 ? `, ${bnNumber(p.count)} instalments in all` : ""}. Anyone given it now would be overdue from the start →`, `: কিস্তি “${p.label}”-এর তারিখ (${bnDate(p.due_on)}) পার হয়ে গেছে${p.count > 1 ? `, মোট ${bnNumber(p.count)}টি কিস্তির` : ""}। এখন কাউকে দিলে সেটা শুরু থেকেই মেয়াদোত্তীর্ণ হবে →`)}
                  </Link>
                </Issue>
              ))}
              {bare.map((c) => (
                <Issue key={c.id} tone="warn">
                  <b>{c.name}</b>{say(" The course has no active plan", " কোর্সের কোনো চালু প্ল্যান নেই")}
                </Issue>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted">{say("Students brought in by import have their old accounts without a plan, so they are not counted here.", "ইমপোর্ট করে আনা স্টুডেন্টদের পুরনো হিসাব প্ল্যান ছাড়া আসে, তাই তাঁরা এখানে গোনা হন না।")}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold">{say("Collected by course", "কোর্স অনুযায়ী আদায়")}</h2>
          {byCourse.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{say("No plan has been given to anyone yet.", "এখনো কাউকে প্ল্যান দেওয়া হয়নি।")}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-3">
              {byCourse.map((c) => {
                const p = collectedPercent(c.billed, c.paid) ?? 0;
                return (
                  <li key={c.id}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <Link href={`/fees?tab=plans&course=${c.id}&status=all`} className="truncate hover:text-accent">
                        {c.course}
                      </Link>
                      <span className="text-xs whitespace-nowrap text-muted">
                        {taka(c.paid)} / {taka(c.billed)} · <b className="text-ink">{bnNumber(p)}%</b>
                      </span>
                    </div>
                    <Meter pct={p} label={say(`${c.course}: collected`, `${c.course}: আদায়`)} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function Meter({ pct, label }: { pct: number; label: string }) {
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"
    >
      <div className="h-full rounded-full bg-ok" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Issue({ tone, children }: { tone: "warn" | "bad"; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 py-2.5 text-sm">
      <span aria-hidden className={`mt-1.5 size-2.5 flex-none rounded-full ${tone === "bad" ? "bg-bad" : "bg-[#d97706]"}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

function StudentLinks({
  students,
  plan = false,
}: {
  students: { student_id: string; student_code: string; full_name: string }[];
  plan?: boolean;
}) {
  const shown = students.slice(0, SHOW_STUDENTS);
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {shown.map((s) => (
        <Link
          key={s.student_id}
          href={plan ? `/students/${s.student_id}/plan` : `/students/${s.student_id}`}
          className="rounded-full border border-line bg-page px-2.5 py-0.5 text-[13px] hover:border-accent hover:text-accent"
        >
          {s.full_name} <span className="text-muted">{s.student_code}</span>
        </Link>
      ))}
      {students.length > shown.length ? (
        <span className="px-1 py-0.5 text-[13px] text-muted">{say(`${bnNumber(students.length - shown.length)} more`, `আরো ${bnNumber(students.length - shown.length)} জন`)}</span>
      ) : null}
      {plan ? <p className="w-full text-xs text-muted">{say("Click a name to open the page for giving that student a plan.", "নামে ক্লিক করলে সেই স্টুডেন্টকে প্ল্যান দেওয়ার পাতা খুলবে।")}</p> : null}
    </div>
  );
}
