"use server";

import { headers } from "next/headers";
import { requireRole } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type PayLinkState = { link?: string; message?: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The student's pay link; renew makes a new one and the old stops working.
export async function getPayLink(studentId: string, renew: boolean): Promise<PayLinkState> {
  await requireRole(CAN.takePayment);
  if (!UUID.test(studentId)) return { message: say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_pay_link", { p_student_id: studentId, p_renew: renew });
  if (error || !data) {
    return { message: error?.message === "student_archived" ? say("Archived students do not get a link.", "আর্কাইভ করা স্টুডেন্টের লিংক হয় না।") : say("The link could not be made. Please try again.", "লিংক তৈরি করা যায়নি। আবার চেষ্টা করুন।") };
  }
  const h = await headers();
  return { link: `${publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"))}/pay/${data}` };
}
