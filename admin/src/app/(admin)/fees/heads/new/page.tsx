import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { saveHead } from "../../actions";
import { HeadForm } from "../head-form";

export const metadata: Metadata = { title: "নতুন ফি হেড" };

export default async function NewHeadPage() {
  await requireRole(CAN.editFees);
  return (
    <>
      <PageHeader title="নতুন ফি হেড" subtitle="প্ল্যান আর আলাদা চার্জে এই হেড বাছা যাবে।" />
      <Card className="p-5">
        <HeadForm
          action={saveHead.bind(null, null)}
          initial={{ name_bn: "", name_en: "", code: "", sort_order: "100", default_amount: "" }}
          isNew
        />
      </Card>
    </>
  );
}
