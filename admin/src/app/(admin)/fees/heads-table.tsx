"use client";

import Link from "next/link";
import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Table, btn } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import { say } from "@/lib/say";
import { reorderHeads, setHeadActive } from "./actions";

export type HeadRow = {
  id: string;
  code: string;
  name_bn: string;
  name_en: string;
  active: boolean;
  system: boolean;
  plans: number;
  charged: number;
  default_amount: number | null;
};

// The heads table. Editors can drag a row (or use ↑ ↓) to change the order receipts show heads
// in, then save it; the system head stays first.
export function HeadsTable({ heads, editable }: { heads: HeadRow[]; editable: boolean }) {
  const system = heads.filter((h) => h.system);
  const [order, setOrder] = useState(heads.filter((h) => !h.system).map((h) => h.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const byId = new Map(heads.map((h) => [h.id, h]));
  const original = heads.filter((h) => !h.system).map((h) => h.id);
  const changed = order.join() !== original.join();

  const move = (id: string, to: number) =>
    setOrder((o) => {
      const from = o.indexOf(id);
      if (from < 0 || to < 0 || to >= o.length || from === to) return o;
      const next = [...o];
      next.splice(from, 1);
      next.splice(to, 0, id);
      return next;
    });

  const row = (h: HeadRow, i: number | null) => (
    <tr
      key={h.id}
      draggable={editable && i !== null}
      onDragStart={() => setDragging(h.id)}
      onDragEnd={() => setDragging(null)}
      onDragOver={(e) => {
        if (!dragging || i === null) return;
        e.preventDefault();
        if (dragging !== h.id) move(dragging, i);
      }}
      className={dragging === h.id ? "bg-accent-soft" : undefined}
    >
      <td className="whitespace-nowrap text-muted">
        {editable && i !== null ? (
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="cursor-grab px-1 text-lg leading-none select-none" title={say("Drag to move", "টেনে সরান")}>
              ⠿
            </span>
            <button
              type="button"
              onClick={() => move(h.id, i - 1)}
              disabled={i === 0}
              aria-label={say(`Move ${h.name_en} up`, `${h.name_bn} উপরে`)}
              className="px-1 disabled:opacity-30"
            >
              ↑
            </button>
            <button
              type="button"
              onClick={() => move(h.id, i + 1)}
              disabled={i === order.length - 1}
              aria-label={say(`Move ${h.name_en} down`, `${h.name_bn} নিচে`)}
              className="px-1 disabled:opacity-30"
            >
              ↓
            </button>
          </span>
        ) : i === null ? (
          "—"
        ) : (
          bnNumber(i + 1)
        )}
      </td>
      <td>
        {say(h.name_en, h.name_bn)}
        <div className="text-xs text-muted">{say(h.name_bn, h.name_en)}</div>
      </td>
      <td className="font-mono text-[13px]">{h.code}</td>
      <td className="text-right whitespace-nowrap">{h.default_amount ? taka(h.default_amount) : <span className="text-muted">—</span>}</td>
      <td className="text-right">
        {h.system ? (
          <span className="text-muted">—</span>
        ) : h.plans > 0 ? (
          say(`${bnNumber(h.plans)}`, `${bnNumber(h.plans)}টি`)
        ) : (
          <span className="text-muted" title={say("Not in any active plan; only in separate charges, or added by itself", "কোনো চালু প্ল্যানে নেই; শুধু আলাদা চার্জে বা আপনা থেকে বসে")}>
            {say("None", "নেই")}
          </span>
        )}
      </td>
      <td className="text-right whitespace-nowrap">{taka(h.charged)}</td>
      <td>{h.system ? <Badge>{say("System · from imports", "সিস্টেম · ইমপোর্টে")}</Badge> : h.active ? <Badge tone="ok">{say("Active", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}</td>
      {editable ? (
        <td className="text-right whitespace-nowrap">
          {h.system ? null : (
            <span className="inline-flex items-center gap-3">
              <Link href={`/fees/heads/${h.id}`} className={`${btn.link} text-sm`}>
                {say("Edit", "এডিট")}
              </Link>
              <form action={setHeadActive}>
                <input type="hidden" name="id" value={h.id} />
                <input type="hidden" name="active" value={String(!h.active)} />
                <button type="submit" className={`${btn.link} text-sm`}>
                  {h.active ? say("Turn off", "বন্ধ করুন") : say("Turn on", "চালু করুন")}
                </button>
              </form>
            </span>
          )}
        </td>
      ) : null}
    </tr>
  );

  return (
    <>
      <Table>
        <thead>
          <tr>
            <th>{say("Order", "ক্রম")}</th>
            <th>{say("Name", "নাম")}</th>
            <th>{say("Code", "কোড")}</th>
            <th className="text-right">{say("Usual amount", "স্বাভাবিক টাকা")}</th>
            <th className="text-right">{say("In active plans", "চালু প্ল্যানে")}</th>
            <th className="text-right">{say("Total billed", "মোট বিল")}</th>
            <th>{say("Status", "অবস্থা")}</th>
            {editable ? <th></th> : null}
          </tr>
        </thead>
        <tbody>
          {system.map((h) => row(h, null))}
          {order.map((id, i) => {
            const h = byId.get(id);
            return h ? row(h, i) : null;
          })}
        </tbody>
      </Table>
      {editable && changed ? (
        <form action={reorderHeads} className="flex flex-wrap items-center gap-3 rounded-xl bg-accent-soft px-4 py-3">
          <input type="hidden" name="ids" value={order.join(",")} />
          <span className="text-sm">{say("The order has changed. Save it to show this order on receipts.", "ক্রম বদলেছে। সেভ করলে রসিদে এই ক্রমে দেখাবে।")}</span>
          <SubmitButton>{say("Save the new order", "নতুন ক্রম সেভ করুন")}</SubmitButton>
          <button type="button" onClick={() => setOrder(original)} className={btn.secondary}>
            {say("As before", "আগের মতো")}
          </button>
        </form>
      ) : null}
    </>
  );
}
