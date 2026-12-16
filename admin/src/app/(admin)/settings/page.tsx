import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getInstitution } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import { type GatewayStatus, GatewayForm } from "./gateway-form";
import { InstitutionForm } from "./institution-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "সেটিং" };

export default async function SettingsPage() {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const [institution, gateway] = await Promise.all([getInstitution(), supabase.rpc("gateway_settings_status")]);
  if (gateway.error) throw new Error(gateway.error.message);
  const status = gateway.data as GatewayStatus;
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
      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">অনলাইন পেমেন্ট (SSLCommerz)</h2>
        <p className="text-sm text-muted">
          SSLCommerz থেকে পাওয়া store ID আর password এখানে দিন। পরীক্ষার জন্য developer.sslcommerz.com-এ sandbox store খুলুন।
        </p>
        <Card className="p-5">
          <GatewayForm status={status} />
        </Card>
      </section>
    </>
  );
}
