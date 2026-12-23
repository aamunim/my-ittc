import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormAutoSubmit, SlashToSearch } from "@/components/form-autosubmit";
import { Icon } from "@/components/icons";
import { EmptyState, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { bnNumber, taka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { photoLinks } from "@/lib/photo";
import { can } from "@/lib/roles";
import { BLOOD_GROUPS } from "@/lib/student-form";
import { type ListParams, SORTS, hasFilters, listHref, readListParams } from "@/lib/student-list";
import { SORT_ORDER, applyListFilters } from "@/lib/student-list-query";
import { createClient } from "@/lib/supabase/server";
import { plural, say, headLabel } from "@/lib/say";
import { type BulkOptions, BulkBar } from "./bulk-bar";
import { StudentPeek } from "./student-peek";

export function generateMetadata(): Metadata {
  return { title: say("Students", "স্টুডেন্ট") };
}

const PAGE_SIZE = 50;

const TABS: { status: ListParams["status"]; label: string }[] = [
  { status: "", get label() {
    return say("Active", "চলমান");
  } },
  { status: "completed", get label() {
    return say("Completed", "সম্পন্ন");
  } },
  { status: "dropped", get label() {
    return say("Dropped out", "বাদ পড়েছে");
  } },
  { status: "archived", get label() {
    return say("Archived", "আর্কাইভ");
  } },
  { status: "all", get label() {
    return say("All", "সব");
  } },
];

const STATUS_PILL: Record<keyof typeof STUDENT_STATUS_NAMES, string> = {
  active: "bg-ok-soft text-ok",
  completed: "bg-accent-soft text-accent",
  dropped: "bg-warn-soft text-warn",
  archived: "bg-page text-muted",
};

const chip = (on: boolean, warm = false) =>
  `inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] whitespace-nowrap ${
    on ? (warm ? "border-[#f47230] bg-[#f47230] text-white" : "border-accent bg-accent text-white") : "border-field bg-card hover:border-accent"
  }`;

export default async function StudentsPage({ searchParams }: PageProps<"/students">) {
  const staff = await requireStaff();
  const p = readListParams(await searchParams);
  const supabase = await createClient();
  const { allCourses, allBatches } = await loadCourseOptions();

  const count = (status: string | null, extra: Partial<ListParams> = {}) => {
    let q = applyListFilters(supabase.from("student_list").select("id", { count: "exact", head: true }), { ...p, ...extra }, false);
    if (status) q = q.eq("status", status as keyof typeof STUDENT_STATUS_NAMES);
    return q;
  };
  const order = SORT_ORDER[p.sort];
  const listQuery = applyListFilters(
    supabase
      .from("student_list")
      .select("id, student_code, full_name, phone, status, course_id, batch_id, photo_path, balance, fee, paid, overdue", { count: "exact" }),
    p,
  )
    .order(order.column as "student_code", { ascending: order.ascending, nullsFirst: false })
    .order("student_code")
    .range((p.page - 1) * PAGE_SIZE, p.page * PAGE_SIZE - 1);

  const [list, active, completed, dropped, archived, overdueCount, noPhotoCount, noPlanCount] = await Promise.all([
    listQuery,
    count("active"),
    count("completed"),
    count("dropped"),
    count("archived"),
    applyListFilters(supabase.from("student_list").select("id", { count: "exact", head: true }), { ...p, money: "overdue" }),
    applyListFilters(supabase.from("student_list").select("id", { count: "exact", head: true }), { ...p, noPhoto: true }),
    applyListFilters(supabase.from("student_list").select("id", { count: "exact", head: true }), { ...p, noPlan: true }),
  ]);
  // A page past the end (an old link, or students moved since): PostgREST answers 416.
  if (list.status === 416 && p.page > 1) redirect(listHref(p, { page: 1 }));
  if (list.error) throw new Error(list.error.message);

  const tabCount: Record<string, number> = {
    "": active.count ?? 0,
    completed: completed.count ?? 0,
    dropped: dropped.count ?? 0,
    archived: archived.count ?? 0,
  };
  tabCount.all = tabCount[""] + tabCount.completed + tabCount.dropped + tabCount.archived;

  const students = list.data ?? [];
  const photoOf = await photoLinks(supabase, students.map((s) => s.photo_path));
  const courseName = new Map(allCourses.map((c) => [c.id, c.name]));
  const batchName = new Map(allBatches.map((b) => [b.id, b.name]));
  const total = list.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canEdit = can(staff.role, "editStudents");
  const canTake = can(staff.role, "takePayment");
  const rights = {
    edit: canEdit,
    fees: can(staff.role, "editFees"),
    payLinks: canTake,
    idCards: can(staff.role, "idCards"),
    exportList: canEdit,
  };
  const canBulk = Object.values(rights).some(Boolean);
  // What the bulk dialogs offer; only loaded for those who can use them.
  let bulkOptions: BulkOptions = { batches: [], plans: [], heads: [] };
  if (rights.edit || rights.fees) {
    const [plans, heads] = await Promise.all([
      supabase.from("fee_plans").select("id, name, course_id").eq("active", true).is("student_id", null).order("name"),
      supabase.from("fee_heads").select("id, name_bn, name_en").eq("active", true).order("sort_order"),
    ]);
    bulkOptions = {
      batches: allBatches.filter((b) => b.active).map((b) => ({ id: b.id, label: `${courseName.get(b.course_id) ?? ""} · ${b.name}` })),
      plans: (plans.data ?? []).map((x) => ({ id: x.id, label: `${courseName.get(x.course_id) ?? ""} · ${x.name}` })),
      heads: (heads.data ?? []).map((h) => ({ id: h.id, label: headLabel(h) })),
    };
  }
  const batches = p.course ? allBatches.filter((b) => b.course_id === p.course) : allBatches;
  const where = (s: { course_id: string | null; batch_id: string | null }) =>
    [s.course_id ? courseName.get(s.course_id) : null, s.batch_id ? batchName.get(s.batch_id) : null];

  return (
    <>
      <SlashToSearch inputId="student-q" />
      <FormAutoSubmit formId="student-filters" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold">{say("Students", "স্টুডেন্ট")}</h1>
          <p className="text-muted">
            {say(`${bnNumber(total)} ${plural(bnNumber(total), "student", "students")}${hasFilters(p) ? " (filtered)" : ""}`, `${bnNumber(total)} জন${hasFilters(p) ? " (ফিল্টার করা)" : ""}`)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit ? (
            <>
              <Link href={listHref(p, {}, "/students/export")} prefetch={false} className={`${btn.secondary} h-10 rounded-xl px-4`}>
                <Icon name="upload" className="size-4 rotate-180" />{say(" Export", " এক্সপোর্ট")}
              </Link>
              <Link href="/students/photos" className={`${btn.secondary} h-10 rounded-xl px-4`}>
                {say("Upload photos", "ছবি আপলোড")}
              </Link>
              <Link href="/students/new" className={`${btn.primary} h-10 rounded-xl px-4`}>
                <Icon name="plus" className="size-4" />{say(" New student", " নতুন স্টুডেন্ট")}
              </Link>
            </>
          ) : null}
        </div>
      </header>

      <nav aria-label={say("Status", "অবস্থা")} className="-mb-1 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => {
          const on = p.status === t.status;
          return (
            <Link
              key={t.label}
              href={listHref(p, { status: t.status })}
              aria-current={on ? "page" : undefined}
              className={`-mb-px border-b-[3px] px-3.5 pt-1.5 pb-2.5 whitespace-nowrap ${on ? "border-accent font-semibold text-accent" : "border-transparent text-muted hover:text-ink"}`}
            >
              {t.label} <b className={on ? "" : "text-ink"}>{bnNumber(tabCount[t.status])}</b>
            </Link>
          );
        })}
      </nav>

      <form id="student-filters" role="search" className="flex flex-wrap items-center gap-2">
        {p.status ? <input type="hidden" name="status" value={p.status} /> : null}
        {p.money ? <input type="hidden" name="money" value={p.money} /> : null}
        {p.noPhoto ? <input type="hidden" name="photo" value="none" /> : null}
        {p.noPlan ? <input type="hidden" name="plan" value="none" /> : null}
        {p.view !== "table" ? <input type="hidden" name="view" value={p.view} /> : null}
        <label className="flex h-11 min-w-60 flex-1 items-center gap-2 rounded-xl border border-field bg-card px-3 focus-within:border-accent">
          <Icon name="search" className="size-4.5 shrink-0 text-muted" />
          <input
            id="student-q"
            name="q"
            defaultValue={p.q}
            placeholder={say("Name, student ID or phone", "নাম, Student ID বা ফোন")}
            aria-label={say("Search", "খুঁজুন")}
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent"
            style={{ outline: "none" }}
          />
          <kbd className="rounded border border-line px-1.5 font-sans text-[11px] text-muted">/</kbd>
        </label>
        <select name="course" defaultValue={p.course} aria-label={say("Course", "কোর্স")} className={`${chip(Boolean(p.course))} pr-2`}>
          <option value="">{say("All courses", "সব কোর্স")}</option>
          {allCourses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="batch" defaultValue={p.batch} aria-label={say("Batch", "ব্যাচ")} className={`${chip(Boolean(p.batch))} pr-2`}>
          <option value="">{say("All batches", "সব ব্যাচ")}</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {p.course ? b.name : `${courseName.get(b.course_id)} · ${b.name}`}
            </option>
          ))}
        </select>
        <select name="blood" defaultValue={p.blood} aria-label={say("Blood group", "রক্তের গ্রুপ")} className={`${chip(Boolean(p.blood))} pr-2`}>
          <option value="">{say("Blood group", "রক্তের গ্রুপ")}</option>
          {BLOOD_GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={p.sort === "code" ? "" : p.sort} aria-label={say("Order", "সাজানো")} className={`${chip(false)} pr-2`}>
          {Object.entries(SORTS).map(([k, l]) => (
            <option key={k} value={k === "code" ? "" : k}>
              {say(`Order: ${l}`, `সাজান: ${l}`)}
            </option>
          ))}
        </select>
        <button type="submit" className="sr-only">
          {say("Search", "খুঁজুন")}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={listHref(p, { money: p.money === "overdue" ? "" : "overdue" })} className={chip(p.money === "overdue", true)}>
          {say("Overdue ", "মেয়াদ পার ")}<b>{bnNumber(overdueCount.count ?? 0)}</b>
        </Link>
        <Link href={listHref(p, { money: p.money === "due" ? "" : "due" })} className={chip(p.money === "due")}>
          {say("With dues", "বাকি আছে")}
        </Link>
        <Link href={listHref(p, { noPhoto: !p.noPhoto })} className={chip(p.noPhoto)}>
          {say("No photo ", "ছবি নেই ")}<b>{bnNumber(noPhotoCount.count ?? 0)}</b>
        </Link>
        <Link href={listHref(p, { noPlan: !p.noPlan })} className={chip(p.noPlan)}>
          {say("No plan ", "প্ল্যান নেই ")}<b>{bnNumber(noPlanCount.count ?? 0)}</b>
        </Link>
        {hasFilters(p) ? (
          <Link href={listHref({ ...p, q: "", course: "", batch: "", money: "", noPhoto: false, noPlan: false, blood: "" }, { page: 1 })} className="px-2 text-[13px] text-accent hover:underline">
            {say("Clear filters", "ফিল্টার মুছুন")}
          </Link>
        ) : null}
        <span className="ml-auto flex overflow-hidden rounded-[10px] border border-field text-[13px]">
          <Link href={listHref(p, { view: "table" })} aria-current={p.view === "table" ? "true" : undefined} className={`px-3 py-1.5 ${p.view === "table" ? "bg-accent-soft font-semibold text-accent" : "bg-card"}`}>
            {say("☰ List", "☰ তালিকা")}
          </Link>
          <Link href={listHref(p, { view: "cards" })} aria-current={p.view === "cards" ? "true" : undefined} className={`px-3 py-1.5 ${p.view === "cards" ? "bg-accent-soft font-semibold text-accent" : "bg-card"}`}>
            {say("▦ Cards", "▦ কার্ড")}
          </Link>
        </span>
      </div>

      <div className={`grid items-start gap-4 ${p.peek ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
        <div className="min-w-0">
          {students.length === 0 ? (
            hasFilters(p) ? (
              <EmptyState
                art="search"
                title={say("Nobody fits this filter", "এই ফিল্টারে কাউকে পাওয়া যায়নি")}
                action={
                  <Link href="/students" className={btn.secondary}>
                    {say("Clear all filters", "সব ফিল্টার মুছুন")}
                  </Link>
                }
              >
                {say("Check the spelling or ID again, or search in another tab.", "বানান বা আইডি আরেকবার দেখুন, অথবা অন্য ট্যাবে খুঁজুন।")}
              </EmptyState>
            ) : (
              <EmptyState
                art="people"
                title={say("Nobody is here yet", "এখানে এখনো কেউ নেই")}
                action={
                  can(staff.role, "editStudents") ? (
                    <>
                      <Link href="/students/new" className={btn.primary}>
                        {say("Admit a new student", "নতুন স্টুডেন্ট ভর্তি")}
                      </Link>
                      <Link href="/import" className={btn.secondary}>
                        {say("Bring from Excel", "এক্সেল থেকে আনুন")}
                      </Link>
                    </>
                  ) : null
                }
              />
            )
          ) : p.view === "cards" ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
              {students.map((s) => {
                const url = s.photo_path ? photoOf.get(s.photo_path) : null;
                const peeked = p.peek === s.id;
                return (
                  <li key={s.id}>
                    <Link
                      href={listHref(p, { peek: peeked ? "" : s.id })}
                      scroll={false}
                      className={`block rounded-[18px] border bg-card p-3 text-center transition hover:-translate-y-0.5 hover:shadow-md ${peeked ? "border-accent shadow-[0_0_0_3px_#4f46e522]" : "border-line"}`}
                    >
                      {url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
                        <img src={url} alt="" loading="lazy" className="mx-auto h-30 w-25 rounded-xl object-cover" />
                      ) : (
                        <span className="mx-auto grid h-30 w-25 place-items-center rounded-xl bg-linear-160 from-[#cfe3ec] to-[#9cc3d4] text-3xl font-bold text-white">{[...s.full_name.trim()][0]}</span>
                      )}
                      <span className="mt-2 block truncate font-semibold">{s.full_name}</span>
                      <span className="block font-mono text-[12px] text-muted">{s.student_code}</span>
                      <span className="block truncate text-[12.5px] text-muted">{where(s).filter(Boolean).join(" · ") || "—"}</span>
                      <span className={`mt-1.5 inline-block rounded-full px-2.5 text-[12px] ${s.overdue ? "bg-warn-soft text-warn" : Number(s.balance) > 0 ? "bg-accent-soft text-accent" : "bg-ok-soft text-ok"}`}>
                        {Number(s.balance) > 0 ? say(`Due ${taka(s.balance)}`, `বাকি ${taka(s.balance)}`) : say("Nothing due", "বাকি নেই")}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="relative overflow-x-auto rounded-[18px] border border-line bg-card">
              <table className="w-full text-[14px]">
                <thead className="bg-[#fafcfd] text-left text-[12.5px] text-muted">
                  <tr className="border-b border-line">
                    {canBulk ? (
                      <th scope="col" className="w-10 pl-3.5">
                        <input id="bulk-all" type="checkbox" aria-label={say("Select everyone on this page", "এই পাতার সবাইকে বাছুন")} className="size-4.5 accent-accent" />
                      </th>
                    ) : null}
                    <th scope="col" className="px-3.5 py-2.5 font-normal">
                      {say("Student", "স্টুডেন্ট")}
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-normal">
                      {say("Course · Batch", "কোর্স · ব্যাচ")}
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-normal">
                      {say("Phone", "ফোন")}
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-normal">
                      {say("Due / paid", "বাকি / পরিশোধ")}
                    </th>
                    {p.status === "all" ? (
                      <th scope="col" className="px-3 py-2.5 font-normal">
                        {say("Status", "অবস্থা")}
                      </th>
                    ) : null}
                    <th scope="col">
                      <span className="sr-only">{say("Action", "কাজ")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => {
                    const url = s.photo_path ? photoOf.get(s.photo_path) : null;
                    const fee = Number(s.fee);
                    const share = fee > 0 ? Math.min(100, Math.max(0, (Number(s.paid) / fee) * 100)) : 0;
                    const [cn, bn] = where(s);
                    const peeked = p.peek === s.id;
                    return (
                      <tr key={s.id} className={`border-b border-[#eef2f5] last:border-0 has-checked:bg-[#f1f8fc] ${peeked ? "bg-accent-soft" : "hover:bg-[#fafcfd]"}`}>
                        {canBulk ? (
                          <td className="pl-3.5">
                            <input type="checkbox" data-bulk="" value={s.id} aria-label={say(`Select ${s.full_name}`, `${s.full_name} বাছুন`)} className="size-4.5 accent-accent" />
                          </td>
                        ) : null}
                        <td className="px-3.5 py-2">
                          <Link href={listHref(p, { peek: peeked ? "" : s.id })} scroll={false} className="group flex items-center gap-2.5">
                            {url ? (
                              // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
                              <img src={url} alt="" width={34} height={40} loading="lazy" className="h-10 w-8.5 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <span aria-hidden className="grid h-10 w-8.5 shrink-0 place-items-center rounded-lg bg-linear-160 from-[#cfe3ec] to-[#9cc3d4] font-bold text-white">
                                {[...s.full_name.trim()][0]}
                              </span>
                            )}
                            <span className="min-w-0 leading-tight">
                              <span className="block truncate group-hover:text-accent">{s.full_name}</span>
                              <span className="font-mono text-[12px] text-muted">{s.student_code}</span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-2 leading-tight">
                          {cn ?? "—"}
                          {bn ? <span className="block text-[12.5px] text-muted">{bn}</span> : null}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{s.phone ?? "—"}</td>
                        <td className="min-w-36 px-3 py-2">
                          <span className="flex items-center gap-1.5 whitespace-nowrap">
                            <b className={Number(s.balance) > 0 ? "" : "font-normal text-muted"}>{taka(s.balance)}</b>
                            {s.overdue ? <span className="rounded-full bg-warn-soft px-2 text-[11.5px] text-warn">{say("Overdue", "মেয়াদ পার")}</span> : null}
                          </span>
                          {fee > 0 ? (
                            <span className="mt-1 block h-1.5 overflow-hidden rounded bg-[#edf1f4]" title={say(`Paid ${bnNumber(Math.round(share))}%`, `পরিশোধ ${bnNumber(Math.round(share))}%`)}>
                              <i className={`block h-full rounded ${share >= 100 ? "bg-[#2e8b57]" : "bg-accent"}`} style={{ width: `${share}%` }} />
                            </span>
                          ) : null}
                        </td>
                        {p.status === "all" ? (
                          <td className="px-3 py-2">
                            <span className={`rounded-full px-2.5 py-0.5 text-[12px] ${STATUS_PILL[s.status]}`}>{STUDENT_STATUS_NAMES[s.status]}</span>
                          </td>
                        ) : null}
                        <td className="px-3 py-2">
                          <span className="flex justify-end gap-1">
                            {canTake && s.status !== "archived" && Number(s.balance) > 0 ? (
                              <Link href={`/counter?id=${s.id}`} title={say("Take payment", "টাকা নিন")} aria-label={say(`${s.full_name}: take payment`, `${s.full_name}: টাকা নিন`)} className="grid size-8 place-items-center rounded-lg border border-line text-muted hover:border-accent hover:text-accent">
                                <Icon name="money" className="size-4" />
                              </Link>
                            ) : null}
                            {canEdit ? (
                              <Link href={`/students/${s.id}/edit`} title={say("Edit", "এডিট")} aria-label={say(`${s.full_name}: edit`, `${s.full_name}: এডিট`)} className="grid size-8 place-items-center rounded-lg border border-line text-muted hover:border-accent hover:text-accent">
                                <Icon name="pen" className="size-4" />
                              </Link>
                            ) : null}
                            <Link href={`/students/${s.id}`} title={say("Full page", "পুরো পাতা")} aria-label={say(`${s.full_name}: full page`, `${s.full_name}: পুরো পাতা`)} className="grid size-8 place-items-center rounded-lg border border-line text-muted hover:border-accent hover:text-accent">
                              <Icon name="expand" className="size-4" />
                            </Link>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {pages > 1 ? (
            <nav aria-label={say("Page", "পাতা")} className="mt-3 flex items-center gap-3 text-sm">
              {p.page > 1 ? (
                <Link href={listHref(p, { page: p.page - 1, peek: "" })} className={`${btn.secondary} h-10 rounded-xl`}>
                  {say("Previous page", "আগের পাতা")}
                </Link>
              ) : null}
              <span className="text-muted">
                {say(`Page ${bnNumber(p.page)} / ${bnNumber(pages)} · ${bnNumber((p.page - 1) * PAGE_SIZE + 1)}–${bnNumber(Math.min(p.page * PAGE_SIZE, total))}`, `পাতা ${bnNumber(p.page)} / ${bnNumber(pages)} · ${bnNumber((p.page - 1) * PAGE_SIZE + 1)}–${bnNumber(Math.min(p.page * PAGE_SIZE, total))}`)}
              </span>
              {p.page < pages ? (
                <Link href={listHref(p, { page: p.page + 1, peek: "" })} className={`${btn.secondary} h-10 rounded-xl`}>
                  {say("Next page", "পরের পাতা")}
                </Link>
              ) : null}
            </nav>
          ) : null}
          {canBulk && p.view === "table" ? <BulkBar key={listHref(p, { peek: "" })} options={bulkOptions} rights={rights} /> : null}
        </div>

        {p.peek ? <StudentPeek id={p.peek} closeHref={listHref(p, { peek: "" })} canTake={canTake} /> : null}
      </div>
    </>
  );
}
