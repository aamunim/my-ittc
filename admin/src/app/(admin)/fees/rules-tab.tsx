import Link from "next/link";
import { Badge, Card, Table, btn } from "@/components/ui";
import { ruleKind, ruleValueText } from "@/lib/discount-rules";
import { bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { setRuleActive } from "./actions";

// Named discounts (sibling, merit, staff child, ...): what each gives, on which head, and how
// much has gone out under it. The student discount page offers the switched-on ones.
export async function RulesTab({ editable }: { editable: boolean }) {
  const supabase = await createClient();
  const [rules, heads, stats] = await Promise.all([
    supabase
      .from("discount_rules")
      .select("id, name, note, kind, value, fee_head_id, always_approve, active, sort_order")
      .order("active", { ascending: false })
      .order("sort_order")
      .order("name"),
    supabase.from("fee_heads").select("id, name_bn"),
    supabase.from("discount_rule_stats").select("rule_id, students, given, pending"),
  ]);
  for (const r of [rules, heads, stats]) if (r.error) throw new Error(r.error.message);
  const headName = new Map((heads.data ?? []).map((h) => [h.id, h.name_bn]));
  const used = new Map((stats.data ?? []).map((s) => [s.rule_id, s]));
  const list = rules.data ?? [];

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">ছাড়ের নিয়ম</h2>
          <p className="text-sm text-muted">
            বারবার দেওয়া ছাড় একবার নিয়ম করে রাখুন। স্টুডেন্টের ডিসকাউন্ট পাতায় নিয়ম বাছলে টাকা আপনা থেকে হিসাব হয়, কারণে নিয়মের নাম
            বসে।
          </p>
        </div>
        {editable ? (
          <Link href="/fees/rules/new" className={btn.primary}>
            + নতুন নিয়ম
          </Link>
        ) : null}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
          এখনো কোনো নিয়ম নেই। যেমন: &quot;ভাই-বোন ছাড় · টিউশন ফি-র ১০%&quot; বা &quot;মেধাবৃত্তি · ৳২,০০০ · সবসময় অনুমোদনে&quot;।
        </p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>নিয়ম</th>
              <th>ছাড়</th>
              <th>কোথায়</th>
              <th>অনুমোদন</th>
              <th className="text-right">স্টুডেন্ট</th>
              <th className="text-right">মোট ছাড়</th>
              <th>অবস্থা</th>
              {editable ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {list.map((r) => {
              const u = used.get(r.id);
              const pending = Number(u?.pending ?? 0);
              return (
                <tr key={r.id} className={r.active ? "" : "text-muted"}>
                  <td>
                    <div className="font-medium">{r.name}</div>
                    {r.note ? <div className="text-xs text-muted">{r.note}</div> : null}
                  </td>
                  <td className="whitespace-nowrap">{ruleValueText(ruleKind(r.kind), Number(r.value))}</td>
                  <td>{r.fee_head_id ? (headName.get(r.fee_head_id) ?? "—") : "পুরো বাকি"}</td>
                  <td>
                    {r.always_approve ? <Badge tone="warn">সবসময়</Badge> : <span className="text-sm text-muted">সীমার বেশি হলে</span>}
                  </td>
                  <td className="text-right">{bnNumber(Number(u?.students ?? 0))}</td>
                  <td className="text-right whitespace-nowrap">
                    {taka(Number(u?.given ?? 0))}
                    {pending > 0 ? <div className="text-xs text-warn">{bnNumber(pending)}টি অনুমোদনের অপেক্ষায়</div> : null}
                  </td>
                  <td>{r.active ? <Badge tone="ok">চালু</Badge> : <Badge>বন্ধ</Badge>}</td>
                  {editable ? (
                    <td className="text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/fees/rules/${r.id}`} className={`${btn.link} text-sm`}>
                          এডিট
                        </Link>
                        <form action={setRuleActive}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="active" value={String(!r.active)} />
                          <button type="submit" className={`${btn.link} text-sm`}>
                            {r.active ? "বন্ধ করুন" : "চালু করুন"}
                          </button>
                        </form>
                      </span>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <p className="text-xs text-muted">
        শতাংশের নিয়মে ছাড় হিসাব হয় সেই হেডে (বা পুরো বাকিতে) এখন যা বাকি তার ওপর, পূর্ণ টাকায় নিচে নামিয়ে; দেওয়ার আগে বদলানো যায়। মোট
        ছাড়: সরাসরি দেওয়া আর অনুমোদিত (যত টাকা অনুমোদন হয়েছে) মিলিয়ে; বাতিল হওয়া অনুরোধ বাদ।
      </p>
    </Card>
  );
}
