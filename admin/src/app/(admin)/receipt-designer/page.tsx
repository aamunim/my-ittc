import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, Table, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime } from "@/lib/format";
import QRCode from "qrcode";
import { ReceiptThumb } from "@/components/receipt-presets";
import { getInstitution } from "@/lib/institution-load";
import { PAPERS, RECEIPT_PRESETS, toTemplate } from "@/lib/receipt-template";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { ActiveToggle } from "./active-toggle";

export function generateMetadata(): Metadata {
  return { title: say("Receipt designer", "রিসিট ডিজাইনার") };
}

export default async function ReceiptDesignerPage() {
  await requireRole(CAN.designReceipts);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("receipt_templates")
    .select("id, name, is_default, active, courses(name), receipt_template_versions(version, created_at, config)")
    .order("is_default", { ascending: false })
    .order("name");
  if (error) throw new Error(error.message);
  const [institution, sampleQr] = await Promise.all([
    getInstitution(),
    QRCode.toString("https://example.com/verify/sample", { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
  ]);
  const rows = (data ?? []).map((t) => {
    const latest = [...t.receipt_template_versions].sort((a, b) => b.version - a.version)[0];
    return { ...t, latest, paper: toTemplate(latest?.config).paper };
  });

  return (
    <>
      <PageHeader
        title={say("Receipt designer", "রিসিট ডিজাইনার")}
        subtitle={say("The design of receipts. Each save makes a new version. An old receipt prints again in the version it was made with.", "রসিদের নকশা। প্রতিবার সেভ করলে নতুন সংস্করণ হয়। আগের রসিদ যে সংস্করণে কাটা, আবার প্রিন্ট করলে সেভাবেই আসে।")}
        actions={
          <Link href="/receipt-designer/new" className={btn.primary}>
            {say("New design", "নতুন নকশা")}
          </Link>
        }
      />
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{say("Start from a ready design", "তৈরি নকশা থেকে শুরু করুন")}</h2>
          <span className="text-[13px] text-muted">{say("Choose one, look at it, then save.", "একটা বাছুন, দেখে নিন, তারপর সেভ করুন।")}</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
          {RECEIPT_PRESETS.map((p) => (
            <Link
              key={p.key}
              href={`/receipt-designer/new?preset=${p.key}`}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-2.5 hover:border-accent"
            >
              <ReceiptThumb template={p.config} institution={institution} qr={sampleQr} />
              <span className="px-1">
                <span className="block text-sm font-semibold">{p.name}</span>
                <span className="block text-xs text-muted">{p.note}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <h2 className="font-semibold">{say("Your designs", "আপনার নকশা")}</h2>
      {rows.length === 0 ? (
        <Card className="p-4 text-muted">
          {say("No design has been saved yet. Receipts now use the panel's own design. The first one you save becomes the default for all courses.", "এখনো কোনো নকশা সেভ করা হয়নি। রসিদ এখন প্যানেলের নিজস্ব নকশায় আসে। প্রথম যে নকশা সেভ করবেন, সেটাই সব কোর্সের ডিফল্ট হবে।")}
        </Card>
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">{say("Name", "নাম")}</th>
              <th scope="col">{say("Paper", "কাগজ")}</th>
              <th scope="col">{say("For which course", "কোন কোর্সের")}</th>
              <th scope="col">{say("Version", "সংস্করণ")}</th>
              <th scope="col">{say("Status", "অবস্থা")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/receipt-designer/${t.id}`} className={btn.link}>
                    {t.name}
                  </Link>{" "}
                  {t.is_default ? <Badge tone="accent">{say("Default", "ডিফল্ট")}</Badge> : null}
                </td>
                <td>{PAPERS[t.paper]}</td>
                <td>{t.courses?.name ?? say("All courses", "সব কোর্স")}</td>
                <td className="whitespace-nowrap">{t.latest ? `${t.latest.version} · ${bnDateTime(t.latest.created_at)}` : "—"}</td>
                <td>
                  <ActiveToggle id={t.id} active={t.active} />
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
