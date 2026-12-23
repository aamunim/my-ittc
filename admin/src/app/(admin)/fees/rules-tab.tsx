import Link from "next/link";
import { Badge, Card, Table, btn } from "@/components/ui";
import { ruleKind, ruleValueText } from "@/lib/discount-rules";
import { bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";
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
    supabase.from("fee_heads").select("id, name_bn, name_en"),
    supabase.from("discount_rule_stats").select("rule_id, students, given, pending"),
  ]);
  for (const r of [rules, heads, stats]) if (r.error) throw new Error(r.error.message);
  const headName = new Map((heads.data ?? []).map((h) => [h.id, headLabel(h)]));
  const used = new Map((stats.data ?? []).map((s) => [s.rule_id, s]));
  const list = rules.data ?? [];

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{say("Discount rules", "ছাড়ের নিয়ম")}</h2>
          <p className="text-sm text-muted">
            {say("Make a rule once for a discount you give often. Choose it on the student's discount page and the amount is worked out, with the rule's name as the reason.", "বারবার দেওয়া ছাড় একবার নিয়ম করে রাখুন। স্টুডেন্টের ডিসকাউন্ট পাতায় নিয়ম বাছলে টাকা আপনা থেকে হিসাব হয়, কারণে নিয়মের নাম বসে।")}
          </p>
        </div>
        {editable ? (
          <Link href="/fees/rules/new" className={btn.primary}>
            {say("+ New rule", "+ নতুন নিয়ম")}
          </Link>
        ) : null}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
          {say("No rules yet. For example: \"Sibling discount · 10% of the tuition fee\" or \"Merit award · ৳2,000 · always needs approval\".", "এখনো কোনো নিয়ম নেই। যেমন: \"ভাই-বোন ছাড় · টিউশন ফি-র ১০%\" বা \"মেধাবৃত্তি · ৳২,০০০ · সবসময় অনুমোদনে\"।")}
        </p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{say("Rule", "নিয়ম")}</th>
              <th>{say("Discount", "ছাড়")}</th>
              <th>{say("Where", "কোথায়")}</th>
              <th>{say("Approval", "অনুমোদন")}</th>
              <th className="text-right">{say("Students", "স্টুডেন্ট")}</th>
              <th className="text-right">{say("Total discount", "মোট ছাড়")}</th>
              <th>{say("Status", "অবস্থা")}</th>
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
                  <td>{r.fee_head_id ? (headName.get(r.fee_head_id) ?? "—") : say("The whole balance", "পুরো বাকি")}</td>
                  <td>
                    {r.always_approve ? <Badge tone="warn">{say("Always", "সবসময়")}</Badge> : <span className="text-sm text-muted">{say("When over the limit", "সীমার বেশি হলে")}</span>}
                  </td>
                  <td className="text-right">{bnNumber(Number(u?.students ?? 0))}</td>
                  <td className="text-right whitespace-nowrap">
                    {taka(Number(u?.given ?? 0))}
                    {pending > 0 ? <div className="text-xs text-warn">{say(`${bnNumber(pending)} waiting for approval`, `${bnNumber(pending)}টি অনুমোদনের অপেক্ষায়`)}</div> : null}
                  </td>
                  <td>{r.active ? <Badge tone="ok">{say("Active", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}</td>
                  {editable ? (
                    <td className="text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/fees/rules/${r.id}`} className={`${btn.link} text-sm`}>
                          {say("Edit", "এডিট")}
                        </Link>
                        <form action={setRuleActive}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="active" value={String(!r.active)} />
                          <button type="submit" className={`${btn.link} text-sm`}>
                            {r.active ? say("Turn off", "বন্ধ করুন") : say("Turn on", "চালু করুন")}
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
        {say("A percentage rule works on what is due now on its head (or on the whole balance), rounded down to a whole taka; you can change it before giving it. Total discount: given directly plus approved (the approved amounts); cancelled requests are left out.", "শতাংশের নিয়মে ছাড় হিসাব হয় সেই হেডে (বা পুরো বাকিতে) এখন যা বাকি তার ওপর, পূর্ণ টাকায় নিচে নামিয়ে; দেওয়ার আগে বদলানো যায়। মোট ছাড়: সরাসরি দেওয়া আর অনুমোদিত (যত টাকা অনুমোদন হয়েছে) মিলিয়ে; বাতিল হওয়া অনুরোধ বাদ।")}
      </p>
    </Card>
  );
}
