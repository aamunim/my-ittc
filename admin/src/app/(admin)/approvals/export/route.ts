import type { NextRequest } from "next/server";
import { HISTORY_STATUSES, readHistoryParams } from "@/lib/approval-history";
import { KIND_FILTERS, kindFilter } from "@/lib/approval-inbox";
import { requireRole } from "@/lib/auth";
import { todayDhaka } from "@/lib/format";
import { APPROVAL_KIND_NAMES } from "@/lib/labels";
import { CAN } from "@/lib/roles";
import { csvField } from "@/lib/student-list";
import { loadApprovals } from "../load";

// The approvals history as filtered on the page, as CSV (Excel keeps the Bangla through the
// byte-order mark). Only those who decide, like the report beside it.
export async function GET(request: NextRequest) {
  await requireRole(CAN.approve);
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const h = readHistoryParams(sp, todayDhaka());
  const k = kindFilter(sp.kind);
  const kind = k && (KIND_FILTERS as readonly string[]).includes(k) ? (k as (typeof KIND_FILTERS)[number]) : null;
  const items = await loadApprovals({ tab: "done", history: h, kind }, 5000);

  const dhaka = (at: string | null) =>
    at
      ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", dateStyle: "short", timeStyle: "short", hour12: false }).format(
          new Date(at),
        )
      : "";
  const lines = [
    [
      "সিদ্ধান্তের সময়",
      "ধরন",
      "ফলাফল",
      "Student ID",
      "নাম",
      "চাওয়া অঙ্ক",
      "অনুমোদিত অঙ্ক",
      "রসিদ",
      "কোথায়",
      "কারণ",
      "চেয়েছেন",
      "চাওয়ার সময়",
      "সিদ্ধান্ত দিয়েছেন",
      "নোট",
    ]
      .map(csvField)
      .join(","),
  ];
  for (const i of items) {
    const given = i.status === "approved" ? (i.approvedAmount ?? i.value) : null;
    lines.push(
      [
        dhaka(i.decidedAt),
        APPROVAL_KIND_NAMES[i.kind],
        HISTORY_STATUSES[i.status as keyof typeof HISTORY_STATUSES] ?? i.status,
        i.student.code,
        i.student.name,
        i.value,
        given,
        i.receipt?.no ?? "",
        i.detail ?? "",
        i.reason,
        i.requesterName,
        dhaka(i.requestedAt),
        i.deciderName ?? "",
        i.decisionNote ?? "",
      ]
        .map(csvField)
        .join(","),
    );
  }
  return new Response(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="approvals-${h.from}-${h.to}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
