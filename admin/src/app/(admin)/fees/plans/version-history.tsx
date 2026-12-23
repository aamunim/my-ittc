import { Card } from "@/components/ui";
import { readInstallments, versionChanges, dueText, type PlanVersion } from "@/lib/fee-plan-versions";
import { bnDateTime, bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const SHOW = 30;

// Every saved version of a plan, newest first: who saved it, when, the total and what changed.
// Each one opens to show its installments as they were.
export async function VersionHistory({ planId, headName }: { planId: string; headName: Map<string, string> }) {
  const supabase = await createClient();
  const [versions, courses] = await Promise.all([
    supabase
      .from("fee_plan_versions")
      .select("version, name, course_id, total, installments, saved_at, saved_by")
      .eq("fee_plan_id", planId)
      .order("version", { ascending: false })
      .limit(SHOW + 1),
    supabase.from("courses").select("id, name"),
  ]);
  for (const r of [versions, courses]) if (r.error) throw new Error(r.error.message);
  const rows = versions.data ?? [];
  if (rows.length === 0) return null;

  const savers = [...new Set(rows.map((r) => r.saved_by).filter((x): x is string => !!x))];
  const staff = savers.length ? await supabase.from("staff").select("user_id, full_name").in("user_id", savers) : { data: [] };
  const who = new Map((staff.data ?? []).map((s) => [s.user_id, s.full_name]));
  const courseName = new Map((courses.data ?? []).map((c) => [c.id, c.name]));

  const parsed: (PlanVersion & { saved_at: string; saved_by: string | null })[] = rows.map((r) => ({
    version: r.version,
    name: r.name,
    course_id: r.course_id,
    total: Number(r.total),
    installments: readInstallments(r.installments),
    saved_at: r.saved_at,
    saved_by: r.saved_by,
  }));
  const shown = parsed.slice(0, SHOW);

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{say("History of versions", "সংস্করণের ইতিহাস")}</h2>
      <p className="text-sm text-muted">
        {say("A copy of the plan is kept each time it is saved. Those who were given the plan earlier have the instalments of the version of that time.", "প্রতিবার সেভ করলে প্ল্যানের একটা কপি থাকে। আগে যাদের প্ল্যান দেওয়া হয়েছে, তাদের কিস্তি সেই সময়ের সংস্করণ অনুযায়ী।")}
      </p>
      <ol className="mt-3 flex flex-col">
        {shown.map((v, i) => {
          const prev = parsed[i + 1] ?? null;
          const changes = versionChanges(prev, v, headName, courseName);
          return (
            <li key={v.version} className="border-t border-line py-3 first:border-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <b>{say(`Version ${bnNumber(v.version)}`, `সংস্করণ ${bnNumber(v.version)}`)}</b>
                {i === 0 ? <span className="rounded-full bg-ok-soft px-2 text-xs text-ok">{say("Present", "এখনকার")}</span> : null}
                <span className="text-sm text-muted">
                  {bnDateTime(v.saved_at)} · {v.saved_by ? (who.get(v.saved_by) ?? say("Unknown staff", "অজানা স্টাফ")) : say("System", "সিস্টেম")}
                </span>
                <span className="ml-auto text-sm font-semibold">{taka(v.total)}</span>
              </div>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <details className="mt-1 text-sm">
                <summary className="cursor-pointer text-accent">{say("Instalments of this version", "এই সংস্করণের কিস্তি")}</summary>
                <table className="mt-2 w-full max-w-2xl text-[13px] [&_td]:border-b [&_td]:border-line [&_td]:px-2 [&_td]:py-1">
                  <tbody>
                    {v.installments.map((x) => (
                      <tr key={x.seq}>
                        <td className="text-muted">{bnNumber(x.seq)}</td>
                        <td>{x.label}</td>
                        <td className="text-muted">{dueText(x)}</td>
                        <td>{x.items.map((it) => `${headName.get(it.fee_head_id) ?? "?"} ${taka(it.amount)}`).join(" + ")}</td>
                        <td className="text-right font-semibold">{taka(x.items.reduce((s, it) => s + it.amount, 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </li>
          );
        })}
      </ol>
      {parsed.length > SHOW ? <p className="text-xs text-muted">{say(`Only the last ${bnNumber(SHOW)} versions are shown.`, `শুধু শেষ ${bnNumber(SHOW)}টি সংস্করণ দেখানো হচ্ছে।`)}</p> : null}
    </Card>
  );
}
