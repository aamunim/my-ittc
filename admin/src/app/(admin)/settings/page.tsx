import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getInstitution } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import { todayDhaka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { type GatewayStatus, GatewayForm } from "./gateway-form";
import { GeneralForm } from "./general-form";
import { InstitutionForm } from "./institution-form";

export const metadata: Metadata = { title: "সেটিং" };

export default async function SettingsPage() {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const [institution, gateway, general] = await Promise.all([
    getInstitution(),
    supabase.rpc("gateway_settings_status"),
    supabase
      .from("app_settings")
      .select("discount_approval_threshold, partial_payment_enabled, receipt_prefix, late_fee_enabled, late_fee_amount, late_fee_grace_days, late_fee_since, gateway_charge_payer, gateway_charge_percent")
      .single(),
  ]);
  if (gateway.error) throw new Error(gateway.error.message);
  if (general.error) throw new Error(general.error.message);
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
        <h2 className="text-lg font-semibold">সাধারণ</h2>
        <Card className="p-5">
          <GeneralForm
            initial={{
              discount_approval_threshold: Number(general.data.discount_approval_threshold),
              partial_payment_enabled: general.data.partial_payment_enabled,
              receipt_prefix: general.data.receipt_prefix,
              late_fee_enabled: general.data.late_fee_enabled,
              late_fee_amount: Number(general.data.late_fee_amount),
              late_fee_grace_days: general.data.late_fee_grace_days,
            }}
            year={Number(todayDhaka().slice(0, 4))}
            today={todayDhaka()}
            lateSince={general.data.late_fee_since}
          />
        </Card>
      </section>
      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">অনলাইন পেমেন্ট (SSLCommerz)</h2>
        <p className="text-sm text-muted">
          SSLCommerz থেকে পাওয়া store ID আর password এখানে দিন। পরীক্ষার জন্য developer.sslcommerz.com-এ sandbox store খুলুন।
        </p>
        <Card className="p-5">
          <GatewayForm status={status} charge={{ payer: general.data.gateway_charge_payer, percent: Number(general.data.gateway_charge_percent) }} />
        </Card>
      </section>
    </>
  );
}
