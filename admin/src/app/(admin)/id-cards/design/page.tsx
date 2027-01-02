import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import Link from "next/link";
import { PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { qrShape } from "@/lib/card-scene";
import { loadCourseOptions } from "@/lib/courses";
import { publicSiteUrl } from "@/lib/env";
import { toDesign } from "@/lib/id-card";
import { getInstitution } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import { cardPath } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";
import { DesignEditor } from "./design-editor";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("ID card design", "আইডি কার্ডের নকশা") };
}

export default async function IdCardDesignPage({ searchParams }: PageProps<"/id-cards/design">) {
  await requireRole(CAN.idCards);
  const saved = (await searchParams).saved === "1";
  const supabase = await createClient();
  const [{ data, error }, institution, { courses }] = await Promise.all([
    supabase.from("id_card_design").select("config, signature").maybeSingle(),
    getInstitution(),
    loadCourseOptions(),
  ]);
  if (error) throw new Error(error.message);
  // A QR of the right size for the preview; it opens no real card.
  const h = await headers();
  const url = `${publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"))}${cardPath("0".repeat(24))}`;
  const sampleQr = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  return (
    <>
      <PageHeader
        title={say("ID card design", "আইডি কার্ডের নকশা")}
        subtitle={say("What you change here comes on every card printed from now on", "এখানে যা বদলাবেন, এর পর থেকে প্রিন্ট করা সব কার্ডে তা-ই আসবে")}
        actions={
          <Link href="/id-cards" className={btn.secondary}>
            {say("Print cards", "কার্ড প্রিন্ট")}
          </Link>
        }
      />
      {saved ? <SuccessNotice>{say("The design is saved.", "নকশা সেভ হয়েছে।")}</SuccessNotice> : null}
      <DesignEditor sampleQr={sampleQr} sampleQrShape={qrShape(QRCode.create(url, { errorCorrectionLevel: "M" }).modules)} courses={courses.map((c) => ({ id: c.id, name: c.name }))} initial={toDesign(data?.config)} signature={data?.signature ?? null} institution={institution} />
    </>
  );
}
