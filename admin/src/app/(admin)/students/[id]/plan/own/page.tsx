import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlanEditor } from "@/app/(admin)/fees/plans/plan-editor";
import { Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadHeads, loadPlan, loadPlanOptions } from "@/lib/fee-plan-load";
import { taka, todayDhaka } from "@/lib/format";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";
import { saveOwnPlan } from "./actions";

export function generateMetadata(): Metadata {
  return { title: say("Own plan", "নিজস্ব প্ল্যান") };
}

// A plan for one student, started from one of the course's plans and changed as needed.
export default async function OwnPlanPage({ params, searchParams }: PageProps<"/students/[id]/plan/own">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("students")
    .select("id, student_code, full_name, course_id, admitted_on, status, courses(name)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();
  const back = `/students/${s.id}`;

  const header = (
    <>
      <PageHeader
        title={say("Own plan", "নিজস্ব প্ল্যান")}
        subtitle={`${s.student_code} · ${s.full_name}${s.courses?.name ? ` · ${s.courses.name}` : ""}`}
        actions={
          <Link href={back} className={btn.secondary}>
            {say("← Student's page", "← স্টুডেন্টের পাতা")}
          </Link>
        }
      />
      {sp.new === "1" ? <Notice tone="ok">{say("The student has been added. Now make their own plan.", "স্টুডেন্ট যোগ হয়েছে। এখন তার নিজস্ব প্ল্যান বানান।")}</Notice> : null}
    </>
  );
  const stop = (text: string) => (
    <>
      {header}
      <Notice tone="warn">{text}</Notice>
    </>
  );
  if (s.status === "archived") return stop(say("A plan cannot be given to an archived student.", "আর্কাইভ করা স্টুডেন্টকে প্ল্যান দেওয়া যায় না।"));
  if (!s.course_id) return stop(say("This student has no course. Set one under Change details first.", "এই স্টুডেন্টের কোর্স দেওয়া নেই। আগে তথ্য বদলান থেকে কোর্স দিন।"));

  const [options, current] = await Promise.all([
    loadPlanOptions(supabase, s.course_id),
    supabase.from("student_list").select("plans").eq("id", s.id).maybeSingle(),
  ]);
  if (current.error) throw new Error(current.error.message);
  const has = (Array.isArray(current.data?.plans) ? current.data.plans : []) as { id: string; name: string }[];
  if (options.length === 0) return stop(say(`${s.courses?.name ?? "this course"} has no active plan. First make one in Fee setup; the own plan starts from it.`, `${s.courses?.name ?? "এই কোর্স"}-এর কোনো চালু প্ল্যান নেই। আগে ফি সেটআপে একটি প্ল্যান বানান, সেটা থেকে নিজস্ব প্ল্যান শুরু হবে।`));
  const base = options.find((o) => o.id === sp.base) ?? options[0];
  const heads = await loadHeads(supabase);
  const loaded = await loadPlan(supabase, base.id, heads);
  if (!loaded) notFound();
  const keep = new URLSearchParams(sp.new === "1" ? { new: "1" } : {});

  return (
    <>
      {header}
      <p className="text-sm text-muted">
        {say("Start from a plan of the course, then change the instalments and amounts for this student. The plan is only theirs; it cannot be given to anyone else and is not listed in Fee setup.", "কোর্সের একটি প্ল্যান থেকে শুরু করুন, তারপর কিস্তি আর টাকা এই স্টুডেন্টের মতো করে বদলান। প্ল্যানটি শুধু এই স্টুডেন্টের থাকবে; অন্য কাউকে দেওয়া যাবে না, ফি সেটআপের তালিকাতেও আসবে না।")}
      </p>
      {has.length > 0 ? (
        <Notice tone="warn">
          {say(`This student already has a plan (${has.map((x) => x.name).join(", ")}). An own plan adds its instalments to it and does not remove the earlier one; both would then be due. If the earlier one is wrong, do not give an own plan now.`, `এই স্টুডেন্টকে আগেই প্ল্যান দেওয়া আছে (${has.map((x) => x.name).join(", ")})। নিজস্ব প্ল্যান দিলে সেটার কিস্তিও যোগ হবে, আগেরটা সরবে না; তখন দুই প্ল্যানের টাকাই বাকি দেখাবে। আগেরটা ভুল হলে এখন নিজস্ব প্ল্যান দেবেন না।`)}
        </Notice>
      ) : null}
      <nav aria-label={say("Plan to start from", "শুরুর প্ল্যান")} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">{say("Start from:", "শুরু করুন:")}</span>
        {options.map((o) => {
          const q = new URLSearchParams(keep);
          q.set("base", o.id);
          return (
            <Link
              key={o.id}
              href={`?${q}`}
              aria-current={o.id === base.id ? "true" : undefined}
              className={`rounded-full border px-3 py-1 ${o.id === base.id ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-card"}`}
            >
              {o.name} · {taka(o.total)}
            </Link>
          );
        })}
      </nav>
      <PlanEditor
        key={base.id}
        action={saveOwnPlan.bind(null, s.id, base.id, crypto.randomUUID())}
        initial={loaded.draft}
        heads={heads.map((h) => ({ id: h.id, code: h.code, name: headLabel(h), active: h.active && h.code !== "OPENING" }))}
        courses={[]}
        studentsWithPlan={0}
        today={todayDhaka()}
        state="new"
        own={{ baseName: base.name, baseTotal: base.total, defaultStart: s.admitted_on ?? todayDhaka(), cancelHref: back }}
      />
    </>
  );
}
