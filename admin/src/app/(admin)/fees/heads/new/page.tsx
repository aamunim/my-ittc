import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { saveHead } from "../../actions";
import { HeadForm } from "../head-form";

export function generateMetadata(): Metadata {
  return { title: say("New fee head", "নতুন ফি হেড") };
}

export default async function NewHeadPage() {
  await requireRole(CAN.editFees);
  return (
    <>
      <PageHeader title={say("New fee head", "নতুন ফি হেড")} subtitle={say("You can choose this head in plans and in separate charges.", "প্ল্যান আর আলাদা চার্জে এই হেড বাছা যাবে।")} />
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
