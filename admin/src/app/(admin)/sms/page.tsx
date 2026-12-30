import Link from "next/link";
import {
  Badge,
  EmptyState,
  Notice,
  PageHeader,
  Table,
  btn,
  inputClass,
} from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { examReminder, owing } from "@/lib/exams";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { CAN } from "@/lib/roles";
import { SMS_STATUS } from "@/lib/sms";
import { createClient } from "@/lib/supabase/server";
import { PAGE_ROWS, rowsFor } from "@/lib/all-rows";
import { say } from "@/lib/say";
import { loadExam } from "../exams/load";
import { RetryBatch, SmsComposer, type Row } from "./sms-composer";

export function generateMetadata() {
  return { title: say("Due reminders (SMS)", "বকেয়ার SMS") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A message still "sending" after ten minutes is stuck: the sender stopped. */
function olderThan10Min(at: string) {
  return Date.parse(at) < Date.now() - 10 * 60 * 1000;
}

const BATCHES = 15;

/** The newest messages, on until the last batches shown are whole. */
async function newestMessages(supabase: Awaited<ReturnType<typeof createClient>>) {
  const read = (from: number) =>
    supabase
      .from("sms_messages")
      .select("batch_id, kind, status, parts, created_at, created_by")
      .order("created_at", { ascending: false })
      .order("batch_id")
      .order("id")
      .range(from, from + PAGE_ROWS - 1);
  const rows: NonNullable<Awaited<ReturnType<typeof read>>["data"]> = [];
  for (;;) {
    const { data, error } = await read(rows.length);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < PAGE_ROWS || new Set(rows.map((m) => m.batch_id)).size > BATCHES) return rows;
  }
}

type DueRow = {
  id: string;
  student_code: string;
  full_name: string;
  phone: string | null;
  guardian_phone: string | null;
  course: string | null;
  batch: string | null;
  balance: number;
  overdue: number;
};

export default async function SmsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(CAN.approve);
  const sp = await searchParams;
  const g = typeof sp.g === "string" ? sp.g : "";
  const courseId =
    g.startsWith("c:") && UUID.test(g.slice(2)) ? g.slice(2) : undefined;
  const batchId =
    g.startsWith("b:") && UUID.test(g.slice(2)) ? g.slice(2) : undefined;
  const overdueOnly = sp.overdue === "1";
  const studentId =
    typeof sp.student === "string" && UUID.test(sp.student)
      ? sp.student
      : undefined;

  // Those an exam's page sent here: they may sit but their admit card waits for money.
  const exam = typeof sp.exam === "string" ? await loadExam(sp.exam) : null;
  const late = exam ? new Set(owing(exam.students).map((x) => x.id)) : null;

  const supabase = await createClient();
  const [settings, report, courses, batches, history] = await Promise.all([
    supabase
      .from("app_settings")
      .select("sms_enabled, sms_template, institution_name_bn")
      .single(),
    supabase.rpc("report_dues", {
      ...(courseId ? { p_course_id: courseId } : {}),
      ...(batchId ? { p_batch_id: batchId } : {}),
      p_overdue_only: overdueOnly,
    }),
    supabase.from("courses").select("id, name").order("name"),
    supabase.from("batches").select("id, name, course_id").order("name"),
    newestMessages(supabase),
  ]);
  if (settings.error) throw new Error(settings.error.message);
  if (report.error) throw new Error(report.error.message);
  if (courses.error) throw new Error(courses.error.message);
  if (batches.error) throw new Error(batches.error.message);

  const s = settings.data;
  let dues = ((report.data as unknown as { rows: DueRow[] }).rows ?? []).filter(
    (r) => Number(r.balance) > 0,
  );
  if (studentId) dues = dues.filter((r) => r.id === studentId);

  if (late) dues = dues.filter((r) => late.has(r.id));
  const template = exam
    ? examReminder({ name: exam.exam.name, starts: bnDate(exam.exam.starts_on), due: bnDate(exam.exam.fee_due_on && exam.exam.fee_due_on >= exam.today ? exam.exam.fee_due_on : exam.exam.opens_on >= exam.today ? exam.exam.opens_on : exam.exam.starts_on), fee: Number(exam.exam.fee) ? taka(exam.exam.fee).replace("৳", say("Tk ", "৳")) : null })
    : s.sms_template;

  // Last reminder per student; each part comes newest first.
  const sent = await rowsFor(
    dues.map((r) => r.id),
    (ids, from, to) =>
      supabase
        .from("sms_messages")
        .select("student_id, created_at")
        .in("student_id", ids)
        .eq("kind", "due_reminder")
        .eq("status", "sent")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
  );
  const lastSms = new Map<string, string>();
  for (const m of sent)
    if (m.student_id && !lastSms.has(m.student_id)) lastSms.set(m.student_id, m.created_at);
  const rows: Row[] = dues.map((r) => ({
    id: r.id,
    code: r.student_code,
    name: r.full_name,
    phone: r.guardian_phone ?? r.phone,
    course: r.course,
    batch: r.batch,
    due: Number(r.balance),
    overdue: Number(r.overdue),
    lastSms: lastSms.has(r.id) ? bnDateTime(lastSms.get(r.id)) : null,
  }));

  // Batches, newest first, with counts per status.
  const batchMap = new Map<
    string,
    {
      id: string;
      kind: string;
      at: string;
      by: string;
      counts: Record<string, number>;
      parts: number;
    }
  >();
  for (const m of history) {
    const b = batchMap.get(m.batch_id) ?? {
      id: m.batch_id,
      kind: m.kind,
      at: m.created_at,
      by: m.created_by,
      counts: {},
      parts: 0,
    };
    b.counts[m.status] = (b.counts[m.status] ?? 0) + 1;
    if (m.status === "sent") b.parts += m.parts;
    batchMap.set(m.batch_id, b);
  }
  const recent = [...batchMap.values()].slice(0, BATCHES);
  const staffIds = [...new Set(recent.map((b) => b.by))];
  const staff = staffIds.length
    ? await supabase
        .from("staff")
        .select("user_id, full_name")
        .in("user_id", staffIds)
    : { data: [] };
  const staffName = new Map(
    (staff.data ?? []).map((x) => [x.user_id, x.full_name]),
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={say("Due reminders (SMS)", "বকেয়ার SMS")}
        subtitle={say("Remind the guardians of those who owe money.", "যাদের কাছে টাকা বাকি, তাদের অভিভাবককে মনে করিয়ে দিন।")}
      />

      {!s.sms_enabled ? (
        <Notice tone="warn">
          {say("SMS is not on yet. The super admin can set up a provider in ", "SMS এখনো চালু হয়নি। সুপার অ্যাডমিন ")}
          <Link href="/settings?section=sms" className={btn.link}>
            {say("Settings → SMS", "সেটিং → SMS")}
          </Link>{say(" and turn it on.", " থেকে প্রোভাইডার বসিয়ে চালু করবেন।")}
        </Notice>
      ) : null}

      <form action="/sms" className="flex flex-wrap items-center gap-2">
        <select
          name="g"
          defaultValue={g}
          aria-label={say("Course or batch", "কোর্স বা ব্যাচ")}
          className={`${inputClass} h-9 w-auto!`}
        >
          <option value="">{say("All courses and batches", "সব কোর্স ও ব্যাচ")}</option>
          {(courses.data ?? []).map((c) => (
            <optgroup key={c.id} label={c.name}>
              <option value={`c:${c.id}`}>{say(`${c.name}: all batches`, `${c.name}: সব ব্যাচ`)}</option>
              {(batches.data ?? [])
                .filter((b) => b.course_id === c.id)
                .map((b) => (
                  <option key={b.id} value={`b:${b.id}`}>
                    {c.name} › {b.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            name="overdue"
            value="1"
            defaultChecked={overdueOnly}
            className="size-4"
          />
          {say("Overdue only", "শুধু মেয়াদ পার")}
        </label>
        <button
          type="submit"
          className={`${btn.secondary} h-9! px-3! text-sm!`}
        >
          {say("Show", "দেখুন")}
        </button>
        {studentId || g || overdueOnly || exam ? (
          <Link href="/sms" className={`${btn.link} text-sm`}>
            {say("Everyone", "সবাই")}
          </Link>
        ) : null}
      </form>

      {exam ? (
        <Notice>
          {say(`For ${exam.exam.name}: those who may sit but owe the exam fee or older dues.`, `${exam.exam.name}: যারা বসতে পারবে কিন্তু পরীক্ষার ফি বা আগের বকেয়া বাকি।`)}{" "}
          <Link href={`/exams/${exam.exam.id}`} className={btn.link}>
            {say("Back to the exam", "পরীক্ষায় ফিরুন")}
          </Link>
        </Notice>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState art="done" title={say("Nobody owes anything", "কারো কাছে বকেয়া নেই")}>
          {say("No student with dues fits this choice.", "এই বাছাইয়ে বাকি টাকার কোনো স্টুডেন্ট পাওয়া যায়নি।")}
        </EmptyState>
      ) : s.sms_enabled ? (
        <SmsComposer
          key={`${exam?.exam.id ?? ""}|${g}|${overdueOnly}|${studentId ?? ""}`}
          rows={rows}
          defaultTemplate={template}
          institution={s.institution_name_bn}
        />
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">{say("Sent lately", "সাম্প্রতিক পাঠানো")}</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-muted">{say("No SMS has been sent yet.", "এখনো কোনো SMS পাঠানো হয়নি।")}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{say("Time", "সময়")}</th>
                <th>{say("Who", "কে")}</th>
                <th>{say("Type", "ধরন")}</th>
                <th>{say("Status", "অবস্থা")}</th>
                <th>{say("SMS used", "SMS খরচ")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {recent.map((b) => {
                const left = (b.counts.queued ?? 0) + (b.counts.sending ?? 0);
                const canRetry =
                  (b.counts.failed ?? 0) > 0 ||
                  (b.counts.queued ?? 0) > 0 ||
                  ((b.counts.sending ?? 0) > 0 && olderThan10Min(b.at));
                return (
                  <tr key={b.id}>
                    <td className="whitespace-nowrap">{bnDateTime(b.at)}</td>
                    <td>{staffName.get(b.by) ?? "—"}</td>
                    <td>{b.kind === "test" ? say("Test", "পরীক্ষা") : say("Dues", "বকেয়া")}</td>
                    <td>
                      <span className="flex flex-wrap gap-1">
                        {(["sent", "failed", "queued", "sending"] as const)
                          .filter((k) => b.counts[k])
                          .map((k) => (
                            <Badge key={k} tone={SMS_STATUS[k].tone}>
                              {SMS_STATUS[k].label} {bnNumber(b.counts[k])}
                            </Badge>
                          ))}
                      </span>
                    </td>
                    <td>{bnNumber(b.parts)}</td>
                    <td>
                      {canRetry && s.sms_enabled ? (
                        <RetryBatch
                          batchId={b.id}
                          label={
                            left && !b.counts.failed
                              ? say("Send the rest", "বাকিগুলো পাঠান")
                              : say("Send again those that failed", "যায়নি এমনগুলো আবার পাঠান")
                          }
                        />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
