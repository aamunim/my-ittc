import Link from "next/link";
import { Badge, Card, btn, inputClass } from "@/components/ui";
import { rowsFor } from "@/lib/all-rows";
import { PLAN_STATUSES, collectedPercent, planState, planTimeline, type PlanStatus } from "@/lib/fee-overview";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { setPlanActive } from "./actions";

// The plans as cards: each with its installments drawn as a bar, its total, how many students
// have it and how much of what they were billed has come in.
export async function PlansTab({ editable, course, status, q }: { editable: boolean; course: string; status: PlanStatus; q: string }) {
  const supabase = await createClient();
  let query = supabase
    .from("fee_plans")
    .select(
      "id, name, active, activated_at, course_id, courses(name), fee_plan_installments(seq, label, due_offset_days, due_on, fee_plan_items(amount))",
    )
    .is("student_id", null)
    .order("active", { ascending: false })
    .order("name");
  if (course) query = query.eq("course_id", course);
  if (status === "active") query = query.eq("active", true);
  if (status === "draft") query = query.eq("active", false).is("activated_at", null);
  if (status === "off") query = query.eq("active", false).not("activated_at", "is", null);
  if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const [plans, courses] = await Promise.all([
    query,
    supabase.from("courses").select("id, name").order("name"),
  ]);
  for (const r of [plans, courses]) if (r.error) throw new Error(r.error.message);
  const list = plans.data ?? [];
  const stats = await rowsFor(
    list.map((p) => p.id),
    (ids, from, to) =>
      supabase
        .from("fee_plan_stats")
        .select("fee_plan_id, students, billed, paid, balance, overdue, overdue_students")
        .in("fee_plan_id", ids)
        .order("fee_plan_id")
        .range(from, to),
  );
  const statOf = new Map(stats.map((s) => [s.fee_plan_id, s]));

  return (
    <section aria-label={say("Fee plan", "ফি প্ল্যান")} className="flex flex-col gap-3">
      <form className="flex flex-wrap items-center gap-2" action="/fees">
        <input type="hidden" name="tab" value="plans" />
        <select name="course" defaultValue={course} aria-label={say("Course", "কোর্স")} className={`${inputClass} h-10 w-auto!`}>
          <option value="">{say("All courses", "সব কোর্স")}</option>
          {(courses.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status} aria-label={say("Status", "অবস্থা")} className={`${inputClass} h-10 w-auto!`}>
          {(Object.keys(PLAN_STATUSES) as PlanStatus[]).map((s) => (
            <option key={s} value={s}>
              {s === "all" ? say("All plans", "সব প্ল্যান") : say(`Only ${PLAN_STATUSES[s]}`, `শুধু ${PLAN_STATUSES[s]}`)}
            </option>
          ))}
        </select>
        <input
          name="q"
          defaultValue={q}
          placeholder={say("Find a plan…", "প্ল্যানের নাম খুঁজুন…")}
          maxLength={60}
          className={`${inputClass} h-10 w-56! max-w-full`}
        />
        <button type="submit" className={`${btn.secondary} h-10`}>
          {say("Show", "দেখান")}
        </button>
      </form>
      <p className="max-w-3xl text-sm text-muted">
        {say("Giving a plan copies its instalments to the student. Changing the plan later does not change the dues of those who already have it.", "প্ল্যান দিলে কিস্তিগুলো স্টুডেন্টের কাছে কপি হয়। পরে প্ল্যান বদলালে আগে যাদের দেওয়া হয়েছে তাদের বাকি বদলায় না।")}
      </p>

      {list.length === 0 ? (
        <Card className="p-5 text-sm text-muted">{say("No plan found.", "কোনো প্ল্যান পাওয়া যায়নি।")}</Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => {
            const steps = planTimeline(
              p.fee_plan_installments.map((i) => ({
                seq: i.seq,
                label: i.label,
                due_offset_days: i.due_offset_days,
                due_on: i.due_on,
                amount: i.fee_plan_items.reduce((s, x) => s + Number(x.amount), 0),
              })),
            );
            const total = steps.reduce((s, x) => s + x.amount, 0);
            const fixed = steps.some((x) => x.due_on);
            const s = statOf.get(p.id);
            const state = planState(p);
            const pct = s ? collectedPercent(Number(s.billed), Number(s.paid)) : null;
            return (
              <Card
                key={p.id}
                className={`flex flex-col gap-2 p-4 ${state === "off" ? "opacity-75" : ""} ${state === "draft" ? "border-dashed! border-warn-line!" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-[17px] font-semibold">
                      <Link href={`/fees/plans/${p.id}`} className="hover:text-accent">
                        {p.name}
                      </Link>
                    </h3>
                    <div className="text-[13px] text-muted">
                      {say(`${p.courses?.name ?? "—"} · ${bnNumber(steps.length)} ${plural(bnNumber(steps.length), "instalment", "instalments")} · ${fixed ? "on fixed dates" : "from the admission day"}`, `${p.courses?.name ?? "—"} · ${bnNumber(steps.length)} কিস্তি · ${fixed ? "নির্দিষ্ট তারিখে" : "ভর্তির দিন থেকে"}`)}
                    </div>
                  </div>
                  {state === "active" ? (
                    <Badge tone="ok">{say("Active", "চালু")}</Badge>
                  ) : state === "draft" ? (
                    <Badge tone="warn">{say("Draft", "খসড়া")}</Badge>
                  ) : (
                    <Badge>{say("Off", "বন্ধ")}</Badge>
                  )}
                </div>

                <ol aria-label={say("Instalments", "কিস্তি")} className="flex h-7 gap-0.5">
                  {steps.map((x, i) => {
                    const when = x.due_on
                      ? bnDate(x.due_on)
                      : x.due_offset_days
                        ? say(`${bnNumber(x.due_offset_days)} ${plural(bnNumber(x.due_offset_days), "day", "days")} after admission`, `ভর্তির ${bnNumber(x.due_offset_days)} দিন পর`)
                        : say("On the day of admission", "ভর্তির দিন");
                    return (
                      <li
                        key={x.seq}
                        title={`${x.label} · ${when} · ${taka(x.amount)}`}
                        style={{ flexGrow: x.share }}
                        className={`flex min-w-0 basis-0 items-center justify-center overflow-hidden rounded text-[11px] ${i === 0 ? "bg-accent text-white" : "bg-accent-soft text-accent-dark ring-1 ring-accent/20 ring-inset"}`}
                      >
                        <span className="truncate px-1">{steps.length === 1 ? say("At once", "একবারে") : bnNumber(x.seq)}</span>
                      </li>
                    );
                  })}
                </ol>

                <div className="flex items-baseline justify-between">
                  <b className="text-lg">{taka(total)}</b>
                  <span className="text-[13px] text-muted">{s ? say(`${bnNumber(s.students)}`, `${bnNumber(s.students)} জন`) : say("Not given to anyone yet", "এখনো কাউকে দেওয়া হয়নি")}</span>
                </div>
                {s && pct !== null ? (
                  <div>
                    <div
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      aria-label={say("Collection", "আদায়")}
                      className="h-2 overflow-hidden rounded-full bg-line"
                    >
                      <div className="h-full rounded-full bg-ok" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      {say(`Collected ${bnNumber(pct)}% · due ${taka(s.balance)}`, `আদায় ${bnNumber(pct)}% · বাকি ${taka(s.balance)}`)}
                      {s.overdue_students > 0 ? <span className="text-warn">{say(` · ${bnNumber(s.overdue_students)} overdue`, ` · ${bnNumber(s.overdue_students)} জনের মেয়াদ পার`)}</span> : null}
                    </div>
                  </div>
                ) : null}

                {state === "draft" ? <p className="text-xs text-warn">{say("Draft: it cannot be given to anyone until it is turned on.", "খসড়া: চালু না করা পর্যন্ত কাউকে দেওয়া যাবে না।")}</p> : null}
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-1 text-sm">
                  <Link href={`/fees/plans/${p.id}`} className={btn.link}>
                    {editable ? say("Open and edit", "খুলুন ও এডিট") : say("Open", "খুলুন")}
                  </Link>
                  {editable ? (
                    <>
                      <Link href={`/fees/plans/new?from=${p.id}`} className={btn.link}>
                        {say("Copy", "কপি")}
                      </Link>
                      {p.active && s && s.students > 0 ? (
                        <Link href={`/fees/plans/${p.id}/update`} className={btn.link}>
                          {say("Update earlier students", "পুরনোদের হালনাগাদ")}
                        </Link>
                      ) : null}
                      <form action={setPlanActive} className="ml-auto">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="active" value={String(!p.active)} />
                        <button
                          type="submit"
                          className={
                            state === "draft"
                              ? "rounded-lg bg-accent px-3 py-1 font-semibold text-white hover:bg-accent-dark"
                              : "text-muted hover:text-ink"
                          }
                        >
                          {p.active ? say("Turn off", "বন্ধ করুন") : say("Turn on", "চালু করুন")}
                        </button>
                      </form>
                    </>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
