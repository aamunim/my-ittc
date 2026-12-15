import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getInstitution } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import { InstitutionForm } from "./institution-form";

export const metadata: Metadata = { title: "সেটিং" };

export default async function SettingsPage() {
  await requireRole(CAN.manageSettings);
  const institution = await getInstitution();
  return (
    <>
      <PageHeader title="সেটিং" subtitle="শুধু সুপার অ্যাডমিন এই পাতা দেখেন।" />
      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">প্রতিষ্ঠান</h2>
        <p className="text-sm text-muted">এই নাম, ঠিকানা আর লোগো প্রতিটি রসিদের মাথায় আর রসিদ যাচাইয়ের পাতায় দেখাবে, পুরোনো রসিদেও।</p>
        <Card className="p-5">
          <InstitutionForm initial={institution} />
        </Card>
      </section>
    </>
  );
}
