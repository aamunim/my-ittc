"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, useTransition } from "react";
import { Badge, Card, Notice, btn, inputClass } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import {
  type BatchRef,
  type Cell,
  type CourseRef,
  type PlanRef,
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
import { SuccessNotice } from "@/components/toast";
import { plural, say } from "@/lib/say";

type Sheet = { fileName: string; headers: string[]; rows: Cell[][]; firstRowNo: number };
type Filter = "problem" | "new" | "update" | "same" | "all";
type Step = 1 | 2 | 3;

const STEPS: { n: Step; label: string; hint: string }[] = [
  { n: 1, get label() {
    return say("File", "ফাইল");
  }, get hint() {
    return say("Choose .xlsx or .csv", ".xlsx বা .csv বাছুন");
  } },
  { n: 2, get label() {
    return say("Match the columns", "কলাম মেলানো");
  }, get hint() {
    return say("What is in which column", "কোন কলামে কী আছে");
  } },
  { n: 3, get label() {
    return say("Check and import", "যাচাই ও ইমপোর্ট");
  }, get hint() {
    return say("Correct the wrong rows", "ভুল সারি ঠিক করুন");
  } },
];

function Stepper({ step, can, go }: { step: Step; can: (n: Step) => boolean; go: (n: Step) => void }) {
  return (
    <ol className="grid grid-cols-3 gap-2">
      {STEPS.map((s) => {
        const state = s.n === step ? "on" : s.n < step ? "done" : "next";
        return (
          <li key={s.n}>
            <button
              type="button"
              disabled={!can(s.n)}
              onClick={() => go(s.n)}
              aria-current={state === "on" ? "step" : undefined}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left disabled:cursor-not-allowed ${
                state === "on" ? "border-accent bg-accent-soft" : "border-line bg-card enabled:hover:bg-page"
              }`}
            >
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${
                  state === "done" ? "bg-ok text-white" : state === "on" ? "bg-accent text-white" : "bg-page text-muted"
                }`}
              >
                {state === "done" ? "✓" : bnNumber(s.n)}
              </span>
              <span className="min-w-0">
                <span className={`block truncate text-sm ${state === "on" ? "font-semibold text-accent" : "font-medium"}`}>{s.label}</span>
                <span className="hidden truncate text-xs text-muted sm:block">{s.hint}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const FILTERS: { key: Filter; label: string; tone: "bad" | "ok" | "accent" | "neutral" }[] = [
  { key: "problem", get label() {
    return say("Problems", "সমস্যা");
  }, tone: "bad" },
  { key: "new", get label() {
    return say("New", "নতুন");
  }, tone: "ok" },
  { key: "update", get label() {
    return say("Will change", "বদলাবে");
  }, tone: "accent" },
  { key: "same", get label() {
    return say("The same", "একই");
  }, tone: "neutral" },
  { key: "all", get label() {
    return say("All", "সব");
  }, tone: "neutral" },
];
const STATUS_BADGE = {
  problem: { get label() {
    return say("Problems", "সমস্যা");
  }, tone: "bad" },
  new: { get label() {
    return say("New", "নতুন");
  }, tone: "ok" },
  update: { get label() {
    return say("Will change", "বদলাবে");
  }, tone: "accent" },
  same: { get label() {
    return say("The same", "একই");
  }, tone: "neutral" },
} as const;

async function readFile(file: File): Promise<Sheet> {
  let data: Cell[][];
  if (/\.csv$/i.test(file.name)) {
    data = parseCsv(await file.text());
  } else if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    data = (await readSheet(file)) as Cell[][];
  } else {
    throw new Error(say("Only .xlsx or .csv files can be used. Open an old .xls in Excel and save it as .xlsx.", "শুধু .xlsx বা .csv ফাইল নেওয়া যায়। পুরনো .xls হলে Excel-এ খুলে .xlsx হিসেবে সেভ করুন।"));
  }
  // The first row with anything in it holds the column names.
  const start = data.findIndex((r) => r.some((c) => cellText(c) !== ""));
  if (start < 0) throw new Error(say("The file is empty.", "ফাইলটি খালি।"));
  const headers = data[start].map((c) => cellText(c));
  // Row numbers as Excel shows them: the header is row start + 1.
  return { fileName: file.name, headers, rows: data.slice(start + 1), firstRowNo: start + 2 };
}

export function ImportWizard({
  courses,
  batches,
  plans,
  existing,
  requestId,
}: {
  courses: CourseRef[];
  batches: BatchRef[];
  plans: PlanRef[];
  existing: Record<string, ExistingStudent>;
  requestId: string;
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("problem");
  const [step, setStep] = useState<Step>(1);
  const [editing, setEditing] = useState<number | null>(null);
  const [rid, setRid] = useState(requestId);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();

  const existingMap = useMemo(() => new Map(Object.entries(existing)), [existing]);
  const preview = useMemo<PreviewRow[] | null>(() => {
    if (!sheet || !mapping || REQUIRED_FIELDS.some((f) => mapping[f] === null)) return null;
    return checkRows({ rows: sheet.rows, mapping, courses, batches, plans, existing: existingMap, firstRowNo: sheet.firstRowNo });
  }, [sheet, mapping, courses, batches, plans, existingMap]);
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
          setReadError(say(`The file has ${bnNumber(s.rows.length)} rows. At most ${bnNumber(MAX_IMPORT_ROWS)} can be taken at a time; please split it.`, `ফাইলে ${bnNumber(s.rows.length)}টি সারি। একবারে ${bnNumber(MAX_IMPORT_ROWS)}টির বেশি নেওয়া যায় না; ভাগ করে দিন।`));
          return;
        }
        setSheet(s);
        const m = autoMap(s.headers);
        setMapping(m);
        setFilter("problem");
        setEditing(null);
        setRid(newRequestId());
        setStep(2);
      },
      (e: unknown) => setReadError(e instanceof Error && e.message ? e.message : say("The file could not be read. Open it in Excel, save it again and retry.", "ফাইলটি পড়া যায়নি। Excel-এ খুলে আবার সেভ করে দেখুন।")),
    );
  }

  function setField(f: ImportField, value: string) {
    if (!mapping) return;
    setMapping({ ...mapping, [f]: value === "" ? null : Number(value) });
    setRid(newRequestId()); // a different reading is a different request
  }

  // Fix one cell of the file in place; the check runs again on the new value.
  function setCell(rowNo: number, col: number, value: string) {
    if (!sheet) return;
    const i = rowNo - sheet.firstRowNo;
    const rows = sheet.rows.slice();
    const row = (rows[i] ?? []).slice();
    while (row.length <= col) row.push(null);
    row[col] = value;
    rows[i] = row;
    setSheet({ ...sheet, rows });
    setRid(newRequestId()); // different rows are a different request
  }

  const mappedReady = mapping !== null && REQUIRED_FIELDS.every((f) => mapping[f] !== null);
  const canGo = (n: Step) => n === 1 || (n === 2 && sheet !== null) || (n === 3 && sheet !== null && mappedReady);

  function downloadProblems() {
    if (!sheet) return;
    const csv = toCsv([
      [say("Row", "সারি"), ...sheet.headers, say("Problems", "সমস্যা")],
      ...problems.map((r) => [r.rowNo, ...sheet.headers.map((_, i) => r.raw[i] ?? ""), r.problems.join(" ")]),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = say(`${sheet.fileName.replace(/\.[^.]+$/, "")}-problems.csv`, `${sheet.fileName.replace(/\.[^.]+$/, "")}-সমস্যা.csv`);
    a.click();
    URL.revokeObjectURL(url);
  }

  function commit() {
    if (!sheet || !sum || toSend.length === 0) return;
    const msg =
      say(`${bnNumber(toSend.length)} ${plural(bnNumber(toSend.length), "row", "rows")} will be imported: ${bnNumber(sum.new)} new, ${bnNumber(sum.update)} changed, ${bnNumber(sum.same)} the same.`, `${bnNumber(toSend.length)}টি সারি ইমপোর্ট হবে: নতুন ${bnNumber(sum.new)}, বদল ${bnNumber(sum.update)}, একই ${bnNumber(sum.same)}।`) +
      (sum.dueCount ? say(` Dues of ${taka(sum.dueTotal)} in all will be set for ${bnNumber(sum.dueCount)} ${plural(bnNumber(sum.dueCount), "student", "students")}.`, ` ${bnNumber(sum.dueCount)} জনের মোট ${taka(sum.dueTotal)} বাকি বসবে।`) : "") +
      (sum.paidCount ? say(` ${taka(sum.paidTotal)} in all will be set as paid before for ${bnNumber(sum.paidCount)} ${plural(bnNumber(sum.paidCount), "student", "students")}.`, ` ${bnNumber(sum.paidCount)} জনের মোট ${taka(sum.paidTotal)} আগের জমা হিসেবে বসবে।`) : "") +
      (sum.problem ? say(` ${bnNumber(sum.problem)} ${plural(bnNumber(sum.problem), "row", "rows")} with problems will be left out.`, ` সমস্যার ${bnNumber(sum.problem)}টি সারি বাদ যাবে।`) : "") +
      say(" Are you sure?", " নিশ্চিত?");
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
        setResult({ ok: false, message: say("The server did not answer. Press \"Import\" again without changing anything: if it was done, it will not be done twice.", 'সার্ভারের উত্তর আসেনি। কিছু না বদলে আবার "ইমপোর্ট করুন" চাপুন: আগেরটা হয়ে থাকলে দুবার হবে না।') });
      }
    });
  }

  if (result?.ok) {
    return (
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">{say("Import finished", "ইমপোর্ট শেষ")}</h2>
        <SuccessNotice>
          {say(`${bnNumber(result.created)} new, ${bnNumber(result.updated)} changed, ${bnNumber(result.unchanged)} the same.${result.openingCount
            ? ` Dues of ${taka(result.openingTotal)} in all have been set for ${bnNumber(result.openingCount)} ${plural(bnNumber(result.openingCount), "student", "students")} in the instalment "পূর্বের হিসাব" (due today).`
            : ""}${result.plansGiven ? ` The fee plan has been given to ${bnNumber(result.plansGiven)} ${plural(bnNumber(result.plansGiven), "student", "students")}.` : ""}${result.paidCount ? ` ${taka(result.paidTotal)} in all has been set as paid before for ${bnNumber(result.paidCount)} ${plural(bnNumber(result.paidCount), "student", "students")}.` : ""}${result.skipped ? ` ${bnNumber(result.skipped)} ${plural(bnNumber(result.skipped), "row", "rows")} with problems left out.` : ""}`, `নতুন ${bnNumber(result.created)} জন, বদলানো ${bnNumber(result.updated)} জন, একই ${bnNumber(result.unchanged)} জন।${result.openingCount
            ? ` ${bnNumber(result.openingCount)} জনের মোট ${taka(result.openingTotal)} বাকি "পূর্বের হিসাব" কিস্তিতে বসেছে (শেষ তারিখ আজ)।`
            : ""}${result.plansGiven ? ` ${bnNumber(result.plansGiven)} জনকে ফি প্ল্যান দেওয়া হয়েছে।` : ""}${result.paidCount ? ` ${bnNumber(result.paidCount)} জনের মোট ${taka(result.paidTotal)} আগের জমা হিসেবে বসেছে।` : ""}${result.skipped ? ` সমস্যার ${bnNumber(result.skipped)}টি সারি বাদ গেছে।` : ""}`)}
        </SuccessNotice>
        <div className="flex flex-wrap gap-2">
          {problems.length ? (
            <button type="button" onClick={downloadProblems} className={btn.secondary}>
              {say("Get the rows left out as CSV", "বাদ পড়া সারিগুলো CSV-তে নামান")}
            </button>
          ) : null}
          <Link href="/students" className={btn.secondary}>
            {say("See the students", "স্টুডেন্টদের দেখুন")}
          </Link>
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              setSheet(null);
              setMapping(null);
              setResult(null);
              setStep(1);
              setRid(newRequestId());
            }}
          >
            {say("Another file", "আরেকটি ফাইল")}
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Stepper step={step} can={canGo} go={setStep} />
      {step === 1 ? (
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">{say("1 · File", "১ · ফাইল")}</h2>
          <input
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="text-sm file:mr-3 file:h-10 file:rounded-lg file:border file:border-field file:bg-card file:px-4 file:text-[15px]"
          />
          <p className="text-[13px] text-muted">
            {say(".xlsx or .csv. The first row of the first sheet must have the column names. The file is read in your browser; nothing is sent until you press Import.", ".xlsx বা .csv। প্রথম sheet-এর প্রথম সারিতে কলামের নাম থাকবে। ফাইল আপনার ব্রাউজারেই পড়া হয়; ইমপোর্ট না চাপা পর্যন্ত কিছুই পাঠানো হয় না।")}
          </p>
          {readError ? <Notice tone="bad">{readError}</Notice> : null}
          {sheet ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                {say(`${sheet.fileName} · ${bnNumber(sheet.rows.length)} ${plural(bnNumber(sheet.rows.length), "row", "rows")} read`, `${sheet.fileName} · ${bnNumber(sheet.rows.length)}টি সারি পড়া হয়েছে`)}
              </p>
              <button type="button" className={btn.primary} onClick={() => setStep(2)}>
                {say("Next step →", "পরের ধাপ →")}
              </button>
            </div>
          ) : null}
        </Card>
      ) : null}

      {step === 2 && sheet && mapping ? (
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">{say("2 · Match the columns", "২ · কলাম মেলানো")}</h2>
          <p className="text-[13px] text-muted">
            {say("They are matched by name; change any that are wrong. The ID and name are needed. Without a column for dues, total fee − paid is used.", "নাম দেখে নিজে থেকেই মেলানো হয়েছে; ভুল হলে বদলান। ID আর নাম লাগবেই। বাকির কলাম না থাকলে মোট ফি − জমা ধরা হবে।")}
          </p>
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {IMPORT_FIELDS.map((f) => {
              const col = mapping[f];
              const sample = col === null ? "" : cellText(sheet.rows.find((r) => cellText(r[col]) !== "")?.[col]);
              // With a plan, what was paid goes off its instalments and the dues are worked out.
              const byPlan = mapping.fee_plan !== null && mapping.paid !== null;
              const disabled = mapping.fee_plan === null ? (f === "total_fee" || f === "paid") && mapping.opening_due !== null : f === "opening_due" && byPlan;
              return (
                <label key={f} className="grid grid-cols-[140px_1fr] items-center gap-2 text-sm">
                  <span className={disabled ? "text-muted" : "font-medium"}>
                    {FIELD_LABELS[f]}
                    {REQUIRED_FIELDS.includes(f) ? " *" : ""}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <select
                      value={col ?? ""}
                      disabled={disabled}
                      onChange={(e) => setField(f, e.target.value)}
                      className={`${inputClass} h-9`}
                    >
                      <option value="">{say("— None —", "— নেই —")}</option>
                      {sheet.headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || say(`Column ${i + 1}`, `কলাম ${i + 1}`)}
                        </option>
                      ))}
                    </select>
                    {sample ? <span className="truncate text-[12px] text-muted">{say(`For example: ${sample}`, `যেমন: ${sample}`)}</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
          {REQUIRED_FIELDS.some((f) => mapping[f] === null) ? <Notice tone="warn">{say("Choose the columns for the student ID and name.", "স্টুডেন্ট ID আর নামের কলাম বাছুন।")}</Notice> : null}
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={btn.secondary} onClick={() => setStep(1)}>
              {say("← Change the file", "← ফাইল বদলান")}
            </button>
            <button type="button" className={btn.primary} disabled={!mappedReady} onClick={() => setStep(3)}>
              {say("Check →", "যাচাই করুন →")}
            </button>
          </div>
        </Card>
      ) : null}

      {step === 3 && sheet && mapping && preview && sum ? (
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-semibold">{say("3 · Check", "৩ · যাচাই")}</h2>
          <p className="text-[13px] text-muted">
            {say("Nothing is in the database yet. Press \"Correct\" on a red row to fix it here; rows that stay wrong are left out.", "এখনো কিছুই ডাটাবেসে যায়নি। লাল সারিতে \"ঠিক করুন\" চেপে এখানেই ভুল শুধরে নিন; যা ঠিক হবে না, সেই সারি বাদ যাবে।")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: say("New", "নতুন"), value: bnNumber(sum.new), cls: "text-ok" },
              { label: say("Will change", "বদলাবে"), value: bnNumber(sum.update), cls: "text-accent" },
              { label: say("The same as before", "একই আছে"), value: bnNumber(sum.same), cls: "" },
              { label: say("Problems (left out)", "সমস্যা (বাদ)"), value: bnNumber(sum.problem), cls: "text-bad" },
              { label: say(`Dues to set (${bnNumber(sum.dueCount)} ${plural(bnNumber(sum.dueCount), "student", "students")})`, `বাকি বসবে (${bnNumber(sum.dueCount)} জন)`), value: taka(sum.dueTotal), cls: "" },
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
                {say("Get the rows with problems as CSV", "সমস্যার সারিগুলো CSV-তে নামান")}
              </button>
            ) : null}
          </div>
          <div className="max-h-[480px] overflow-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:sticky [&_th]:top-0 [&_th]:border-b [&_th]:border-line [&_th]:bg-page [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-[13px] [&_th]:text-muted">
              <thead>
                <tr>
                  <th>{say("Row", "সারি")}</th>
                  <th>{say("ID · Name", "ID · নাম")}</th>
                  <th>{say("Course › Batch", "কোর্স › ব্যাচ")}</th>
                  {mapping.fee_plan !== null && mapping.paid !== null ? <th className="text-right!">{say("Paid before", "আগের জমা")}</th> : null}
                  <th className="text-right!">{say("Dues to set", "বাকি বসবে")}</th>
                  <th>{say("Result", "ফল")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 500).map((r) => (
                  <Fragment key={r.rowNo}>
                    <tr className={r.status === "problem" ? "bg-bad-soft/60" : undefined}>
                      <td className={r.status === "problem" ? "shadow-[inset_4px_0_0_var(--color-bad)]" : undefined}>{r.rowNo}</td>
                      <td>
                        <span className="font-mono text-[13px]">{r.code || "—"}</span> · {r.name || "—"}
                      </td>
                      <td>
                        {r.course || "—"}
                        {r.batch ? ` › ${r.batch}` : ""}
                      </td>
                      {mapping.fee_plan !== null && mapping.paid !== null ? <td className="text-right whitespace-nowrap">{r.paid !== null ? taka(r.paid) : "—"}</td> : null}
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
                        {r.status === "problem" ? (
                          <button
                            type="button"
                            className={`${btn.link} mt-1 text-[13px]`}
                            aria-expanded={editing === r.rowNo}
                            onClick={() => setEditing(editing === r.rowNo ? null : r.rowNo)}
                          >
                            {editing === r.rowNo ? say("Close", "বন্ধ করুন") : say("Correct", "ঠিক করুন")}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                    {editing === r.rowNo ? (
                      <tr className="bg-page">
                        <td colSpan={6}>
                          <div className="grid gap-2 py-1 sm:grid-cols-2 lg:grid-cols-3">
                            {IMPORT_FIELDS.filter((f) => mapping[f] !== null).map((f) => {
                              const col = mapping[f]!;
                              return (
                                <label key={f} className="flex flex-col gap-1 text-[13px] text-muted">
                                  {FIELD_LABELS[f]}
                                  <input
                                    defaultValue={r.raw[col] ?? ""}
                                    list={f === "course" ? "import-courses" : f === "batch" ? "import-batches" : f === "fee_plan" ? "import-plans" : undefined}
                                    onBlur={(e) => {
                                      if (e.target.value !== (r.raw[col] ?? "")) setCell(r.rowNo, col, e.target.value);
                                    }}
                                    className={`${inputClass} h-9 text-ink`}
                                  />
                                </label>
                              );
                            })}
                          </div>
                          <p className="text-[12px] text-muted">
                            {say("It is checked again when you leave the box. Once correct, the row leaves \"Problems\".", "ঘর থেকে বের হলেই আবার যাচাই হবে। ঠিক হয়ে গেলে সারিটি \"সমস্যা\" ভাগ থেকে সরে যাবে।")}
                          </p>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-muted">
                      {say("There are no rows in this part.", "এই ভাগে কোনো সারি নেই।")}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {shown.length > 500 ? <p className="text-[13px] text-muted">{say("The first 500 are shown.", "প্রথম ৫০০টি দেখানো হচ্ছে।")}</p> : null}
          <datalist id="import-courses">
            {courses.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          <datalist id="import-batches">
            {batches.map((b) => (
              <option key={b.id} value={b.name} />
            ))}
          </datalist>
          <datalist id="import-plans">
            {[...new Set(plans.map((p) => p.name))].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {result && !result.ok ? <Notice tone="bad">{result.message}</Notice> : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btn.secondary} onClick={() => setStep(2)}>
              {say("← Columns", "← কলাম")}
            </button>
            <button type="button" onClick={commit} disabled={pending || toSend.length === 0} className={btn.primary}>
              {pending ? say("Importing…", "ইমপোর্ট হচ্ছে…") : say(`Import ${bnNumber(toSend.length)} ${plural(bnNumber(toSend.length), "row", "rows")}`, `${bnNumber(toSend.length)}টি সারি ইমপোর্ট করুন`)}
            </button>
            <span className="text-sm text-muted">{say("Everything is done at once, or nothing is. Giving the same file twice does not set dues twice.", "একবারে সব হয়, না হলে কিছুই হয় না। একই ফাইল দুবার দিলেও বাকি দুবার বসবে না।")}</span>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
