import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnNumber, taka } from "@/lib/format";
import { can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { setHeadActive, setPlanActive } from "./actions";

export const metadata: Metadata = { title: "ফি সেটআপ" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Heads the system uses by code: they are never switched off from here.
const SYSTEM_HEADS = new Set(["OPENING"]);

const DONE: Record<string, string> = {
  head: "ফি হেড সেভ হয়েছে।",
  plan: "প্ল্যান সেভ হয়েছে।",
};

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function FeesPage({ searchParams }: PageProps<"/fees">) {
  const staff = await requireStaff();
  const editable = can(staff.role, "editFees");
  const params = await searchParams;
  const course = UUID.test(one(params.course)) ? one(params.course) : "";
  const showAll = one(params.all) === "1";
  const done = Object.hasOwn(DONE, one(params.done)) ? DONE[one(params.done)] : null;

  const supabase = await createClient();
  let plansQuery = supabase
    .from("fee_plans")
    .select("id, name, active, course_id, courses(name)")
    .order("active", { ascending: false })
    .order("name");
  if (course) plansQuery = plansQuery.eq("course_id", course);
  if (!showAll) plansQuery = plansQuery.eq("active", true);
  const [heads, plans, summary, courses] = await Promise.all([
    supabase.from("fee_heads").select("id, code, name_bn, name_en, sort_order, active").order("sort_order").order("name_bn"),
    plansQuery,
    supabase.from("fee_plan_summary").select("fee_plan_id, installments, total, students, fixed_dates"),
    supabase.from("courses").select("id, name").order("name"),
  ]);
  for (const r of [heads, plans, summary, courses]) if (r.error) throw new Error(r.error.message);
  const sum = new Map((summary.data ?? []).map((x) => [x.fee_plan_id, x]));

  return (
    <>
      <PageHeader
        title="ফি সেটআপ"
        subtitle="ফি-এর ধরন আর কোর্স অনুযায়ী কিস্তির ছক। শুধু সুপার অ্যাডমিন ও হিসাব বদলাতে পারেন।"
      />
      {done ? <Notice tone="ok">{done}</Notice> : null}

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">ফি হেড</h2>
            <p className="text-sm text-muted">রসিদে টাকা এই ভাগে ভাগ হয়ে দেখায়। কোড একবার দিলে আর বদলায় না।</p>
          </div>
          {editable ? (
            <Link href="/fees/heads/new" className={btn.primary}>
              + নতুন ফি হেড
            </Link>
          ) : null}
        </div>
        <Table>
          <thead>
            <tr>
              <th>ক্রম</th>
              <th>নাম (বাংলা)</th>
              <th>নাম (ইংরেজি)</th>
              <th>কোড</th>
              <th>অবস্থা</th>
              {editable ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {(heads.data ?? []).map((h) => {
              const system = SYSTEM_HEADS.has(h.code);
              return (
                <tr key={h.id}>
                  <td className="text-muted">{bnNumber(h.sort_order)}</td>
                  <td>{h.name_bn}</td>
                  <td>{h.name_en}</td>
                  <td className="font-mono text-[13px]">{h.code}</td>
                  <td>
                    {system ? (
                      <Badge>সিস্টেম · ইমপোর্টে</Badge>
                    ) : h.active ? (
                      <Badge tone="ok">চালু</Badge>
                    ) : (
                      <Badge>বন্ধ</Badge>
                    )}
                  </td>
                  {editable ? (
                    <td className="text-right whitespace-nowrap">
                      {system ? null : (
                        <span className="inline-flex items-center gap-3">
                          <Link href={`/fees/heads/${h.id}`} className={`${btn.link} text-sm`}>
                            এডিট
                          </Link>
                          <form action={setHeadActive}>
                            <input type="hidden" name="id" value={h.id} />
                            <input type="hidden" name="active" value={String(!h.active)} />
                            <button type="submit" className={`${btn.link} text-sm`}>
                              {h.active ? "বন্ধ করুন" : "চালু করুন"}
                            </button>
                          </form>
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">ফি প্ল্যান</h2>
            <p className="max-w-2xl text-sm text-muted">
              প্ল্যান দিলে কিস্তিগুলো স্টুডেন্টের কাছে কপি হয়। পরে প্ল্যান বদলালে আগে যাদের দেওয়া হয়েছে তাদের বাকি বদলায় না।
            </p>
          </div>
          {editable ? (
            <Link href="/fees/plans/new" className={btn.primary}>
              + নতুন প্ল্যান
            </Link>
          ) : null}
        </div>
        <form className="flex flex-wrap items-center gap-3" action="/fees">
          <label className="flex items-center gap-2 text-sm text-muted">
            কোর্স
            <select name="course" defaultValue={course} className={`${inputClass} h-10 w-auto`}>
              <option value="">সব কোর্স</option>
              {(courses.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" name="all" value="1" defaultChecked={showAll} className="size-4" /> বন্ধ প্ল্যানও দেখান
          </label>
          <button type="submit" className={`${btn.secondary} h-10`}>
            দেখান
          </button>
        </form>
        {(plans.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">কোনো প্ল্যান নেই।</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>প্ল্যান</th>
                <th>কোর্স</th>
                <th>কিস্তি</th>
                <th className="text-right">মোট</th>
                <th className="text-right">স্টুডেন্ট</th>
                <th>অবস্থা</th>
                {editable ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {(plans.data ?? []).map((p) => {
                const x = sum.get(p.id);
                return (
                  <tr key={p.id}>
                    <td className="font-semibold">
                      <Link href={`/fees/plans/${p.id}`} className={btn.link}>
                        {p.name}
                      </Link>
                    </td>
                    <td>{p.courses?.name ?? "—"}</td>
                    <td className="text-muted">
                      {bnNumber(x?.installments ?? 0)}টি · {x?.fixed_dates ? "নির্দিষ্ট তারিখে" : "ভর্তির দিন থেকে"}
                    </td>
                    <td className="text-right">{taka(x?.total ?? 0)}</td>
                    <td className="text-right">{bnNumber(x?.students ?? 0)} জন</td>
                    <td>{p.active ? <Badge tone="ok">চালু</Badge> : <Badge>বন্ধ</Badge>}</td>
                    {editable ? (
                      <td className="text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-3">
                          <Link href={`/fees/plans/new?from=${p.id}`} className={`${btn.link} text-sm`}>
                            কপি
                          </Link>
                          <form action={setPlanActive}>
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="active" value={String(!p.active)} />
                            <button type="submit" className={`${btn.link} text-sm`}>
                              {p.active ? "বন্ধ করুন" : "চালু করুন"}
                            </button>
                          </form>
                        </span>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
