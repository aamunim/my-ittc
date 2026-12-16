import Link from "next/link";
import { Badge, Card, Table, btn } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { setHeadActive } from "./actions";

// Heads the system uses by code: they are never switched off from here.
const SYSTEM_HEADS = new Set(["OPENING"]);

// The fee heads, each with how many switched-on plans use it and how much was charged on it.
export async function HeadsTab({ editable }: { editable: boolean }) {
  const supabase = await createClient();
  const [heads, usage] = await Promise.all([
    supabase.from("fee_heads").select("id, code, name_bn, name_en, sort_order, active").order("sort_order").order("name_bn"),
    supabase.from("fee_head_usage").select("fee_head_id, plans, charged"),
  ]);
  for (const r of [heads, usage]) if (r.error) throw new Error(r.error.message);
  const used = new Map((usage.data ?? []).map((u) => [u.fee_head_id, u]));

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">ফি হেড</h2>
          <p className="text-sm text-muted">রসিদে টাকা এই ভাগে ভাগ হয়ে দেখায়, এই ক্রমে। কোড একবার দিলে আর বদলায় না।</p>
        </div>
        {editable ? (
          <Link href="/fees/heads/new" className={btn.primary}>
            + নতুন ফি হেড
          </Link>
        ) : null}
      </div>
      <Table>
        <thead>
          <tr>
            <th>ক্রম</th>
            <th>নাম</th>
            <th>কোড</th>
            <th className="text-right">চালু প্ল্যানে</th>
            <th className="text-right">মোট বিল</th>
            <th>অবস্থা</th>
            {editable ? <th></th> : null}
          </tr>
        </thead>
        <tbody>
          {(heads.data ?? []).map((h) => {
            const system = SYSTEM_HEADS.has(h.code);
            const u = used.get(h.id);
            return (
              <tr key={h.id}>
                <td className="text-muted">{bnNumber(h.sort_order)}</td>
                <td>
                  {h.name_bn}
                  <div className="text-xs text-muted">{h.name_en}</div>
                </td>
                <td className="font-mono text-[13px]">{h.code}</td>
                <td className="text-right">
                  {system ? (
                    <span className="text-muted">—</span>
                  ) : u && u.plans > 0 ? (
                    `${bnNumber(u.plans)}টি`
                  ) : (
                    <span className="text-muted" title="কোনো চালু প্ল্যানে নেই; শুধু আলাদা চার্জে বা আপনা থেকে বসে">
                      নেই
                    </span>
                  )}
                </td>
                <td className="text-right whitespace-nowrap">{taka(u?.charged ?? 0)}</td>
                <td>{system ? <Badge>সিস্টেম · ইমপোর্টে</Badge> : h.active ? <Badge tone="ok">চালু</Badge> : <Badge>বন্ধ</Badge>}</td>
                {editable ? (
                  <td className="text-right whitespace-nowrap">
                    {system ? null : (
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/fees/heads/${h.id}`} className={`${btn.link} text-sm`}>
                          এডিট
                        </Link>
                        <form action={setHeadActive}>
                          <input type="hidden" name="id" value={h.id} />
                          <input type="hidden" name="active" value={String(!h.active)} />
                          <button type="submit" className={`${btn.link} text-sm`}>
                            {h.active ? "বন্ধ করুন" : "চালু করুন"}
                          </button>
                        </form>
                      </span>
                    )}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </Table>
      <p className="text-xs text-muted">মোট বিল: এই হেডে এ পর্যন্ত যত চার্জ বসেছে (বাতিল বাদে), ছাড় বাদ দেওয়ার আগে।</p>
    </Card>
  );
}
