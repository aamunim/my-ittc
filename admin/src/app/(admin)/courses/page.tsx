import type { Metadata } from "next";
import Link from "next/link";
import { Progress } from "@/app/(admin)/reports/report-parts";
import { Badge, Card, EmptyState, PageHeader, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { batchTone, indexOverview, paidPct, ZERO, type OverviewRow, type Totals } from "@/lib/course-overview";
import { shortTaka } from "@/lib/dashboard";
import { bnNumber, taka } from "@/lib/format";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { setActive } from "./actions";
import { AddBatchForm, AddCourseForm } from "./forms";

export function generateMetadata(): Metadata {
  return { title: say("Courses and batches", "কোর্স ও ব্যাচ") };
}

function ActiveToggle({ table, id, active }: { table: "courses" | "batches"; id: string; active: boolean }) {
  return (
    <form action={setActive}>
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={String(!active)} />
      <button type="submit" className={`${btn.link} text-sm`}>
        {active ? say("Close", "বন্ধ করুন") : say("Open again", "আবার চালু করুন")}
      </button>
    </form>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
  card = false,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "bad" | "ok";
  card?: boolean;
}) {
  const color = tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <div className={`min-w-0 rounded-xl px-3 py-2.5 ${card ? "border border-line bg-card px-4 py-3" : "bg-page"}`}>
      <div className="text-xs text-muted">{label}</div>
      <div className={`truncate text-lg font-semibold tabular-nums ${color}`}>{value}</div>
      {sub ? <div className="truncate text-xs text-muted">{sub}</div> : null}
    </div>
  );
}

// One batch line: name, students, how much of the fee is in, and what is still owed.
function BatchLine({ t }: { t: Totals }) {
  const pct = paidPct(t);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-muted">
        <span>
          {say(`${bnNumber(t.students)} ${plural(bnNumber(t.students), "student", "students")} · ${t.fee > 0 ? `Collected ${bnNumber(Math.round(pct))}%` : "No fees set"}`, `${bnNumber(t.students)} জন · ${t.fee > 0 ? `আদায় ${bnNumber(Math.round(pct))}%` : "ফি বসানো হয়নি"}`)}
        </span>
        <span className="tabular-nums">
          {t.due > 0 ? <span className="text-ink">{say(`Due ${taka(t.due)}`, `বাকি ${taka(t.due)}`)}</span> : <span className="text-ok">{say("Nothing due", "বাকি নেই")}</span>}
          {t.overdue > 0 ? <span className="text-bad">{say(` · overdue ${taka(t.overdue)}`, ` · মেয়াদোত্তীর্ণ ${taka(t.overdue)}`)}</span> : null}
        </span>
      </div>
      <Progress pct={pct} tone={batchTone(t)} />
    </div>
  );
}

export default async function CoursesPage() {
  const staff = await requireStaff();
  const editable = can(staff.role, "editCourses");
  const fees = can(staff.role, "editFees");
  const supabase = await createClient();
  const [courses, batches, plans, overview, campuses] = await Promise.all([
    supabase.from("courses").select("id, name, active").order("active", { ascending: false }).order("name"),
    supabase.from("batches").select("id, name, course_id, active").order("active", { ascending: false }).order("name"),
    supabase.from("fee_plans").select("course_id").eq("active", true).is("student_id", null),
    supabase.rpc("course_overview"),
    supabase.from("campuses").select("id, name, active").order("created_at"),
  ]);
  if (campuses.error) throw new Error(campuses.error.message);
  if (courses.error) throw new Error(courses.error.message);
  if (batches.error) throw new Error(batches.error.message);
  if (plans.error) throw new Error(plans.error.message);
  if (overview.error) throw new Error(overview.error.message);

  const ix = indexOverview((overview.data ?? []) as OverviewRow[]);
  const withPlan = new Set((plans.data ?? []).map((p) => p.course_id));
  const courseList = courses.data ?? [];
  const batchList = batches.data ?? [];
  const noCourse = ix.byCourse.get("");

  return (
    <>
      <PageHeader
        title={say("Courses and batches", "কোর্স ও ব্যাচ")}
        subtitle={say("A closed course or batch is no longer shown for new students; its old accounts stay.", "বন্ধ করা কোর্স বা ব্যাচ নতুন স্টুডেন্টের জন্য আর দেখাবে না; পুরোনো হিসাব থাকে।")}
        actions={
          <Link href="/courses/setup" className={btn.secondary}>
            {say("Sessions, campuses and names", "সেশন, ক্যাম্পাস ও নাম বদল")}
          </Link>
        }
      />

      {courseList.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            card
            label={say("Courses", "কোর্স")}
            value={bnNumber(courseList.filter((c) => c.active).length)}
            sub={say(`${bnNumber(courseList.length)} in all`, `মোট ${bnNumber(courseList.length)}টি`)}
          />
          <Stat
            card
            label={say("Open batches", "চালু ব্যাচ")}
            value={bnNumber(batchList.filter((b) => b.active).length)}
            sub={say(`${bnNumber(batchList.length)} in all`, `মোট ${bnNumber(batchList.length)}টি`)}
          />
          <Stat card label={say("Collected this month", "এ মাসে আদায়")} value={shortTaka(ix.all.collected_month)} tone="ok" />
          <Stat
            card
            label={say("Total due", "মোট বাকি")}
            value={shortTaka(ix.all.due)}
            sub={ix.all.overdue > 0 ? say(`Overdue ${shortTaka(ix.all.overdue)}`, `মেয়াদোত্তীর্ণ ${shortTaka(ix.all.overdue)}`) : undefined}
            tone={ix.all.overdue > 0 ? "bad" : undefined}
          />
        </div>
      ) : null}

      {editable ? (
        <Card className="p-4">
          <AddCourseForm campuses={(campuses.data ?? []).filter((c) => c.active)} />
        </Card>
      ) : null}

      {courseList.length === 0 ? (
        <EmptyState title={say("No courses yet", "এখনো কোনো কোর্স নেই")}>
          {editable ? say("Write a course name in the box above to add the first course.", "ওপরের ঘরে কোর্সের নাম লিখে প্রথম কোর্সটি যোগ করুন।") : say("Courses will show here once they are added.", "কোর্স যোগ হলে এখানে দেখাবে।")}
        </EmptyState>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {courseList.map((c) => {
          const list = batchList.filter((b) => b.course_id === c.id);
          const t = ix.byCourse.get(c.id) ?? ZERO;
          const loose = ix.noBatch.get(c.id);
          const hasPlan = withPlan.has(c.id);
          return (
            <Card key={c.id} className={`flex min-w-0 flex-col gap-4 p-5 ${c.active ? "" : "opacity-80"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="text-lg font-semibold">{c.name}</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {c.active ? null : <Badge>{say("Off", "বন্ধ")}</Badge>}
                    <Badge tone={hasPlan ? "ok" : "warn"}>{hasPlan ? say("✓ Has a fee plan", "✓ ফি প্ল্যান আছে") : say("! No fee plan", "! ফি প্ল্যান নেই")}</Badge>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Link href={`/students?course=${c.id}`} className={`${btn.link} text-sm`}>
                    {say("See the students", "স্টুডেন্ট দেখুন")}
                  </Link>
                  {editable ? <ActiveToggle table="courses" id={c.id} active={c.active} /> : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label={say("Batches", "ব্যাচ")} value={bnNumber(list.length)} sub={say(`${bnNumber(list.filter((b) => b.active).length)} open`, `চালু ${bnNumber(list.filter((b) => b.active).length)}টি`)} />
                <Stat label={say("Students", "স্টুডেন্ট")} value={bnNumber(t.students)} sub={say(`${bnNumber(t.active)} active`, `সক্রিয় ${bnNumber(t.active)} জন`)} />
                <Stat label={say("Collected this month", "এ মাসে আদায়")} value={shortTaka(t.collected_month)} />
                <Stat label={say("Due", "বাকি")} value={shortTaka(t.due)} tone={t.overdue > 0 ? "bad" : undefined} />
              </div>

              {t.fee > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
                    <span>{say(`Total fee ${taka(t.fee)}`, `মোট ফি ${taka(t.fee)}`)}</span>
                    <span>
                      {say(`Collected ${taka(t.paid)} (${bnNumber(Math.round(paidPct(t)))}%)`, `আদায় ${taka(t.paid)} (${bnNumber(Math.round(paidPct(t)))}%)`)}
                    </span>
                  </div>
                  <Progress pct={paidPct(t)} tone="accent" />
                </div>
              ) : null}

              {list.length > 0 || loose ? (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {list.map((b) => (
                    <li key={b.id} className="flex flex-col gap-2 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <Link href={`/courses/batches/${b.id}`} className={`${btn.link} font-medium`}>
                            {b.name}
                          </Link>
                          {b.active ? null : <Badge>{say("Off", "বন্ধ")}</Badge>}
                        </span>
                        <span className="flex flex-wrap items-center gap-3">
                          {fees ? (
                            <>
                              <Link href={`/courses/batches/${b.id}/plan`} className={`${btn.link} text-sm`}>
                                {say("Give a plan", "প্ল্যান দিন")}
                              </Link>
                              <Link href={`/courses/batches/${b.id}/charge`} className={`${btn.link} text-sm`}>
                                {say("Charge", "চার্জ")}
                              </Link>
                            </>
                          ) : null}
                          {editable ? <ActiveToggle table="batches" id={b.id} active={b.active} /> : null}
                        </span>
                      </div>
                      <BatchLine t={ix.byBatch.get(b.id) ?? ZERO} />
                    </li>
                  ))}
                  {loose ? (
                    <li className="flex flex-col gap-2 px-4 py-3">
                      <Link href={`/students?course=${c.id}`} className={`${btn.link} font-medium text-muted`}>
                        {say("No batch given", "ব্যাচ দেওয়া হয়নি")}
                      </Link>
                      <BatchLine t={loose} />
                    </li>
                  ) : null}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
                  {say(`No batches${editable && c.active ? " — add the first batch below." : "."}`, `কোনো ব্যাচ নেই${editable && c.active ? " — নিচে প্রথম ব্যাচটি যোগ করুন।" : "।"}`)}
                </p>
              )}
              {editable && c.active ? <AddBatchForm courseId={c.id} courseName={c.name} /> : null}
            </Card>
          );
        })}
      </div>

      {noCourse && noCourse.students > 0 ? (
        <Card className="flex flex-col gap-2 p-5">
          <h2 className="font-semibold">{say("No course given", "কোর্স দেওয়া হয়নি")}</h2>
          <BatchLine t={noCourse} />
        </Card>
      ) : null}
    </>
  );
}
