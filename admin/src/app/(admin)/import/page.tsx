import type { Metadata } from "next";
import { EmptyState, PageHeader, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime, bnNumber, taka } from "@/lib/format";
import type { BatchRef, CourseRef, ExistingStudent, PlanRef } from "@/lib/import";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { ImportWizard } from "./import-wizard";

export function generateMetadata(): Metadata {
  return { title: say("Import students", "ছাত্র ইমপোর্ট") };
}

const PAGE = 1000; // PostgREST returns at most this many rows per request

// Every row of a query, a page at a time.
async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export default async function ImportPage() {
  await requireRole(CAN.importStudents);
  const supabase = await createClient();

  const { data: opening, error: headError } = await supabase.from("fee_heads").select("id").eq("code", "OPENING").maybeSingle();
  if (headError) throw new Error(headError.message);

  const [courses, batches, plans, students, openingRows, paidRows, history] = await Promise.all([
    supabase.from("courses").select("id, name, code").order("name"),
    supabase.from("batches").select("id, name, course_id").order("name"),
    supabase.from("fee_plans").select("id, name, course_id, fee_plan_installments(fee_plan_items(amount))").eq("active", true).is("student_id", null).order("name"),
    all((from, to) =>
      supabase
        .from("students")
        .select("id, student_code, full_name, phone, guardian_name, guardian_phone, course_id, batch_id, admitted_on, blood_group")
        .order("id")
        .range(from, to),
    ),
    opening
      ? all((from, to) => supabase.from("ledger_entries").select("student_id").eq("fee_head_id", opening.id).order("id").range(from, to))
      : Promise.resolve([] as { student_id: string }[]),
    all((from, to) => supabase.from("receipts").select("student_id").eq("kind", "payment").eq("purpose", "fee").is("cancelled_at", null).order("id").range(from, to)),
    supabase.from("import_batches").select("id, file_name, counts, created_at, created_by").order("created_at", { ascending: false }).limit(20),
  ]);
  for (const r of [courses, batches, plans, history]) if (r.error) throw new Error(r.error.message);

  const withOpening = new Set(openingRows.map((r) => r.student_id));
  const withPaid = new Set(paidRows.map((r) => r.student_id));
  const existing: Record<string, ExistingStudent> = {};
  for (const s of students) {
    existing[s.student_code.toUpperCase()] = {
      id: s.id,
      full_name: s.full_name,
      phone: s.phone,
      guardian_name: s.guardian_name,
      guardian_phone: s.guardian_phone,
      course_id: s.course_id,
      batch_id: s.batch_id,
      admitted_on: s.admitted_on,
      hasOpening: withOpening.has(s.id),
      blood_group: s.blood_group,
      hasPaid: withPaid.has(s.id),
    };
  }
  const people = [...new Set((history.data ?? []).map((h) => h.created_by).filter((x): x is string => !!x))];
  const staff = people.length ? await supabase.from("staff").select("user_id, full_name").in("user_id", people) : { data: [] };
  const who = new Map((staff.data ?? []).map((s) => [s.user_id, s.full_name]));

  return (
    <>
      <PageHeader
        title={say("Import students", "ছাত্র ইমপোর্ট")}
        subtitle={say("Bring students and their present dues from the Tracker's Excel file. Check first, then everything at once.", "Tracker-এর Excel থেকে একবারে ছাত্র আর তাদের বর্তমান বাকি আনুন। আগে যাচাই, তারপর একবারে সব।")}
      />
      <ImportWizard
        courses={(courses.data ?? []) as CourseRef[]}
        batches={(batches.data ?? []) as BatchRef[]}
        plans={(plans.data ?? []).map((p): PlanRef => ({
          id: p.id,
          name: p.name,
          course_id: p.course_id,
          total: p.fee_plan_installments.flatMap((i) => i.fee_plan_items).reduce((t, x) => t + Number(x.amount), 0),
        }))}
        existing={existing}
        requestId={crypto.randomUUID()}
      />

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">{say("Earlier imports", "আগের ইমপোর্ট")}</h2>
        {history.data && history.data.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <th scope="col">{say("When", "কখন")}</th>
                <th scope="col">{say("File", "ফাইল")}</th>
                <th scope="col">{say("Who", "কে")}</th>
                <th scope="col">{say("Result", "ফল")}</th>
              </tr>
            </thead>
            <tbody>
              {history.data.map((h) => {
                const c = (h.counts ?? {}) as Record<string, number>;
                return (
                  <tr key={h.id}>
                    <td className="whitespace-nowrap">{bnDateTime(h.created_at)}</td>
                    <td>{h.file_name}</td>
                    <td>{(h.created_by && who.get(h.created_by)) ?? "—"}</td>
                    <td className="text-[13px]">
                      {say(`New ${bnNumber(c.created ?? 0)} · changed ${bnNumber(c.updated ?? 0)} · same ${bnNumber(c.unchanged ?? 0)} · left out ${bnNumber(c.skipped ?? 0)}${c.opening_count ? ` · dues of ${bnNumber(c.opening_count)}: ${taka(c.opening_total ?? 0)}` : ""}${c.plans_given ? ` · plan for ${bnNumber(c.plans_given)}` : ""}`, `নতুন ${bnNumber(c.created ?? 0)} · বদল ${bnNumber(c.updated ?? 0)} · একই ${bnNumber(c.unchanged ?? 0)} · বাদ ${bnNumber(c.skipped ?? 0)}${c.opening_count ? ` · ${bnNumber(c.opening_count)} জনের বাকি ${taka(c.opening_total ?? 0)}` : ""}${c.plans_given ? ` · ${bnNumber(c.plans_given)} জনকে প্ল্যান` : ""}`)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyState title={say("No imports yet", "এখনো কোনো ইমপোর্ট হয়নি")}>{say("Give a file above; the record of each import will be kept here.", "ওপরে ফাইল দিলে প্রতিটা ইমপোর্টের হিসাব এখানে থাকবে।")}</EmptyState>
        )}
      </section>
    </>
  );
}
