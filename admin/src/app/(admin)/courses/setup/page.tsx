import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, Field, PageHeader, btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDate, bnNumber } from "@/lib/format";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { saveBatchInfo, saveCampus, saveCourseInfo, saveSession } from "./actions";
import { SetupForm } from "./setup-form";

export function generateMetadata(): Metadata {
  return { title: say("Sessions, campuses and names", "সেশন, ক্যাম্পাস ও নাম") };
}

// Academic sessions, campuses, and renaming courses and batches (with a batch's session and a
// course's campus).
export default async function CourseSetupPage() {
  const staff = await requireStaff();
  const editable = can(staff.role, "editCourses");
  const campusAdmin = can(staff.role, "manageSettings");
  const supabase = await createClient();
  const [sessions, campuses, courses, batches] = await Promise.all([
    supabase.from("academic_sessions").select("id, name, starts_on, ends_on, is_current").order("starts_on", { ascending: false, nullsFirst: false }).order("name"),
    supabase.from("campuses").select("id, code, name, address, phone, active, created_at").order("created_at"),
    supabase.from("courses").select("id, name, campus_id, active").order("name"),
    supabase.from("batches").select("id, name, course_id, academic_session_id, active").order("name"),
  ]);
  for (const r of [sessions, campuses, courses, batches]) if (r.error) throw new Error(r.error.message);
  const sessionRows = sessions.data ?? [];
  const campusRows = campuses.data ?? [];
  const courseRows = courses.data ?? [];
  const batchRows = batches.data ?? [];
  const sessionName = new Map(sessionRows.map((s) => [s.id, s.name]));
  const batchesPerSession = new Map<string, number>();
  for (const b of batchRows) if (b.academic_session_id) batchesPerSession.set(b.academic_session_id, (batchesPerSession.get(b.academic_session_id) ?? 0) + 1);
  const coursesPerCampus = new Map<string, number>();
  for (const c of courseRows) coursesPerCampus.set(c.campus_id, (coursesPerCampus.get(c.campus_id) ?? 0) + 1);
  // Counted by the database: it hands out no more than a thousand rows at a time.
  const counts = await Promise.all(
    campusRows.map((c) => supabase.from("students").select("id", { count: "exact", head: true }).eq("campus_id", c.id).neq("status", "archived")),
  );
  for (const r of counts) if (r.error) throw new Error(r.error.message);
  const studentsPerCampus = new Map(campusRows.map((c, i) => [c.id, counts[i].count ?? 0]));
  const manyCampuses = campusRows.length > 1;
  const campusName = new Map(campusRows.map((c) => [c.id, c.name]));
  const firstCampus = campusRows[0]?.id;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={say("Sessions, campuses and names", "সেশন, ক্যাম্পাস ও নাম")}
        subtitle={say("Academic years (sessions), campuses, and changing the names of courses and batches.", "শিক্ষাবর্ষ (সেশন), ক্যাম্পাস, আর কোর্স ও ব্যাচের নাম বদলানো।")}
        actions={
          <Link href="/courses" className={btn.secondary}>
            {say("← Courses and batches", "← কোর্স ও ব্যাচ")}
          </Link>
        }
      />

      <section className="flex flex-col gap-2.5">
        <h2 className="text-[16.5px] font-bold">{say("Academic years (sessions)", "শিক্ষাবর্ষ (সেশন)")}</h2>
        <p className="text-[13px] text-muted">{say("New batches take the one marked “Current” by themselves.", "যেটা “চলতি” চিহ্ন দেওয়া, নতুন ব্যাচ খুললে সেটাই নিজে থেকে বসে।")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {sessionRows.map((s) => (
            <Card key={s.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[16px]">{s.name}</b>
                {s.is_current ? <Badge tone="ok">{say("Current", "চলতি")}</Badge> : null}
                <span className="text-[13px] text-muted">
                  {say(`${s.starts_on || s.ends_on ? `${s.starts_on ? bnDate(s.starts_on) : "?"} – ${s.ends_on ? bnDate(s.ends_on) : "?"}` : "No dates given"} · ${bnNumber(batchesPerSession.get(s.id) ?? 0)} ${plural(bnNumber(batchesPerSession.get(s.id) ?? 0), "batch", "batches")}`, `${s.starts_on || s.ends_on ? `${s.starts_on ? bnDate(s.starts_on) : "?"} – ${s.ends_on ? bnDate(s.ends_on) : "?"}` : "তারিখ দেওয়া নেই"} · ${bnNumber(batchesPerSession.get(s.id) ?? 0)}টি ব্যাচ`)}
                </span>
              </div>
              {editable ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-accent">{say("Change", "বদলান")}</summary>
                  <div className="pt-2">
                    <SessionFields action={saveSession} session={s} />
                  </div>
                </details>
              ) : null}
            </Card>
          ))}
          {editable ? (
            <Card className="p-4">
              <h3 className="mb-2 font-semibold">{say("New session", "নতুন সেশন")}</h3>
              <SessionFields action={saveSession} />
            </Card>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-[16.5px] font-bold">{say("Names of courses and batches", "কোর্স ও ব্যাচের নাম")}</h2>
        <p className="text-[13px] text-muted">{say("Old receipts and accounts stay as they were; the new name shows only in new places.", "নাম বদলালে পুরোনো রসিদ আর হিসাব যেমন ছিল তেমনই থাকে; শুধু নতুন জায়গায় নতুন নাম দেখাবে।")}</p>
        <div className="flex flex-col gap-2">
          {courseRows.map((c) => {
            const own = batchRows.filter((b) => b.course_id === c.id);
            return (
              <details key={c.id} className="rounded-2xl border border-line bg-card px-4 py-3">
                <summary className="cursor-pointer">
                  <b>{c.name}</b>
                  <span className="text-[13px] text-muted">
                    {say(` · ${bnNumber(own.length)} ${plural(bnNumber(own.length), "batch", "batches")}${manyCampuses ? ` · ${campusName.get(c.campus_id) ?? ""}` : ""}`, ` · ${bnNumber(own.length)}টি ব্যাচ${manyCampuses ? ` · ${campusName.get(c.campus_id) ?? ""}` : ""}`)}
                  </span>
                  {c.active ? null : (
                    <>
                      {" "}
                      <Badge>{say("Off", "বন্ধ")}</Badge>
                    </>
                  )}
                </summary>
                {editable ? (
                  <div className="flex flex-col gap-4 pt-3">
                    <SetupForm action={saveCourseInfo} submit={say("Save the course", "কোর্স সেভ করুন")} className="grid items-end gap-2.5 sm:grid-cols-[1.5fr_1fr_auto]">
                      <input type="hidden" name="id" value={c.id} />
                      <Field label={say("Name of the course", "কোর্সের নাম")}>
                        <input name="name" defaultValue={c.name} maxLength={120} required className={inputClass} />
                      </Field>
                      {manyCampuses ? (
                        <Field label={say("Campus", "ক্যাম্পাস")} hint={say("If you change it, all the students of this course move to that campus.", "বদলালে এই কোর্সের সব স্টুডেন্টও সেই ক্যাম্পাসে যাবে।")}>
                          <select name="campus_id" defaultValue={c.campus_id} className={inputClass}>
                            {campusRows
                              .filter((x) => x.active || x.id === c.campus_id)
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                          </select>
                        </Field>
                      ) : (
                        <span />
                      )}
                    </SetupForm>
                    {own.length ? (
                      <div className="flex flex-col gap-2 border-t border-line pt-3">
                        {own.map((b) => (
                          <SetupForm key={b.id} action={saveBatchInfo} submit={say("Save the batch", "ব্যাচ সেভ")} className="grid items-end gap-2.5 sm:grid-cols-[1.5fr_1fr_auto]">
                            <input type="hidden" name="id" value={b.id} />
                            <Field label={b.active ? say("Name of the batch", "ব্যাচের নাম") : say("Name of the batch (closed)", "ব্যাচের নাম (বন্ধ)")}>
                              <input name="name" defaultValue={b.name} maxLength={60} required className={inputClass} />
                            </Field>
                            <Field label={say("Session", "সেশন")}>
                              <select name="academic_session_id" defaultValue={b.academic_session_id ?? ""} className={inputClass}>
                                <option value="">{say("None", "কোনোটি নয়")}</option>
                                {sessionRows.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            </Field>
                          </SetupForm>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <ul className="pt-2 text-sm">
                    {own.map((b) => (
                      <li key={b.id}>
                        {b.name}
                        {b.academic_session_id ? <span className="text-muted"> · {sessionName.get(b.academic_session_id)}</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-[16.5px] font-bold">{say("Campus", "ক্যাম্পাস")}</h2>
        <p className="text-[13px] text-muted">
          {say("Each course belongs to one campus, and students are on the campus of their course. For now all staff see all campuses; keeping staff to one campus will come later.", "প্রতিটি কোর্স একটি ক্যাম্পাসের; স্টুডেন্ট তার কোর্সের ক্যাম্পাসে থাকে। এখনো সব স্টাফ সব ক্যাম্পাসের তথ্য দেখেন; স্টাফকে একটি ক্যাম্পাসে সীমিত করার ব্যবস্থা পরে আসবে।")}
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          {campusRows.map((c) => (
            <Card key={c.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[16px]">{c.name}</b>
                <span className="font-mono text-[12px] text-muted">{c.code}</span>
                {c.id === firstCampus ? <Badge tone="accent">{say("Main", "প্রধান")}</Badge> : null}
                {c.active ? null : <Badge>{say("Off", "বন্ধ")}</Badge>}
              </div>
              <div className="text-[13px] text-muted">
                {say(`${[c.address, c.phone].filter(Boolean).join(" · ") || "No address given"} · ${bnNumber(coursesPerCampus.get(c.id) ?? 0)} ${plural(bnNumber(coursesPerCampus.get(c.id) ?? 0), "course", "courses")} · ${bnNumber(studentsPerCampus.get(c.id) ?? 0)} ${plural(bnNumber(studentsPerCampus.get(c.id) ?? 0), "student", "students")}`, `${[c.address, c.phone].filter(Boolean).join(" · ") || "ঠিকানা দেওয়া নেই"} · ${bnNumber(coursesPerCampus.get(c.id) ?? 0)}টি কোর্স · ${bnNumber(studentsPerCampus.get(c.id) ?? 0)} জন স্টুডেন্ট`)}
              </div>
              {campusAdmin ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-accent">{say("Change", "বদলান")}</summary>
                  <div className="pt-2">
                    <SetupForm action={saveCampus} submit={say("Save the campus", "ক্যাম্পাস সেভ করুন")}>
                      <input type="hidden" name="id" value={c.id} />
                      <CampusFields campus={c} />
                      {c.id === firstCampus ? null : (
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" name="active" defaultChecked={c.active} className="size-4" />
                          {say("Open (new courses cannot be added to a closed campus)", "চালু (বন্ধ ক্যাম্পাসে নতুন কোর্স যোগ করা যায় না)")}
                        </label>
                      )}
                      {c.id === firstCampus ? <input type="hidden" name="active" value="on" /> : null}
                    </SetupForm>
                  </div>
                </details>
              ) : null}
            </Card>
          ))}
          {campusAdmin ? (
            <Card className="p-4">
              <h3 className="mb-2 font-semibold">{say("New campus", "নতুন ক্যাম্পাস")}</h3>
              <SetupForm action={saveCampus} submit={say("Add the campus", "ক্যাম্পাস যোগ করুন")}>
                <Field label={say("Code", "কোড")} hint={say("Capital English letters or digits, such as NORTH. It cannot be changed later.", "ইংরেজি বড় হাতের অক্ষর বা সংখ্যা, যেমন NORTH। পরে বদলানো যায় না।")}>
                  <input name="code" maxLength={16} required pattern="[A-Za-z0-9-]{1,16}" className={`${inputClass} font-mono uppercase`} />
                </Field>
                <CampusFields />
              </SetupForm>
            </Card>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function SessionFields({
  action,
  session,
}: {
  action: typeof saveSession;
  session?: { id: string; name: string; starts_on: string | null; ends_on: string | null; is_current: boolean };
}) {
  return (
    <SetupForm action={action} submit={session ? say("Save the session", "সেশন সেভ করুন") : say("Add the session", "সেশন যোগ করুন")}>
      {session ? <input type="hidden" name="id" value={session.id} /> : null}
      <Field label={say("Name", "নাম")}>
        <input name="name" defaultValue={session?.name ?? ""} maxLength={40} required placeholder={say("For example 2026-27", "যেমন ২০২৬-২৭")} className={inputClass} />
      </Field>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label={say("Start", "শুরু")}>
          <input type="date" name="starts_on" defaultValue={session?.starts_on ?? ""} className={inputClass} />
        </Field>
        <Field label={say("End", "শেষ")}>
          <input type="date" name="ends_on" defaultValue={session?.ends_on ?? ""} className={inputClass} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_current" defaultChecked={session?.is_current ?? false} className="size-4" />
        {say("Current session", "চলতি সেশন")}
      </label>
    </SetupForm>
  );
}

function CampusFields({ campus }: { campus?: { name: string; address: string | null; phone: string | null } }) {
  return (
    <>
      <Field label={say("Name", "নাম")}>
        <input name="name" defaultValue={campus?.name ?? ""} maxLength={80} required className={inputClass} />
      </Field>
      <div className="grid gap-2.5 sm:grid-cols-[1.5fr_1fr]">
        <Field label={say("Address", "ঠিকানা")}>
          <input name="address" defaultValue={campus?.address ?? ""} maxLength={200} className={inputClass} />
        </Field>
        <Field label={say("Phone", "ফোন")}>
          <input name="phone" defaultValue={campus?.phone ?? ""} maxLength={40} className={inputClass} />
        </Field>
      </div>
    </>
  );
}
