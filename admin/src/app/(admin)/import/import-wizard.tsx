"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Badge, Card, Notice, btn, inputClass } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import {
  type BatchRef,
  type Cell,
  type CourseRef,
  type ExistingStudent,
  FIELD_LABELS,
  IMPORT_FIELDS,
  type ImportField,
  MAX_IMPORT_ROWS,
  type Mapping,
  type PreviewRow,
  REQUIRED_FIELDS,
  autoMap,
  cellText,
  checkRows,
  parseCsv,
  summarize,
  toCsv,
} from "@/lib/import";
import { newRequestId } from "@/lib/use-safe-action";
import { type ImportResult, commitImport } from "./actions";

type Sheet = { fileName: string; headers: string[]; rows: Cell[][]; firstRowNo: number };
type Filter = "problem" | "new" | "update" | "same" | "all";

const FILTERS: { key: Filter; label: string; tone: "bad" | "ok" | "accent" | "neutral" }[] = [
  { key: "problem", label: "সমস্যা", tone: "bad" },
  { key: "new", label: "নতুন", tone: "ok" },
  { key: "update", label: "বদলাবে", tone: "accent" },
  { key: "same", label: "একই", tone: "neutral" },
  { key: "all", label: "সব", tone: "neutral" },
];
const STATUS_BADGE = {
  problem: { label: "সমস্যা", tone: "bad" },
  new: { label: "নতুন", tone: "ok" },
  update: { label: "বদলাবে", tone: "accent" },
  same: { label: "একই", tone: "neutral" },
} as const;

async function readFile(file: File): Promise<Sheet> {
  let data: Cell[][];
  if (/\.csv$/i.test(file.name)) {
    data = parseCsv(await file.text());
  } else if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    data = (await readSheet(file)) as Cell[][];
  } else {
    throw new Error("শুধু .xlsx বা .csv ফাইল নেওয়া যায়। পুরনো .xls হলে Excel-এ খুলে .xlsx হিসেবে সেভ করুন।");
  }
  // The first row with anything in it holds the column names.
  const start = data.findIndex((r) => r.some((c) => cellText(c) !== ""));
  if (start < 0) throw new Error("ফাইলটি খালি।");
  const headers = data[start].map((c) => cellText(c));
  // Row numbers as Excel shows them: the header is row start + 1.
  return { fileName: file.name, headers, rows: data.slice(start + 1), firstRowNo: start + 2 };
}

export function ImportWizard({
  courses,
  batches,
  existing,
  requestId,
}: {
  courses: CourseRef[];
  batches: BatchRef[];
  existing: Record<string, ExistingStudent>;
  requestId: string;
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("problem");
  const [rid, setRid] = useState(requestId);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();

  const existingMap = useMemo(() => new Map(Object.entries(existing)), [existing]);
  const preview = useMemo<PreviewRow[] | null>(() => {
    if (!sheet || !mapping || REQUIRED_FIELDS.some((f) => mapping[f] === null)) return null;
    return checkRows({ rows: sheet.rows, mapping, courses, batches, existing: existingMap, firstRowNo: sheet.firstRowNo });
  }, [sheet, mapping, courses, batches, existingMap]);
  const sum = preview ? summarize(preview) : null;
  const toSend = preview?.filter((r) => r.payload) ?? [];
  const problems = preview?.filter((r) => r.status === "problem") ?? [];
  const shown = (preview ?? []).filter((r) => filter === "all" || r.status === filter);

  function onFile(file: File | undefined) {
    setReadError(null);
    setResult(null);
    if (!file) return;
    readFile(file).then(
      (s) => {
        if (s.rows.length > MAX_IMPORT_ROWS) {
          setReadError(`ফাইলে ${bnNumber(s.rows.length)}টি সারি। একবারে ${bnNumber(MAX_IMPORT_ROWS)}টির বেশি নেওয়া যায় না; ভাগ করে দিন।`);
          return;
        }
        setSheet(s);
        const m = autoMap(s.headers);
        setMapping(m);
        setFilter("problem");
        setRid(newRequestId());
      },
      (e: unknown) => setReadError(e instanceof Error && e.message ? e.message : "ফাইলটি পড়া যায়নি। Excel-এ খুলে আবার সেভ করে দেখুন।"),
    );
  }

  function setField(f: ImportField, value: string) {
    if (!mapping) return;
    setMapping({ ...mapping, [f]: value === "" ? null : Number(value) });
    setRid(newRequestId()); // a different reading is a different request
  }

  function downloadProblems() {
    if (!sheet) return;
    const csv = toCsv([
      ["সারি", ...sheet.headers, "সমস্যা"],
      ...problems.map((r) => [r.rowNo, ...sheet.headers.map((_, i) => r.raw[i] ?? ""), r.problems.join(" ")]),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sheet.fileName.replace(/\.[^.]+$/, "")}-সমস্যা.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function commit() {
    if (!sheet || !sum || toSend.length === 0) return;
    const msg =
      `${bnNumber(toSend.length)}টি সারি ইমপোর্ট হবে: নতুন ${bnNumber(sum.new)}, বদল ${bnNumber(sum.update)}, একই ${bnNumber(sum.same)}।` +
      (sum.dueCount ? ` ${bnNumber(sum.dueCount)} জনের মোট ${taka(sum.dueTotal)} বাকি বসবে।` : "") +
      (sum.problem ? ` সমস্যার ${bnNumber(sum.problem)}টি সারি বাদ যাবে।` : "") +
      " নিশ্চিত?";
    if (!window.confirm(msg)) return;
    start(async () => {
      try {
        const r = await commitImport({
          fileName: sheet.fileName,
          rows: toSend.map((x) => x.payload),
          skipped: problems.map((x) => ({ row_no: x.rowNo, problem: x.problems.join(" ") })),
          requestId: rid,
        });
        setResult(r);
      } catch {
        // Same request id: pressing the button again is the same import and cannot happen twice.
        setResult({ ok: false, message: "সার্ভারের উত্তর আসেনি। কিছু না বদলে আবার \"ইমপোর্ট করুন\" চাপুন: আগেরটা হয়ে থাকলে দুবার হবে না।" });
      }
    });
  }

  if (result?.ok) {
    return (
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">ইমপোর্ট শেষ</h2>
        <Notice tone="ok">
          নতুন {bnNumber(result.created)} জন, বদলানো {bnNumber(result.updated)} জন, একই {bnNumber(result.unchanged)} জন।
          {result.openingCount ? ` ${bnNumber(result.openingCount)} জনের মোট ${taka(result.openingTotal)} বাকি "পূর্বের হিসাব" কিস্তিতে বসেছে (শেষ তারিখ আজ)।` : ""}
          {result.skipped ? ` সমস্যার ${bnNumber(result.skipped)}টি সারি বাদ গেছে।` : ""}
        </Notice>
        <div className="flex flex-wrap gap-2">
          {problems.length ? (
            <button type="button" onClick={downloadProblems} className={btn.secondary}>
              বাদ পড়া সারিগুলো CSV-তে নামান
            </button>
          ) : null}
          <Link href="/students" className={btn.secondary}>
            স্টুডেন্টদের দেখুন
          </Link>
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              setSheet(null);
              setMapping(null);
              setResult(null);
              setRid(newRequestId());
            }}
          >
            আরেকটি ফাইল
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">১ · ফাইল</h2>
        <input
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          onChange={(e) => onFile(e.target.files?.[0])}
          className="text-sm file:mr-3 file:h-10 file:rounded-lg file:border file:border-field file:bg-card file:px-4 file:text-[15px]"
        />
        <p className="text-[13px] text-muted">
          .xlsx বা .csv। প্রথম sheet-এর প্রথম সারিতে কলামের নাম থাকবে। ফাইল আপনার ব্রাউজারেই পড়া হয়; ইমপোর্ট না চাপা পর্যন্ত কিছুই পাঠানো হয় না।
        </p>
        {readError ? <Notice tone="bad">{readError}</Notice> : null}
        {sheet ? (
          <p className="text-sm">
            {sheet.fileName} · {bnNumber(sheet.rows.length)}টি সারি পড়া হয়েছে
          </p>
        ) : null}
      </Card>

      {sheet && mapping ? (
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">২ · কলাম মেলানো</h2>
          <p className="text-[13px] text-muted">নাম দেখে নিজে থেকেই মেলানো হয়েছে; ভুল হলে বদলান। ID আর নাম লাগবেই। বাকির কলাম না থাকলে মোট ফি − জমা ধরা হবে।</p>
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {IMPORT_FIELDS.map((f) => {
              const col = mapping[f];
              const sample = col === null ? "" : cellText(sheet.rows.find((r) => cellText(r[col]) !== "")?.[col]);
              const disabled = (f === "total_fee" || f === "paid") && mapping.opening_due !== null;
              return (
                <label key={f} className="grid grid-cols-[140px_1fr] items-center gap-2 text-sm">
                  <span className={disabled ? "text-muted" : "font-medium"}>
                    {FIELD_LABELS[f]}
                    {REQUIRED_FIELDS.includes(f) ? " *" : ""}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <select value={col ?? ""} disabled={disabled} onChange={(e) => setField(f, e.target.value)} className={`${inputClass} h-9`}>
                      <option value="">— নেই —</option>
                      {sheet.headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `কলাম ${i + 1}`}
                        </option>
                      ))}
                    </select>
                    {sample ? <span className="truncate text-[12px] text-muted">যেমন: {sample}</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
          {REQUIRED_FIELDS.some((f) => mapping[f] === null) ? <Notice tone="warn">স্টুডেন্ট ID আর নামের কলাম বাছুন।</Notice> : null}
        </Card>
      ) : null}

      {preview && sum ? (
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">৩ · যাচাই</h2>
          <p className="text-[13px] text-muted">এখনো কিছুই ডাটাবেসে যায়নি। সমস্যার সারিগুলো বাদ যাবে; চাইলে Excel ঠিক করে আবার ফাইল দিন।</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: "নতুন", value: bnNumber(sum.new), cls: "text-ok" },
              { label: "বদলাবে", value: bnNumber(sum.update), cls: "text-accent" },
              { label: "একই আছে", value: bnNumber(sum.same), cls: "" },
              { label: "সমস্যা (বাদ)", value: bnNumber(sum.problem), cls: "text-bad" },
              { label: `বাকি বসবে (${bnNumber(sum.dueCount)} জন)`, value: taka(sum.dueTotal), cls: "" },
            ].map((t) => (
              <div key={t.label} className="rounded-xl border border-line p-3">
                <div className="text-[13px] text-muted">{t.label}</div>
                <div className={`text-xl font-bold ${t.cls}`}>{t.value}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => {
              const n = f.key === "all" ? preview.length : preview.filter((r) => r.status === f.key).length;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white"
                >
                  {f.label} {bnNumber(n)}
                </button>
              );
            })}
            {problems.length ? (
              <button type="button" onClick={downloadProblems} className={`${btn.link} ml-2 text-sm`}>
                সমস্যার সারিগুলো CSV-তে নামান
              </button>
            ) : null}
          </div>
          <div className="max-h-[480px] overflow-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:sticky [&_th]:top-0 [&_th]:border-b [&_th]:border-line [&_th]:bg-page [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-[13px] [&_th]:text-muted">
              <thead>
                <tr>
                  <th>সারি</th>
                  <th>ID · নাম</th>
                  <th>কোর্স › ব্যাচ</th>
                  <th className="text-right!">বাকি বসবে</th>
                  <th>ফল</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 500).map((r) => (
                  <tr key={r.rowNo}>
                    <td>{r.rowNo}</td>
                    <td>
                      <span className="font-mono text-[13px]">{r.code || "—"}</span> · {r.name || "—"}
                    </td>
                    <td>
                      {r.course || "—"}
                      {r.batch ? ` › ${r.batch}` : ""}
                    </td>
                    <td className="text-right whitespace-nowrap">{r.due !== null ? taka(r.due) : "—"}</td>
                    <td>
                      <Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].label}</Badge>
                      {r.problems.map((p, i) => (
                        <div key={`p${i}`} className="text-[13px] text-bad">
                          {p}
                        </div>
                      ))}
                      {r.notes.map((n, i) => (
                        <div key={`n${i}`} className="text-[13px] text-muted">
                          {n}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted">
                      এই ভাগে কোনো সারি নেই।
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {shown.length > 500 ? <p className="text-[13px] text-muted">প্রথম ৫০০টি দেখানো হচ্ছে।</p> : null}
          {result && !result.ok ? <Notice tone="bad">{result.message}</Notice> : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={commit} disabled={pending || toSend.length === 0} className={btn.primary}>
              {pending ? "ইমপোর্ট হচ্ছে…" : `${bnNumber(toSend.length)}টি সারি ইমপোর্ট করুন`}
            </button>
            <span className="text-sm text-muted">একবারে সব হয়, না হলে কিছুই হয় না। একই ফাইল দুবার দিলেও বাকি দুবার বসবে না।</span>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
