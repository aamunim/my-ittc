import Link from "next/link";
import { Card, btn } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { HeadsTable } from "./heads-table";

// Heads the system uses by code: they are never switched off or moved from here.
const SYSTEM_HEADS = new Set(["OPENING"]);

// The fee heads, each with its usual amount, how many switched-on plans use it and how much was
// charged on it. Editors can change the order.
export async function HeadsTab({ editable }: { editable: boolean }) {
  const supabase = await createClient();
  const [heads, usage] = await Promise.all([
    supabase
      .from("fee_heads")
      .select("id, code, name_bn, name_en, sort_order, active, default_amount")
      .order("sort_order")
      .order("name_bn"),
    supabase.from("fee_head_usage").select("fee_head_id, plans, charged"),
  ]);
  for (const r of [heads, usage]) if (r.error) throw new Error(r.error.message);
  const used = new Map((usage.data ?? []).map((u) => [u.fee_head_id, u]));

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{say("Fee heads", "ফি হেড")}</h2>
          <p className="text-sm text-muted">
            {say(`Receipts split the money by these heads, in this order. ${editable ? "Drag by ⠿ or use ↑ ↓ to change the order. " : ""}A code cannot be changed once given.`, `রসিদে টাকা এই ভাগে ভাগ হয়ে দেখায়, এই ক্রমে। ${editable ? "⠿ ধরে টেনে বা ↑ ↓ দিয়ে ক্রম বদলান। " : ""}কোড একবার দিলে আর বদলায় না।`)}
          </p>
        </div>
        {editable ? (
          <Link href="/fees/heads/new" className={btn.primary}>
            {say("+ New fee head", "+ নতুন ফি হেড")}
          </Link>
        ) : null}
      </div>
      <HeadsTable
        editable={editable}
        heads={(heads.data ?? []).map((h) => ({
          id: h.id,
          code: h.code,
          name_bn: h.name_bn,
          name_en: h.name_en,
          active: h.active,
          system: SYSTEM_HEADS.has(h.code),
          plans: Number(used.get(h.id)?.plans ?? 0),
          charged: Number(used.get(h.id)?.charged ?? 0),
          default_amount: h.default_amount === null ? null : Number(h.default_amount),
        }))}
      />
      <p className="text-xs text-muted">
        {say("Usual amount: filled in by itself when you choose the head for a charge. Total billed: all charges on this head so far (without the cancelled ones), before discounts.", "স্বাভাবিক টাকা: চার্জ দেওয়ার সময় হেড বাছলে টাকার ঘরে আপনা থেকে বসে। মোট বিল: এই হেডে এ পর্যন্ত যত চার্জ বসেছে (বাতিল বাদে), ছাড় বাদ দেওয়ার আগে।")}
      </p>
    </Card>
  );
}
