import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";
import { saveRule } from "../../actions";
import { RuleForm } from "../rule-form";

export function generateMetadata(): Metadata {
  return { title: say("Edit discount rule", "ছাড়ের নিয়ম এডিট") };
}

export default async function EditRulePage({ params }: PageProps<"/fees/rules/[id]">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [rule, heads] = await Promise.all([
    supabase
      .from("discount_rules")
      .select("id, name, note, kind, value, fee_head_id, always_approve, sort_order")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("fee_heads").select("id, name_bn, name_en, active, code").order("sort_order"),
  ]);
  for (const r of [rule, heads]) if (r.error) throw new Error(r.error.message);
  const r = rule.data;
  if (!r) notFound();
  return (
    <>
      <PageHeader title={say(`Discount rule: ${r.name}`, `ছাড়ের নিয়ম: ${r.name}`)} subtitle={say("Discounts already given stay as they were; the next ones follow the new rule.", "বদলালে আগে দেওয়া ছাড় যেমন ছিল তেমনই থাকে; পরের ছাড় নতুন হিসাবে হবে।")} />
      <Card className="p-5">
        <RuleForm
          action={saveRule.bind(null, r.id)}
          heads={(heads.data ?? [])
            .filter((h) => (h.active && h.code !== "OPENING") || h.id === r.fee_head_id)
            .map((h) => ({ id: h.id, name: headLabel(h) }))}
          initial={{
            name: r.name,
            note: r.note ?? "",
            kind: r.kind,
            value: String(r.value),
            fee_head_id: r.fee_head_id ?? "",
            always_approve: r.always_approve ? "on" : "",
            sort_order: String(r.sort_order),
          }}
        />
      </Card>
    </>
  );
}
