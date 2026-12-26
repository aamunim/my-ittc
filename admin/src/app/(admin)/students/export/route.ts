import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { todayDhaka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { CAN } from "@/lib/roles";
import { csvField, csvPhone, readListParams } from "@/lib/student-list";
import { SORT_ORDER, applyListFilters } from "@/lib/student-list-query";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

// The students page's list as it is filtered and sorted, as CSV (opens in Excel; Bangla kept
// by the byte-order mark). Phone numbers are in it, so only those who manage students.
const CHUNK = 1000;
const MAX = 20000;

export async function GET(request: NextRequest) {
  await requireRole(CAN.editStudents);
  const p = readListParams(Object.fromEntries(request.nextUrl.searchParams));
  const supabase = await createClient();
  const { allCourses, allBatches } = await loadCourseOptions();
  const courseName = new Map(allCourses.map((c) => [c.id, c.name]));
  const batchName = new Map(allBatches.map((b) => [b.id, b.name]));
  const order = SORT_ORDER[p.sort];
  // Students ticked on the page (the bulk bar): just those, whatever the filters.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ids = (request.nextUrl.searchParams.get("ids") ?? "").split(",").filter((x) => UUID.test(x)).slice(0, 500);

  const lines = [
    ["Student ID", say("Name", "নাম"), say("Phone", "ফোন"), say("Course", "কোর্স"), say("Batch", "ব্যাচ"), say("Status", "অবস্থা"), say("Blood group", "রক্তের গ্রুপ"), say("Admission date", "ভর্তির তারিখ"), say("Total fee", "মোট ফি"), say("Paid", "জমা"), say("Due", "বাকি"), say("Overdue", "মেয়াদ পার")].map(csvField).join(","),
  ];
  for (let from = 0; from < MAX; from += CHUNK) {
    const base = supabase.from("student_list").select("student_code, full_name, phone, course_id, batch_id, status, blood_group, admitted_on, fee, paid, balance, overdue");
    const { data, error } = await (ids.length ? base.in("id", ids) : applyListFilters(base, p))
      .order(order.column as "student_code", { ascending: order.ascending, nullsFirst: false })
      .order("student_code")
      .range(from, from + CHUNK - 1);
    if (error) return new Response(say("The export did not work.", "এক্সপোর্ট করা যায়নি।"), { status: 500 });
    for (const s of data ?? []) {
      lines.push(
        [
          s.student_code,
          s.full_name,
          csvPhone(s.phone),
          s.course_id ? courseName.get(s.course_id) : "",
          s.batch_id ? batchName.get(s.batch_id) : "",
          STUDENT_STATUS_NAMES[s.status],
          s.blood_group,
          s.admitted_on,
          s.fee,
          s.paid,
          s.balance,
          s.overdue ? say("Yes", "হ্যাঁ") : "",
        ]
          .map(csvField)
          .join(","),
      );
    }
    if ((data ?? []).length < CHUNK) break;
  }

  return new Response(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="students-${todayDhaka()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
