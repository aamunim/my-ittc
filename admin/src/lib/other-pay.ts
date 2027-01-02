// Money outside the fee plan, at the counter: services and a former student's earlier dues.
import { parseAmount } from "@/lib/money";

export type ServiceOption = { id: string; name: string; price: number };
export type ServiceLine = { service_id: string; amount: number };
/** A line of an approved lower price, as the database keeps it. */
export type PriceLine = { service_id: string; name_bn: string; name_en: string; amount: number; list_price: number };
export type PriceApproval = { id: string; status: "pending" | "approved"; amount: number; reason: string; lines: PriceLine[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ITEM = "item_";

// Adds up in paisa, so 0.1 + 0.2 stays 0.3.
export const sumTaka = (list: number[]) => list.reduce((t, n) => t + Math.round(n * 100), 0) / 100;

/** The chosen services from the form's item_<id> fields; null when an amount is not right. */
export function readLines(values: Record<string, string>): ServiceLine[] | null {
  const lines: ServiceLine[] = [];
  for (const [k, v] of Object.entries(values)) {
    if (!k.startsWith(ITEM) || !UUID.test(k.slice(ITEM.length))) continue;
    const amount = parseAmount(v);
    if (amount === null) return null;
    lines.push({ service_id: k.slice(ITEM.length), amount });
  }
  return lines;
}

/** Whether any chosen service is to be taken for less than its price. */
export function anyLower(lines: ServiceLine[], services: ServiceOption[]): boolean {
  const price = new Map(services.map((s) => [s.id, s.price]));
  return lines.some((l) => l.amount < (price.get(l.service_id) ?? 0));
}

/** Receipts of a day in the three parts, refunds taken off. */
export function splitByPurpose(rows: { purpose: string; kind: string; amount: number }[]): { purpose: string; count: number; net: number }[] {
  return ["fee", "service", "old_due"].map((purpose) => {
    const of = rows.filter((r) => r.purpose === purpose);
    return { purpose, count: of.length, net: sumTaka(of.map((r) => (r.kind === "refund" ? -r.amount : r.amount))) };
  });
}

/** Where a former student's page is: the counter for who takes money, their receipts for the rest. */
export const formerHref = (id: string, code: string, takes: boolean) => (takes ? `/counter?id=${id}` : `/receipts?q=${encodeURIComponent(code)}`);

/** "B.Ed · 2018 · Roll 12" */
export function formerDetails(f: { course: string | null; session: string | null; roll: string | null } | null | undefined, roll: string): string {
  return f ? [f.course, f.session, f.roll ? `${roll} ${f.roll}` : null].filter(Boolean).join(" · ") : "";
}
