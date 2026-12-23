import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

// What report_insights() returns. Amounts come as numbers or numeric text; read them with Number().
export type Insights = {
  from: string;
  to: string;
  today: string;
  prev: {
    from: string;
    to: string;
    paid: number;
    paid_count: number;
    refunded: number;
    by_day: { day: string; paid: number; refunded: number }[];
  };
  by_course: {
    course_id: string | null;
    name: string | null;
    students: number;
    fee: number;
    paid: number;
    due: number;
    overdue: number;
    collected: number;
  }[];
  aging: { bucket: "d30" | "d60" | "older"; amount: number; students: number }[];
  discounts: {
    given: number;
    given_count: number;
    reversed: number;
    by_rule: { rule_id: string; name: string; uses: number; amount: number }[];
  };
  money_back: { refunded: number; refund_count: number; cancelled: number; cancelled_count: number };
  staff: {
    user_id: string;
    name: string | null; // null: the staff account is gone
    role: string | null;
    receipts: number;
    paid: number;
    refunded: number;
    cancelled_count: number;
    cancelled_amount: number;
    papers_total: number;
    papers_checked: number;
    cash_days: number;
    unclosed_days: number; // cash days with no cash closing
    closed_days: number;
    closing_difference: number;
  }[];
};

export async function loadInsights(from: string, to: string): Promise<Insights> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_insights", { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return data as unknown as Insights;
}

export const AGING_LABEL = { get d30() {
    return say("1–30 days late", "১–৩০ দিন পেরিয়েছে");
  }, get d60() {
    return say("31–60 days", "৩১–৬০ দিন");
  }, get older() {
    return say("More than 60 days", "৬০ দিনের বেশি");
  } } as const;
