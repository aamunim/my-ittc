import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, Table, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime } from "@/lib/format";
import { PAPERS, toTemplate } from "@/lib/receipt-template";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { ActiveToggle } from "./active-toggle";

export const metadata: Metadata = { title: "রিসিট ডিজাইনার" };

export default async function ReceiptDesignerPage() {
  await requireRole(CAN.designReceipts);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("receipt_templates")
    .select("id, name, is_default, active, courses(name), receipt_template_versions(version, created_at, config)")
    .order("is_default", { ascending: false })
    .order("name");
  if (error) throw new Error(error.message);
  const rows = (data ?? []).map((t) => {
    const latest = [...t.receipt_template_versions].sort((a, b) => b.version - a.version)[0];
    return { ...t, latest, paper: toTemplate(latest?.config).paper };
  });

  return (
    <>
      <PageHeader
        title="রিসিট ডিজাইনার"
        subtitle="রসিদের নকশা। প্রতিবার সেভ করলে নতুন সংস্করণ হয়। আগের রসিদ যে সংস্করণে কাটা, আবার প্রিন্ট করলে সেভাবেই আসে।"
        actions={
          <Link href="/receipt-designer/new" className={btn.primary}>
            নতুন নকশা
          </Link>
        }
      />
      {rows.length === 0 ? (
        <Card className="p-4 text-muted">
          এখনো কোনো নকশা সেভ করা হয়নি। রসিদ এখন প্যানেলের নিজস্ব নকশায় আসে। প্রথম যে নকশা সেভ করবেন, সেটাই সব কোর্সের ডিফল্ট হবে।
        </Card>
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">নাম</th>
              <th scope="col">কাগজ</th>
              <th scope="col">কোন কোর্সের</th>
              <th scope="col">সংস্করণ</th>
              <th scope="col">অবস্থা</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/receipt-designer/${t.id}`} className={btn.link}>
                    {t.name}
                  </Link>{" "}
                  {t.is_default ? <Badge tone="accent">ডিফল্ট</Badge> : null}
                </td>
                <td>{PAPERS[t.paper]}</td>
                <td>{t.courses?.name ?? "সব কোর্স"}</td>
                <td className="whitespace-nowrap">
                  {t.latest ? `${t.latest.version} · ${bnDateTime(t.latest.created_at)}` : "—"}
                </td>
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
