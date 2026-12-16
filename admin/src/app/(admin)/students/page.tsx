import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { bnNumber, taka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { photoLinks } from "@/lib/photo";
import { can } from "@/lib/roles";
import { studentSearchFilter } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "স্টুডেন্ট" };

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Status = keyof typeof STUDENT_STATUS_NAMES;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export default async function StudentsPage({ searchParams }: PageProps<"/students">) {
  const staff = await requireStaff();
  const params = await searchParams;
  const q = one(params.q).slice(0, 60);
  const course = UUID.test(one(params.course)) ? one(params.course) : "";
  const batch = UUID.test(one(params.batch)) ? one(params.batch) : "";
  const statusParam = one(params.status);
  const status: Status | "" | "all" =
    statusParam === "all" ? "all" : Object.hasOwn(STUDENT_STATUS_NAMES, statusParam) ? (statusParam as Status) : "";
  const noPhoto = one(params.photo) === "none";
  const page = Math.max(1, Math.min(10000, Number.parseInt(one(params.page) || "1", 10) || 1));

  const link = (p: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (course) sp.set("course", course);
    if (batch) sp.set("batch", batch);
    if (status) sp.set("status", status);
    if (noPhoto) sp.set("photo", "none");
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `/students?${s}` : "/students";
  };

  const supabase = await createClient();
  const { allCourses, allBatches } = await loadCourseOptions();

  let query = supabase
    .from("students")
    .select("id, student_code, full_name, phone, status, course_id, batch_id, photo_path", { count: "exact" })
    .order("student_code")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const filter = studentSearchFilter(q);
  if (filter) query = query.or(filter);
  if (course) query = query.eq("course_id", course);
  if (batch) query = query.eq("batch_id", batch);
  if (status === "") query = query.neq("status", "archived");
  else if (status !== "all") query = query.eq("status", status);
  if (noPhoto) query = query.is("photo_path", null);
  const { data: students, count, error, status: httpStatus } = await query;
  // A page past the end (an old link, or students archived since): PostgREST answers 416.
  // Start again from page one.
  if (httpStatus === 416 && page > 1) redirect(link(1));
  if (error) throw new Error(error.message);

  const ids = (students ?? []).map((s) => s.id);
  const { data: balances } = ids.length
    ? await supabase.from("student_balances").select("student_id, balance").in("student_id", ids)
    : { data: [] };
  const photoOf = await photoLinks(supabase, (students ?? []).map((s) => s.photo_path));
  const balanceOf = new Map((balances ?? []).map((b) => [b.student_id, b.balance]));
  const courseName = new Map(allCourses.map((c) => [c.id, c.name]));
  const batchName = new Map(allBatches.map((b) => [b.id, b.name]));

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <>
      <PageHeader
        title="স্টুডেন্ট"
        subtitle={`${bnNumber(total)} জন`}
        actions={
          can(staff.role, "editStudents") ? (
            <>
              <Link href="/students/photos" className={btn.secondary}>
                ছবি আপলোড
              </Link>
              <Link href="/students/new" className={btn.primary}>
                নতুন স্টুডেন্ট
              </Link>
            </>
          ) : null
        }
      />

      <form role="search" className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
        <label className="sr-only" htmlFor="q">
          খুঁজুন
        </label>
        <input id="q" name="q" defaultValue={q} placeholder="Student ID, নাম বা ফোন" className={inputClass} />
        <select name="course" defaultValue={course} aria-label="কোর্স" className={inputClass}>
          <option value="">সব কোর্স</option>
          {allCourses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="batch" defaultValue={batch} aria-label="ব্যাচ" className={inputClass}>
          <option value="">সব ব্যাচ</option>
          {allBatches.map((b) => (
            <option key={b.id} value={b.id}>
              {courseName.get(b.course_id)} · {b.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status} aria-label="অবস্থা" className={inputClass}>
          <option value="">আর্কাইভ ছাড়া সব</option>
          {Object.entries(STUDENT_STATUS_NAMES).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
          <option value="all">সব</option>
        </select>
        <select name="photo" defaultValue={noPhoto ? "none" : ""} aria-label="ছবি" className={inputClass}>
          <option value="">ছবি থাক বা না থাক</option>
          <option value="none">ছবি নেই</option>
        </select>
        <button type="submit" className={btn.secondary}>
          খুঁজুন
        </button>
      </form>

      {students && students.length > 0 ? (
        <Table>
          <thead>
            <tr>
              <th scope="col">Student ID</th>
              <th scope="col">নাম</th>
              <th scope="col">কোর্স · ব্যাচ</th>
              <th scope="col">মোবাইল</th>
              <th scope="col" className="text-right!">
                বাকি
              </th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const bal = Number(balanceOf.get(s.id) ?? 0);
              return (
                <tr key={s.id}>
                  <td className="whitespace-nowrap font-mono text-[13px]">{s.student_code}</td>
                  <td>
                    <span className="inline-flex items-center gap-2">
                      {s.photo_path && photoOf.get(s.photo_path) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photoOf.get(s.photo_path)} alt="" width={28} height={34} loading="lazy" className="h-8.5 w-7 rounded object-cover" />
                      ) : (
                        <span aria-hidden className="h-8.5 w-7 rounded bg-page" />
                      )}
                      <Link href={`/students/${s.id}`} className={btn.link}>
                        {s.full_name}
                      </Link>
                    </span>{" "}
                    {s.status !== "active" ? <Badge>{STUDENT_STATUS_NAMES[s.status]}</Badge> : null}
                  </td>
                  <td>
                    {s.course_id ? courseName.get(s.course_id) : "—"}
                    {s.batch_id ? ` · ${batchName.get(s.batch_id) ?? ""}` : ""}
                  </td>
                  <td className="whitespace-nowrap">{s.phone ?? "—"}</td>
                  <td className={`text-right whitespace-nowrap ${bal > 0 ? "font-semibold text-accent" : "text-muted"}`}>
                    {taka(bal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <Card className="p-4 text-muted">{q || course || batch || status || noPhoto ? "কাউকে পাওয়া যায়নি।" : "এখনো কোনো স্টুডেন্ট নেই।"}</Card>
      )}

      {pages > 1 ? (
        <nav aria-label="পাতা" className="flex items-center gap-3 text-sm">
          {page > 1 ? (
            <Link href={link(page - 1)} className={btn.secondary}>
              আগের পাতা
            </Link>
          ) : null}
          <span className="text-muted">
            পাতা {bnNumber(page)} / {bnNumber(pages)}
          </span>
          {page < pages ? (
            <Link href={link(page + 1)} className={btn.secondary}>
              পরের পাতা
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
