"use client";

import { btn } from "@/components/ui";
import { toCsv } from "@/lib/import";
import { say } from "@/lib/say";

const small = `${btn.secondary} h-9! px-3! text-sm!`;

export function CsvButton({ fileName, rows }: { fileName: string; rows: (string | number)[][] }) {
  return (
    <button
      type="button"
      className={small}
      onClick={() => {
        const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      CSV
    </button>
  );
}

export function PrintReportButton() {
  return (
    <button type="button" onClick={() => window.print()} className={small}>
      {say("Print", "প্রিন্ট")}
    </button>
  );
}
