"use client";

import { useState } from "react";
import { matchStudentCodes, uploadStudentPhoto, type CodeMatch } from "@/app/(admin)/students/photo-actions";
import { Card, Notice, Table, btn } from "@/components/ui";
import { bnNumber } from "@/lib/format";
import { codeFromFileName, cropBox } from "@/lib/photo";
import { cropToJpeg, loadImage, releaseImage } from "@/lib/photo-canvas";
import { plural, say } from "@/lib/say";

const MAX_FILES = 500;

type Row = {
  file: File;
  code: string;
  student: CodeMatch | null;
  duplicate: boolean;
  result: "waiting" | "working" | "done" | "failed";
  error?: string;
};

export function BulkPhotos() {
  const [rows, setRows] = useState<Row[]>([]);
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/"));
    e.target.value = "";
    setMessage(files.length > MAX_FILES ? say(`Up to ${bnNumber(MAX_FILES)} at a time. The first ${bnNumber(MAX_FILES)} were taken.`, `একবারে ${bnNumber(MAX_FILES)}টা পর্যন্ত। প্রথম ${bnNumber(MAX_FILES)}টা নেওয়া হলো।`) : null);
    const chosen = files.slice(0, MAX_FILES);
    if (chosen.length === 0) {
      setRows([]);
      return;
    }
    setChecking(true);
    try {
      const codes = chosen.map((f) => codeFromFileName(f.name));
      const matches = await matchStudentCodes(codes);
      const byCode = new Map(matches.map((m) => [m.code, m]));
      const seen = new Set<string>();
      setRows(
        chosen.map((file, i) => {
          const code = codes[i];
          const key = code.toUpperCase();
          const duplicate = seen.has(key);
          seen.add(key);
          return { file, code, student: byCode.get(key) ?? null, duplicate, result: "waiting" };
        }),
      );
    } catch {
      setMessage(say("The list could not be matched. Please try again.", "তালিকা মেলানো গেল না। আবার চেষ্টা করুন।"));
    } finally {
      setChecking(false);
    }
  }

  const ready = rows.filter((r) => r.student && !r.duplicate && r.result !== "done");

  async function uploadAll() {
    setRunning(true);
    const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.student || r.duplicate || r.result === "done") continue;
      update(i, { result: "working" });
      try {
        const img = await loadImage(r.file);
        let blob: Blob;
        try {
          blob = await cropToJpeg(img, cropBox(img.naturalWidth, img.naturalHeight));
        } finally {
          releaseImage(img);
        }
        const fd = new FormData();
        fd.set("student_id", r.student.id);
        fd.set("photo", blob, "photo.jpg");
        const res = await uploadStudentPhoto(fd);
        update(i, res.ok ? { result: "done" } : { result: "failed", error: res.message });
      } catch {
        update(i, { result: "failed", error: say("The photo could not be opened.", "ছবিটা খোলা গেল না।") });
      }
    }
    setRunning(false);
  }

  const done = rows.filter((r) => r.result === "done").length;
  const failed = rows.filter((r) => r.result === "failed").length;

  return (
    <>
      <Card className="grid gap-3 p-5">
        <label className="grid cursor-pointer justify-items-center gap-1 rounded-lg border-2 border-dashed border-field p-6 text-center hover:bg-page">
          <span className="text-[15px]">{say("Choose the photos (many at once)", "ছবিগুলো বাছুন (একসাথে অনেকগুলো)")}</span>
          <span className="text-[13px] text-muted">{say("JPG or PNG. Each one is cut to passport shape from its middle.", "JPG বা PNG। প্রতিটা ছবির মাঝখান থেকে পাসপোর্ট মাপে কেটে নেওয়া হবে।")}</span>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={picked} disabled={running} />
        </label>
        {checking ? <p className="text-muted">{say("Matching…", "মেলানো হচ্ছে…")}</p> : null}
        {message ? <Notice tone="warn">{message}</Notice> : null}
      </Card>

      {rows.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btn.primary} onClick={uploadAll} disabled={running || ready.length === 0}>
              {running ? say("Uploading…", "আপলোড হচ্ছে…") : say(`Upload ${bnNumber(ready.length)} ${plural(bnNumber(ready.length), "photo", "photos")}`, `${bnNumber(ready.length)}টা ছবি আপলোড করুন`)}
            </button>
            {done || failed ? (
              <span className="text-[14px] text-muted">
                {say(`${bnNumber(done)} done${failed ? ` · ${bnNumber(failed)} failed` : ""}`, `হয়েছে ${bnNumber(done)}টা${failed ? ` · হয়নি ${bnNumber(failed)}টা` : ""}`)}
              </span>
            ) : null}
          </div>
          <Table>
            <thead>
              <tr>
                <th scope="col">{say("File", "ফাইল")}</th>
                <th scope="col">{say("Student", "স্টুডেন্ট")}</th>
                <th scope="col">{say("Status", "অবস্থা")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="font-mono text-[13px]">{r.file.name}</td>
                  <td>{r.student ? r.student.name : "—"}</td>
                  <td className="text-[14px]">
                    <RowStatus row={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      ) : null}
    </>
  );
}

function RowStatus({ row }: { row: Row }) {
  if (row.result === "done") return <span className="text-ok">{say("Uploaded", "আপলোড হয়েছে")}</span>;
  if (row.result === "working") return <span className="text-muted">{say("Working…", "চলছে…")}</span>;
  if (row.result === "failed") return <span className="text-bad">{row.error ?? say("Failed", "হয়নি")}</span>;
  if (!row.student) return <span className="text-bad">{say("Nobody has this student ID; it will be left out", "এই Student ID-র কেউ নেই, বাদ যাবে")}</span>;
  if (row.duplicate) return <span className="text-bad">{say("The same ID came before; it will be left out", "একই ID আগে আছে, বাদ যাবে")}</span>;
  if (row.student.hasPhoto) return <span className="text-warn">{say("Will replace the present photo", "আগের ছবি বদলাবে")}</span>;
  return <span className="text-ok">{say("New", "নতুন")}</span>;
}
