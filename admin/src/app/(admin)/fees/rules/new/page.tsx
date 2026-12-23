import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";
import { saveRule } from "../../actions";
import { RuleForm } from "../rule-form";

export function generateMetadata(): Metadata {
  return { title: say("New discount rule", "নতুন ছাড়ের নিয়ম") };
}

export default async function NewRulePage() {
  await requireRole(CAN.editFees);
  const supabase = await createClient();
  const { data: heads, error } = await supabase
    .from("fee_heads")
    .select("id, name_bn, name_en")
    .eq("active", true)
    .neq("code", "OPENING")
    .order("sort_order");
  if (error) throw new Error(error.message);
  return (
    <>
      <PageHeader title={say("New discount rule", "নতুন ছাড়ের নিয়ম")} subtitle={say("You can choose this rule on a student's discount page.", "স্টুডেন্টের ডিসকাউন্ট পাতায় এই নিয়ম বাছা যাবে।")} />
      <Card className="p-5">
        <RuleForm
          action={saveRule.bind(null, null)}
          heads={(heads ?? []).map((h) => ({ id: h.id, name: headLabel(h) }))}
          initial={{ name: "", note: "", kind: "percent", value: "", fee_head_id: "", always_approve: "", sort_order: "100" }}
        />
      </Card>
    </>
  );
}
