import Link from "next/link";
import { Badge, Card, Table, btn } from "@/components/ui";
import { bnDate, bnNumber, taka, todayDhaka } from "@/lib/format";
import { EXEMPT_KINDS, exemptKind, lateFeeExample, previewSummary } from "@/lib/late-fee";
import { createClient } from "@/lib/supabase/server";
import { exemptStudent, removeExemption } from "./actions";
import { ExemptForm } from "./late-exempt-form";
import { LateFeeForm } from "./late-form";

const LIST_LIMIT = 300;

// Late fees: the rule (with its optional second step), who never gets one, and what tonight's
// run will charge, worked out by the database with the same rules as the run.
export async function LateTab({ editable, settingsEditable }: { editable: boolean; settingsEditable: boolean }) {
  const supabase = await createClient();
  const [settings, preview, recent, exemptions, plans, courses, rules] = await Promise.all([
    supabase
      .from("app_settings")
      .select("late_fee_enabled, late_fee_amount, late_fee_grace_days, late_fee_since, late_fee_tier2_amount, late_fee_tier2_days")
      .single(),
    supabase.rpc("late_fee_preview"),
    supabase.from("late_fee_recent").select("charged_count, charged, waived").maybeSingle(),
    supabase
      .from("late_fee_exemptions")
      .select("id, student_id, fee_plan_id, course_id, discount_rule_id, reason, created_at")
      .order("created_at"),
    supabase.from("fee_plans").select("id, name, active, course_id").is("student_id", null).order("name"),
    supabase.from("courses").select("id, name, active").order("name"),
    supabase.from("discount_rules").select("id, name, active").order("sort_order").order("name"),
  ]);
  for (const r of [settings, preview, recent, exemptions, plans, courses, rules]) if (r.error) throw new Error(r.error.message);
  const a = settings.data;
  if (!a) throw new Error("app_settings missing");
  const rows = preview.data ?? [];
  const sum = previewSummary(rows);
  const exempt = exemptions.data ?? [];

  const studentIds = exempt.flatMap((x) => (x.student_id ? [x.student_id] : []));
  const students = studentIds.length
    ? await supabase.from("students").select("id, student_code, full_name").in("id", studentIds.slice(0, 500))
    : { data: [], error: null };
  if (students.error) throw new Error(students.error.message);
  const studentName = new Map((students.data ?? []).map((s) => [s.id, `${s.student_code} · ${s.full_name}`]));
  const courseName = new Map((courses.data ?? []).map((c) => [c.id, c.name]));
  const planName = new Map((plans.data ?? []).map((p) => [p.id, `${p.name} (${courseName.get(p.course_id) ?? "—"})`]));
  const ruleName = new Map((rules.data ?? []).map((r) => [r.id, r.name]));
  const describe = (x: (typeof exempt)[number]): [string, string] =>
    x.student_id
      ? [EXEMPT_KINDS.student, studentName.get(x.student_id) ?? "—"]
      : x.fee_plan_id
        ? [EXEMPT_KINDS.plan, planName.get(x.fee_plan_id) ?? "—"]
        : x.course_id
          ? [EXEMPT_KINDS.course, courseName.get(x.course_id) ?? "—"]
          : [EXEMPT_KINDS.rule, x.discount_rule_id ? (ruleName.get(x.discount_rule_id) ?? "—") : "—"];

  const today = todayDhaka();
  const on = a.late_fee_enabled;
  const tier2 = a.late_fee_tier2_amount !== null && a.late_fee_tier2_days !== null;
  const waived = Number(recent.data?.waived ?? 0);

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">বিলম্ব ফি-র নিয়ম</h2>
            {on ? <Badge tone="ok">চালু</Badge> : <Badge>বন্ধ</Badge>}
          </div>
          {settingsEditable ? (
            <LateFeeForm
              initial={{
                late_fee_enabled: on,
                late_fee_amount: Number(a.late_fee_amount),
                late_fee_grace_days: a.late_fee_grace_days,
                late_fee_tier2_amount: a.late_fee_tier2_amount === null ? null : Number(a.late_fee_tier2_amount),
                late_fee_tier2_days: a.late_fee_tier2_days,
              }}
              since={a.late_fee_since}
              today={today}
            />
          ) : (
            <div className="flex flex-col gap-2 text-[15px]">
              {on ? (
                <>
                  <div className="rounded-lg bg-page px-3.5 py-2.5">
                    শেষ তারিখের {bnNumber(a.late_fee_grace_days)} দিন পরও বাকি থাকলে <b>{taka(a.late_fee_amount)}</b>
                  </div>
                  {tier2 ? (
                    <div className="rounded-lg bg-page px-3.5 py-2.5">
                      {bnNumber(a.late_fee_tier2_days)} দিন পরও বাকি থাকলে আরো <b>{taka(a.late_fee_tier2_amount)}</b>
                    </div>
                  ) : null}
                  {a.late_fee_since ? <p className="text-[13px] text-muted">চালু আছে {bnDate(a.late_fee_since)} থেকে।</p> : null}
                </>
              ) : (
                <p className="text-sm text-muted">বিলম্ব ফি বন্ধ আছে।</p>
              )}
              <p className="text-[13px] text-muted">নিয়ম শুধু সুপার অ্যাডমিন বদলাতে পারেন।</p>
            </div>
          )}
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">আজ রাতে কী হবে</h2>
          {!on ? (
            <p className="text-sm text-muted">বিলম্ব ফি বন্ধ, তাই আজ রাতে কিছু বসবে না।</p>
          ) : sum.steps === 0 ? (
            <p className="text-sm text-muted">আজ রাতে কারো উপর বিলম্ব ফি বসবে না।</p>
          ) : (
            <div className="rounded-xl bg-warn-soft px-4 py-3">
              <div className="text-xl font-bold">
                {bnNumber(sum.students)} জন · {taka(sum.amount)}
              </div>
              <div className="text-sm text-muted">
                রাত ১টায় এর উপর বিলম্ব ফি বসবে{sum.steps > sum.students ? ` (${bnNumber(sum.steps)}টি কিস্তিতে)` : ""}।
              </div>
            </div>
          )}
          {sum.skipped > 0 ? <p className="text-sm">বাদের তালিকার কারণে {bnNumber(sum.skippedStudents)} জনের উপর বসবে না।</p> : null}
          <p className="text-sm text-muted">
            গত ৩০ দিনে বসেছে {taka(recent.data?.charged ?? 0)} ({bnNumber(recent.data?.charged_count ?? 0)}টি)
            {waived > 0 ? `, এর মধ্যে মাফ করা হয়েছে ${taka(waived)}` : ""}।
          </p>
          {rows.length > 0 ? (
            <a href="#late-list" className={`${btn.secondary} w-fit`}>
              তালিকা দেখুন ↓
            </a>
          ) : null}
        </Card>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="text-lg font-semibold">যাদের উপর বসবে না</h2>
          <p className="text-sm text-muted">
            এখানে রাখা স্টুডেন্ট, প্ল্যানের সবাই, কোর্সের সবাই, বা ছাড়ের নিয়মে ছাড় পাওয়া সবাই বিলম্ব ফি থেকে বাদ। আগে বসা ফি এতে উঠে
            যায় না; সেটা মাফ করতে স্টুডেন্টের খাতার লাইনটা বাতিল করুন।
          </p>
        </div>
        {exempt.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">কেউ বাদ নেই।</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>ধরন</th>
                <th>কে / কী</th>
                <th>কারণ</th>
                <th>কবে থেকে</th>
                {editable ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {exempt.map((x) => {
                const [kind, name] = describe(x);
                return (
                  <tr key={x.id}>
                    <td>
                      <Badge>{kind}</Badge>
                    </td>
                    <td>
                      {x.student_id ? (
                        <Link href={`/students/${x.student_id}`} className={btn.link}>
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </td>
                    <td className="text-muted">{x.reason ?? "—"}</td>
                    <td className="whitespace-nowrap">{bnDate(x.created_at)}</td>
                    {editable ? (
                      <td className="text-right">
                        <form action={removeExemption}>
                          <input type="hidden" name="id" value={x.id} />
                          <button type="submit" className={`${btn.link} text-sm`}>
                            সরান
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {editable ? (
          <ExemptForm
            plans={(plans.data ?? []).filter((p) => p.active).map((p) => ({ id: p.id, name: planName.get(p.id) ?? p.name }))}
            courses={(courses.data ?? []).filter((c) => c.active).map((c) => ({ id: c.id, name: c.name }))}
            rules={(rules.data ?? []).filter((r) => r.active).map((r) => ({ id: r.id, name: r.name }))}
          />
        ) : null}
      </Card>

      {rows.length > 0 ? (
        <Card id="late-list" className="flex scroll-mt-4 flex-col gap-3 p-5">
          <div>
            <h2 className="text-lg font-semibold">আজ রাতের তালিকা</h2>
            <p className="text-sm text-muted">
              রাতের আগে টাকা দিলে বসবে না। কাউকে আগেই বাদ দিতে &quot;বাদ দিন&quot; চাপুন; সে বাদের তালিকায় উঠবে, পরেও বসবে না যতক্ষণ না
              সরান।
            </p>
          </div>
          <Table>
            <thead>
              <tr>
                <th>স্টুডেন্ট</th>
                <th>কিস্তি</th>
                <th>শেষ তারিখ</th>
                <th>ধাপ</th>
                <th className="text-right">ফি</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, LIST_LIMIT).map((r) => {
                const why = exemptKind(r.exempt);
                return (
                  <tr key={`${r.installment_id}-${r.tier}`} className={why ? "text-muted" : ""}>
                    <td>
                      <Link href={`/students/${r.student_id}`} className={btn.link}>
                        {r.student_code}
                      </Link>{" "}
                      {r.full_name}
                    </td>
                    <td>{r.label}</td>
                    <td className="whitespace-nowrap">{bnDate(r.due_on)}</td>
                    <td>{r.tier === 2 ? <Badge tone="warn">দ্বিতীয়</Badge> : "প্রথম"}</td>
                    <td className="text-right whitespace-nowrap">{taka(r.amount)}</td>
                    <td className="text-right whitespace-nowrap">
                      {why ? (
                        <Badge>বাদ: {EXEMPT_KINDS[why]}</Badge>
                      ) : editable ? (
                        <form action={exemptStudent}>
                          <input type="hidden" name="student_id" value={r.student_id} />
                          <button type="submit" className={`${btn.link} text-sm`}>
                            বাদ দিন
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {rows.length > LIST_LIMIT ? (
            <p className="text-sm text-muted">
              প্রথম {bnNumber(LIST_LIMIT)}টি দেখানো হলো, মোট {bnNumber(rows.length)}টি।
            </p>
          ) : null}
        </Card>
      ) : null}
      <p className="text-xs text-muted">
        উদাহরণ: {bnDate(today)} তারিখের কিস্তি {bnDate(lateFeeExample(today, a.late_fee_grace_days))} রাতেও বাকি থাকলে প্রথম ফি বসে। শুধু
        চলমান স্টুডেন্টদের কিস্তিতে বসে, ইমপোর্টের &quot;পূর্বের হিসাব&quot;-এ বসে না। দ্বিতীয় ধাপ বসে শুধু যেখানে প্রথম ফি মাফ করা হয়নি।
      </p>
    </>
  );
}
