import { Card } from "@/components/ui";
import { say } from "@/lib/say";
import { createClient } from "@/lib/supabase/server";
import { ServiceRow } from "./service-row";

// What the counter takes money for outside the fee plans, and its price.
export async function ServicesTab({ editable }: { editable: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("services").select("id, name_bn, name_en, price, sort_order, active").order("active", { ascending: false }).order("sort_order").order("name_bn");
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  return (
    <section className="flex flex-col gap-3">
      <p className="max-w-3xl text-sm text-muted">
        {say("Certificates, testimonials, mark sheets, new ID cards: what the counter takes under “Other payment”. They are not part of anybody's course fee. A new price holds for new receipts only. Taking less than the price needs somebody else's approval.", "সার্টিফিকেট, প্রশংসাপত্র, নম্বরপত্র, নতুন আইডি কার্ড: কাউন্টারে “অন্যান্য পেমেন্ট”-এ যা নেওয়া হয়। এগুলো কারও কোর্স ফি-র অংশ নয়। নতুন দাম শুধু নতুন রসিদে বসে। দামের চেয়ে কম নিতে হলে অন্য একজনের অনুমোদন লাগে।")}
      </p>
      {rows.length === 0 && !editable ? <Card className="p-5 text-muted">{say("No services have been set yet.", "এখনো কোনো সেবা ঠিক করা হয়নি।")}</Card> : null}
      {rows.map((r) => (
        <ServiceRow key={r.id} row={{ ...r, price: Number(r.price) }} editable={editable} />
      ))}
      {/* A new form after each addition. */}
      {editable ? <ServiceRow key={`new-${rows.length}`} editable /> : null}
    </section>
  );
}
