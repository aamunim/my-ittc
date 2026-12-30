import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Card, EmptyState, Notice, PageHeader, Table, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { CARD_STATE, EXAM_FILTERS, type ExamFilter, type ExamSheet, type ExamStudent, canManage, inFilter, owing, printable } from "@/lib/exams";
import { bnDate, bnNumber, taka, todayDhaka } from "@/lib/format";
import { photoLinks } from "@/lib/photo";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { ExamForm } from "../exam-form";
import { loadExam } from "../load";
import { CloseButton, DeleteButton, OpenButton, SitList, SpecialPermission } from "./exam-tools";
import { ExamTabs } from "./tabs";

export function generateMetadata(): Metadata {
  return { title: say("Exam", "পরীক্ষা") };
}

const FILTERS: Record<ExamFilter, { label: string }> = {
  all: { get label() {
    return say("All", "সবাই");
  } },
  open: { get label() {
    return say("Card open or ready", "কার্ড খোলা বা তৈরি");
  } },
  fee: { get label() {
    return say("Fee not paid", "ফি বাকি");
  } },
  dues: { get label() {
    return say("Older dues", "আগের বকেয়া");
  } },
  photo: { get label() {
    return say("No photo", "ছবি নেই");
  } },
};

function Face({ src, missing }: { src: string | undefined; missing: boolean }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
    <img src={src} alt="" className="h-10 w-8.5 shrink-0 rounded-md object-cover" />
  ) : (
    <span aria-hidden className={`grid h-10 w-8.5 shrink-0 place-items-center rounded-md border ${missing ? "border-dashed border-bad/50 text-bad" : "border-line bg-page text-muted"}`}>
      <Icon name="users" className="size-4" />
    </span>
  );
}

function Standing({ sheet }: { sheet: ExamSheet }) {
  const sit = sheet.students.filter((s) => s.may_sit);
  const n = (f: (s: ExamStudent) => boolean) => sit.filter(f).length;
  const parts = [
    { label: say("Admit card open", "প্রবেশপত্র খোলা"), n: n((s) => s.state === "open"), c: "bg-[#0f766e]" },
    { label: say("Ready, waiting for the day", "তৈরি, দিনের অপেক্ষা"), n: n((s) => s.state === "waiting"), c: "bg-accent" },
    { label: say("Exam fee not paid", "পরীক্ষার ফি বাকি"), n: n((s) => s.state === "fee"), c: "bg-[#e08a3c]" },
    { label: say("Only older dues left", "শুধু আগের বকেয়া"), n: n((s) => s.state === "dues"), c: "bg-[#a4262c]" },
    { label: say("Only the photo is missing", "শুধু ছবি নেই"), n: n((s) => s.state === "photo"), c: "bg-[#8b5cf6]" },
    { label: say("Exam over", "পরীক্ষা শেষ"), n: n((s) => s.state === "closed"), c: "bg-field" },
    { label: say("Not studying now", "এখন পড়ছে না"), n: n((s) => s.state === "inactive"), c: "bg-field" },
  ].filter((p) => p.n);
  return (
    <Card className="p-5">
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{say(`${bnNumber(sit.length)} may sit. Where each one stands`, `${bnNumber(sit.length)} জন বসতে পারবে। কে কোথায় আছে`)}</h2>
        {Number(sheet.fee_asked) ? (
          <span className="text-sm text-muted">
            {say("Exam fee collected: ", "পরীক্ষার ফি উঠেছে: ")}
            <b className="text-ink">{taka(sheet.fee_collected)}</b> / {taka(sheet.fee_asked)}
          </span>
        ) : null}
      </div>
      <div aria-hidden className="mb-3.5 flex gap-[3px]">
        {parts.map((p) => (
          <span key={p.label} className={`h-3.5 rounded ${p.c}`} style={{ flexGrow: p.n, flexBasis: 0 }} />
        ))}
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {parts.map((p) => (
          <div key={p.label} className="flex min-w-36 flex-col-reverse">
            <dt className="flex items-center gap-2 text-sm text-muted">
              <span aria-hidden className={`size-2.5 rounded-sm ${p.c}`} />
              {p.label}
            </dt>
            <dd className="text-[26px] leading-tight font-bold">{bnNumber(p.n)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export default async function ExamPage({ params, searchParams }: PageProps<"/exams/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const sheet = await loadExam(id);
  const { exam } = sheet;
  const manage = canManage(staff.role);
  const tab = sp.tab === "sit" ? "sit" : sp.tab === "settings" && manage ? "settings" : sp.tab === undefined && exam.status === "draft" ? "sit" : "overview";
  const filter = EXAM_FILTERS.find((f) => f === sp.f) ?? "all";
  const sit = sheet.students.filter((s) => s.may_sit);
  const late = owing(sheet.students);
  const undecided = sheet.students.filter((s) => s.may_sit === null).length;
  const shown = sit.filter((s) => inFilter(s, filter));
  const links = tab === "settings" ? new Map<string, string>() : await photoLinks(await createClient(), (tab === "sit" ? sheet.students : shown).map((s) => s.photo_path));
  const options = tab === "settings" ? await loadCourseOptions({ batchId: exam.batch_id, courseId: null }) : null;
  const courses = new Map(options?.allCourses.map((c) => [c.id, c.name]));
  const day = say(`starts ${bnDate(exam.starts_on)}`, `শুরু ${bnDate(exam.starts_on)}`);
  const opening = exam.status !== "open" ? "" : exam.opens_on > sheet.today ? say(` · cards open on ${bnDate(exam.opens_on)}`, ` · কার্ড খুলবে ${bnDate(exam.opens_on)}`) : say(` · cards opened on ${bnDate(exam.opens_on)}`, ` · কার্ড খুলেছে ${bnDate(exam.opens_on)}`);

  return (
    <>
      <PageHeader
        title={exam.name}
        subtitle={`${sheet.course} · ${sheet.batch} · ${day}${opening}`}
        actions={
          exam.status === "open" ? (
            <>
              {manage && late.length ? (
                <Link href={`/sms?exam=${id}`} className={btn.secondary}>
                  {say(`Remind the ${bnNumber(late.length)}`, `${bnNumber(late.length)} জনকে মনে করান`)}
                </Link>
              ) : null}
              {printable(sheet.students, true).length ? (
                <Link href={`/exams/${id}/cards`} className={btn.primary}>
                  <Icon name="print" className="size-4.5" />
                  {say("Print cards", "কার্ড প্রিন্ট")}
                </Link>
              ) : null}
            </>
          ) : null
        }
      />
      <ExamTabs id={id} on={tab} manage={manage} />

      {exam.status === "draft" ? <Notice tone="warn">{say("A draft: nobody has been asked for the fee yet, and the students see nothing. Decide who may sit, then finish the list.", "এটা খসড়া: এখনো কারো কাছে ফি চাওয়া হয়নি, স্টুডেন্টরাও কিছু দেখছে না। কে বসতে পারবে ঠিক করে তালিকা শেষ করুন।")}</Notice> : null}
      {exam.status === "closed" ? <Notice>{say("This exam is over. Its cards are shut.", "এই পরীক্ষা শেষ। এর কার্ড বন্ধ।")}</Notice> : null}

      {tab === "overview" ? (
        sit.length === 0 ? (
          <EmptyState
            art="people"
            title={say("Nobody may sit yet", "এখনো কেউ বসতে পারবে না")}
            action={
              <Link href={`/exams/${id}?tab=sit`} className={btn.primary}>
                {say("Who may sit", "কে বসতে পারবে")}
              </Link>
            }
          />
        ) : (
          <>
            <Standing sheet={sheet} />
            <section className="flex flex-col gap-3">
              <nav aria-label={say("Filter", "ছাঁকনি")} className="flex flex-wrap gap-2">
                {EXAM_FILTERS.map((f) => (
                  <Link key={f} href={`/exams/${id}?tab=overview${f === "all" ? "" : `&f=${f}`}`} aria-current={f === filter ? "true" : undefined} className={`rounded-xl border px-3.5 py-2 text-sm font-semibold ${f === filter ? "border-accent bg-accent-soft text-accent" : "border-line bg-card hover:border-accent"}`}>
                    {FILTERS[f].label} {bnNumber(sit.filter((s) => inFilter(s, f)).length)}
                  </Link>
                ))}
              </nav>
              {shown.length === 0 ? (
                <EmptyState art="done" title={say("Nobody here", "এখানে কেউ নেই")} />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <th>{say("Student", "স্টুডেন্ট")}</th>
                      <th>{say("Exam fee", "পরীক্ষার ফি")}</th>
                      <th>{say("Older dues", "আগের বকেয়া")}</th>
                      <th>{say("Admit card", "প্রবেশপত্র")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <span className="flex items-center gap-3">
                            <Face src={s.photo_path ? links.get(s.photo_path) : undefined} missing={!s.photo_path} />
                            <span className="min-w-0">
                              <Link href={`/students/${s.id}`} className="font-semibold hover:text-accent">
                                {s.name}
                              </Link>
                              <span className="block text-[13px] text-muted">
                                {s.code}
                                {s.photo_path ? "" : say(" · no photo", " · ছবি নেই")}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td>{exam.status === "draft" ? "—" : s.fee_left > 0 ? <Badge tone="bad">{say(`${taka(s.fee_left)} due`, `${taka(s.fee_left)} বাকি`)}</Badge> : <Badge tone="ok">{Number(exam.fee) ? say("Paid", "পরিশোধ") : say("None", "নেই")}</Badge>}</td>
                        <td>{s.dues_left > 0 ? <Badge tone={exam.need_dues ? "bad" : "warn"}>{say(`${taka(s.dues_left)} due`, `${taka(s.dues_left)} বাকি`)}</Badge> : <Badge tone="ok">{say("Clear", "পরিশোধ")}</Badge>}</td>
                        <td>
                          <Badge tone={CARD_STATE[s.state].tone}>
                            {CARD_STATE[s.state].label}
                            {s.state === "open" && s.card_seen_at ? say(", taken in the app", ", অ্যাপে নেওয়া") : ""}
                          </Badge>
                          {s.allowed_reason ? (
                            <span className="mt-1 block max-w-64 text-[13px] text-muted">
                              {say("Special permission", "বিশেষ অনুমতি")}: {s.allowed_by ?? "—"}, {bnDate(s.allowed_at)}: “{s.allowed_reason}”
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <span className="flex flex-col items-start gap-1.5">
                            {s.state === "open" || s.state === "waiting" ? (
                              <Link href={`/exams/${id}/cards?student=${s.id}`} className={btn.link}>
                                {say("Card", "কার্ড")}
                              </Link>
                            ) : null}
                            {(s.state === "fee" || s.state === "dues") && can(staff.role, "takePayment") ? (
                              <Link href={`/counter?id=${s.id}${s.fee_left > 0 && s.installment_id ? `&first=${s.installment_id}` : ""}`} className={btn.link}>
                                {say("Take payment", "টাকা নিন")}
                              </Link>
                            ) : null}
                            {exam.status === "open" && can(staff.role, "allowExamCard") && (s.allowed_reason || ["fee", "dues", "photo"].includes(s.state)) ? <SpecialPermission examId={id} studentId={s.id} given={Boolean(s.allowed_reason)} /> : null}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </section>
          </>
        )
      ) : tab === "sit" ? (
        <SitList
          exam={{ id, status: exam.status, min: exam.min_attendance }}
          manage={manage}
          rows={sheet.students.map((s) => ({ id: s.id, code: s.code, name: s.name, attendance: s.attendance, maySit: s.may_sit, reason: s.reason, photo: s.photo_path ? (links.get(s.photo_path) ?? null) : null }))}
          finish={
            exam.status === "draft" && manage ? (
              <OpenButton
                id={id}
                ready={sit.length > 0}
                question={say(
                  `${Number(exam.fee) ? `${taka(exam.fee)} will be charged to ${bnNumber(sit.length)}.` : `${bnNumber(sit.length)} may sit.`}${undecided ? ` ${bnNumber(undecided)} are not decided yet; you can still decide them later.` : ""} Finish the list?`,
                  `${Number(exam.fee) ? `${bnNumber(sit.length)} জনের হিসাবে ${taka(exam.fee)} যোগ হবে।` : `${bnNumber(sit.length)} জন বসতে পারবে।`}${undecided ? ` ${bnNumber(undecided)} জনের সিদ্ধান্ত বাকি; পরেও দেওয়া যাবে।` : ""} তালিকা শেষ করবেন?`,
                )}
                note={
                  Number(exam.fee)
                    ? say(`${taka(exam.fee)} will be added to ${bnNumber(sit.length)} students, to pay by ${bnDate(exam.fee_due_on)}. They see it in the app.`, `${bnNumber(sit.length)} জনের হিসাবে ${taka(exam.fee)} যোগ হবে, ${bnDate(exam.fee_due_on)} তারিখের মধ্যে দিতে হবে। তারা অ্যাপে দেখবে।`)
                    : say("The exam then shows in the students' app.", "এরপর স্টুডেন্টদের অ্যাপে পরীক্ষাটা দেখা যাবে।")
                }
                label={Number(exam.fee) ? say("Finish list and ask for the fee", "তালিকা শেষ করে ফি চান") : say("Finish the list", "তালিকা শেষ করুন")}
              />
            ) : null
          }
        />
      ) : (
        <>
          {exam.status === "closed" ? null : (
            <ExamForm
              batches={(options?.batches ?? []).filter((b) => courses.has(b.course_id)).map((b) => ({ id: b.id, label: `${courses.get(b.course_id)} · ${b.name}` }))}
              today={todayDhaka()}
              exam={exam}
            />
          )}
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="max-w-xl text-sm text-muted">
              {exam.status === "draft"
                ? say("Nobody has been charged for a draft, so it can be deleted.", "খসড়ার জন্য কারো কাছে টাকা চাওয়া হয়নি, তাই মুছে ফেলা যায়।")
                : exam.status === "open"
                  ? say("When the exam is over, close it: the cards shut and it leaves the students' app. The fees and receipts stay.", "পরীক্ষা শেষ হলে বন্ধ করুন: কার্ড বন্ধ হবে, স্টুডেন্টদের অ্যাপ থেকেও সরে যাবে। ফি ও রসিদ থেকে যাবে।")
                  : say("Closed by mistake? It can run again.", "ভুলে বন্ধ হয়েছে? আবার চালু করা যায়।")}
            </p>
            {exam.status === "draft" ? <DeleteButton id={id} /> : <CloseButton id={id} close={exam.status === "open"} />}
          </Card>
        </>
      )}
    </>
  );
}
