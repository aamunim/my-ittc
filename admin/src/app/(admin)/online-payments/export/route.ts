import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth";
import { bnDateTime, todayDhaka } from "@/lib/format";
import { applyOnlineFilters, gatewayName, readOnlineParams, standing } from "@/lib/online-payments";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { csvField } from "@/lib/student-list";
import { createClient } from "@/lib/supabase/server";
import { ONLINE_SELECT, onlineSearch } from "../load";

// The online payments page's list as it is filtered, as CSV (opens in Excel; Bangla kept by the
// byte-order mark): to check against the gateway's own report.
const CHUNK = 1000;
const MAX = 20000;

export async function GET(request: NextRequest) {
  await requireRole(CAN.approve);
  const p = readOnlineParams(Object.fromEntries(request.nextUrl.searchParams));
  const supabase = await createClient();
  const search = await onlineSearch(supabase, p);
  const lines = [
    [say("Time", "সময়"), say("Student ID", "স্টুডেন্ট ID"), say("Name", "নাম"), say("Amount", "টাকা"), say("Gateway charge", "গেটওয়ে চার্জ"), say("Status", "অবস্থা"), say("Gateway", "গেটওয়ে"), say("Our ID", "আমাদের ID"), say("Gateway ID", "গেটওয়ের ID"), say("Bank ID", "ব্যাংকের ID"), say("Paid by", "যেভাবে"), say("Receipt no.", "রসিদ নং"), say("Amount that came in", "যত এসেছে"), say("What was done", "কী করা হয়েছে")]
      .map(csvField)
      .join(","),
  ];
  for (let from = 0; from < MAX && search !== "none"; from += CHUNK) {
    const { data, error } = await applyOnlineFilters(supabase.from("online_payments").select(ONLINE_SELECT), p, search)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + CHUNK - 1);
    if (error) return new Response(say("The export did not work.", "এক্সপোর্ট করা যায়নি।"), { status: 500 });
    for (const o of data ?? []) {
      lines.push(
        [
          bnDateTime(o.created_at),
          o.students?.student_code,
          o.students?.full_name,
          o.amount,
          o.charge,
          standing(o).label,
          gatewayName(o.gateway),
          o.tran_id,
          o.val_id ?? o.gateway_txn_id ?? o.mismatch_ref,
          o.bank_tran_id,
          o.card_type,
          o.receipts?.receipt_no,
          o.mismatch_at ? `${o.mismatch_amount ?? ""} ${o.mismatch_currency ?? ""}`.trim() : "",
          o.resolved_note,
        ]
          .map(csvField)
          .join(","),
      );
    }
    if ((data ?? []).length < CHUNK) break;
  }
  return new Response(`\ufeff${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="online-payments-${todayDhaka()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
