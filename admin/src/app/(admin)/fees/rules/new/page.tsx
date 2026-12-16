import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { saveRule } from "../../actions";
import { RuleForm } from "../rule-form";

export const metadata: Metadata = { title: "নতুন ছাড়ের নিয়ম" };

export default async function NewRulePage() {
  await requireRole(CAN.editFees);
  const supabase = await createClient();
  const { data: heads, error } = await supabase
    .from("fee_heads")
    .select("id, name_bn")
    .eq("active", true)
    .neq("code", "OPENING")
    .order("sort_order");
  if (error) throw new Error(error.message);
  return (
    <>
      <PageHeader title="নতুন ছাড়ের নিয়ম" subtitle="স্টুডেন্টের ডিসকাউন্ট পাতায় এই নিয়ম বাছা যাবে।" />
      <Card className="p-5">
        <RuleForm
          action={saveRule.bind(null, null)}
          heads={(heads ?? []).map((h) => ({ id: h.id, name: h.name_bn }))}
          initial={{ name: "", note: "", kind: "percent", value: "", fee_head_id: "", always_approve: "", sort_order: "100" }}
        />
      </Card>
    </>
  );
}
