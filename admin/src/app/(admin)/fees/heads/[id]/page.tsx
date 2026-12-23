import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { saveHead } from "../../actions";
import { HeadForm } from "../head-form";

export function generateMetadata(): Metadata {
  return { title: say("Edit fee head", "ফি হেড এডিট") };
}

export default async function EditHeadPage({ params }: PageProps<"/fees/heads/[id]">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: h, error } = await supabase
    .from("fee_heads")
    .select("id, code, name_bn, name_en, sort_order, default_amount")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!h) notFound();
  if (h.code === "OPENING") redirect("/fees?tab=heads");
  return (
    <>
      <PageHeader title={say(`Fee head: ${h.name_en}`, `ফি হেড: ${h.name_bn}`)} subtitle={say("The code does not change; the name and order can.", "কোড বদলায় না; নাম আর ক্রম বদলানো যায়।")} />
      <Card className="p-5">
        <HeadForm
          action={saveHead.bind(null, h.id)}
          initial={{
            name_bn: h.name_bn,
            name_en: h.name_en,
            code: h.code,
            sort_order: String(h.sort_order),
            default_amount: h.default_amount ? String(h.default_amount) : "",
          }}
          isNew={false}
        />
      </Card>
    </>
  );
}
