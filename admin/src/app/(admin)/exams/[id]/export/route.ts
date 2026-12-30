import type { NextRequest } from "next/server";
import { requireStaff } from "@/lib/auth";
import { examCsv } from "@/lib/exams";
import { loadExam } from "../../load";

// The exam's list as CSV (Excel keeps the Bangla through the byte-order mark).
export async function GET(_request: NextRequest, ctx: RouteContext<"/exams/[id]/export">) {
  await requireStaff();
  const { id } = await ctx.params;
  const sheet = await loadExam(id);
  return new Response(examCsv(sheet), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="exam-${sheet.exam.starts_on}.csv"`, "cache-control": "no-store" },
  });
}
