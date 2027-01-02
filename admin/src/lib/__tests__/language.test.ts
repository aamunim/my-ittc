import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shortTaka } from "@/lib/dashboard";
import { bnDate, bnDateTime, bnNumber, printed, taka } from "@/lib/format";
import { autoMap } from "@/lib/import";
import { METHOD_NAMES } from "@/lib/labels";
import { timeLabel } from "@/lib/money-safety";
import { instalmentName } from "@/lib/plan-builder";
import { LANGUAGE_COOKIE, headLabel, inBangla, plural, say } from "@/lib/say";

const turn = (language: string) => {
  document.documentElement.dataset.language = language;
};

describe("the panel's language", () => {
  afterEach(() => turn("bn"));

  it("is English in the browser until the page says Bangla", () => {
    turn("");
    expect(inBangla()).toBe(false);
    expect(say("Save", "সেভ করুন")).toBe("Save");
    turn("bn");
    expect(say("Save", "সেভ করুন")).toBe("সেভ করুন");
  });

  it("follows the cookie of the request on the server", () => {
    vi.stubGlobal("window", undefined);
    try {
      const ask = (value?: string) => {
        const store = { type: "request", cookies: new Map(value ? [[LANGUAGE_COOKIE, { value }]] : []) };
        return workUnitAsyncStorage.run(store as never, inBangla);
      };
      expect(ask("bn")).toBe(true);
      expect(ask("en")).toBe(false);
      expect(ask("<x>")).toBe(false);
      expect(ask()).toBe(false);
      expect(inBangla()).toBe(false); // outside a request
    } finally {
      vi.stubGlobal("window", globalThis);
    }
  });

  it("writes numbers, money and dates in that language", () => {
    const at = "2026-12-20T09:05:00Z";
    expect([bnNumber(142000.5), taka(-2000), bnDate("2026-12-20"), timeLabel("08:00"), timeLabel("12:30"), timeLabel("00:05")]).toEqual([
      "১,৪২,০০০.৫", "− ৳২,০০০", "২০ ডিসেম্বর, ২০২৬", "সকাল ৮:০০", "দুপুর ১২:৩০", "রাত ১২:০৫",
    ]);
    turn("en");
    expect([bnNumber(142000.5), taka(-2000), bnDate("2026-12-20"), timeLabel("08:00"), timeLabel("12:30"), timeLabel("00:05")]).toEqual([
      "1,42,000.5", "− ৳2,000", "20 December 2026", "8:00 AM", "12:30 PM", "12:05 AM",
    ]);
    expect(bnDateTime(at)).toBe("20 December 2026, 3:05 PM");
    expect([shortTaka(1250), shortTaka(142000)]).toEqual(["৳1.25K", "৳1.42 lakh"]);
    expect(METHOD_NAMES.bkash).toBe("bKash");
    expect(headLabel({ name_bn: "ল্যাব ফি", name_en: "Lab fee" })).toBe("Lab fee");
    expect([plural(bnNumber(1), "day", "days"), plural(2, "day", "days"), plural(0, "day", "days")]).toEqual(["day", "days", "days"]);
  });

  it("keeps what is printed or saved for receipts in Bangla", () => {
    const bangla = [printed.taka(1500), printed.dateTime("2026-12-20T09:05:00Z"), instalmentName(12)];
    turn("en");
    expect([printed.taka(1500), printed.dateTime("2026-12-20T09:05:00Z"), instalmentName(12)]).toEqual(bangla);
    // A file with Bangla headings is read the same in either language.
    expect(autoMap(["আইডি", "নাম", "মোবাইল", "কোর্স", "বাকি"])).toMatchObject({ student_code: 0, full_name: 1, phone: 2, course: 3, opening_due: 4 });
    expect(bangla[0]).toBe("৳১,৫০০");
    expect(bangla[2]).toBe("কিস্তি ১২");
  });
});

// Every file of the panel: Bangla words may stand only as the second half of a say(), and a say()
// may not run when the file is loaded (it would keep the language of the first visitor).
describe("the panel's texts", () => {
  const src = join(process.cwd(), "src");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/test|database\.types/.test(f));
  // Printed on receipts, ID cards and slips, saved for them, or read from people's files.
  const PRINTED = /receipt-view|receipt-presets|id-card-view|password-slips|bangla-words|design-editor/;
  const ALLOWED: Record<string, RegExp> = {
    // Column headings an Excel file may have.
    "lib/import.ts": /^"[\u0980-\u09ff]+"$/,
    "lib/labels.ts": /নগদ|ব্যাংক|বিকাশ|রকেট|কার্ড|অনলাইন|অন্যান্য/,
    "lib/receipt-template.ts": /কপি|রসিদ|স্বাক্ষর|^"[^"]{1,4}"$/,
    "lib/id-card.ts": /স্টুডেন্ট আইডি কার্ড|কার্ডটি সবসময়|অধ্যক্ষ/,
    "lib/plan-builder.ts": /ভর্তির সময়|কিস্তি/,
    "lib/money-safety.ts": /রাত|সকাল|দুপুর|বিকাল|সন্ধ্যা/,
    "app/(admin)/settings/sms-actions.ts": /MY ITTC: SMS/,
    "app/(admin)/receipts/[id]/page.tsx": /অনলাইন|^"রোল"$/,
    "app/(admin)/settings/institution-form.tsx": /টাকা জমার রসিদ/,
    "components/language-button.tsx": /বাংলা/,
    // English sentences that name a Bangla word people see on paper or in a ledger.
    "app/(admin)/receipts/[id]/receipt-requests.tsx": /marked “বাতিল”/,
    "app/(admin)/receipts/[id]/reissue-form.tsx": /-এর বদলে”/,
    "app/(admin)/fees/heads/head-form.tsx": /such as ল্যাব ফি/,
    "app/(admin)/fees/late-tab.tsx": /imported "পূর্বের হিসাব"/,
    "app/(admin)/fees/plans/[id]/update/update-list.tsx": /audit log will say \\?"প্ল্যান হালনাগাদ/,
    "app/(admin)/import/import-wizard.tsx": /instalment "পূর্বের হিসাব"/,
  };
  const letters = /[\u0985-\u09b9\u09dc-\u09df]/;
  const left: string[] = [];
  const early: string[] = [];

  beforeEach(() => {
    if (left.length || early.length) return;
    for (const f of files) {
      const text = readFileSync(join(src, f), "utf8");
      const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const look = (n: ts.Node, later: boolean) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "say") {
          if (n.arguments[0].getText(sf) === '"="') left.push(`${f}: ${n.getText(sf).slice(0, 80)}`);
          if (!later) early.push(`${f}: ${n.getText(sf).slice(0, 80)}`);
          look(n.arguments[0], later);
          return;
        }
        const words = ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n);
        const t = words ? n.getText(sf) : "";
        if (letters.test(t) && !PRINTED.test(f) && !ALLOWED[f]?.test(t)) left.push(`${f}: ${t.trim().slice(0, 80)}`);
        ts.forEachChild(n, (c) => look(c, later || ts.isFunctionLike(n)));
      };
      look(sf, false);
    }
  });

  it("have an English half everywhere", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(left).toEqual([]);
  });

  it("are chosen when the page is made, not when the file is loaded", () => {
    expect(early).toEqual([]);
  });
});
