import { readFileSync, readdirSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import { type AuditRow, auditGroupOf, changes, describe, nextDay, readAuditFilters } from "@/lib/audit";

const names = {
  staff: new Map([["s1", "Staff One"]]),
  courses: new Map([["c1", "Course A"], ["c2", "Course B"]]),
  batches: new Map<string, string>(),
};
const row = (r: Partial<AuditRow>): AuditRow => ({ id: 1, at: "", actor: null, action: "UPDATE", table_name: "students", row_id: "r1", old_data: null, new_data: null, ...r });

group("changes", () => {
  it("lists only changed, readable fields", () => {
    const c = changes(
      { id: "x", full_name: "A", phone: "01700000000", course_id: "c1", updated_at: "1", active: true },
      { id: "x", full_name: "A", phone: "01800000000", course_id: "c2", updated_at: "2", active: false },
      names,
    );
    expect(c).toEqual([
      { field: "phone", label: "ফোন", old: "01700000000", new: "01800000000" },
      { field: "course_id", label: "কোর্স", old: "Course A", new: "Course B" },
      { field: "active", label: "চালু", old: "হ্যাঁ", new: "না" },
    ]);
  });
  it("money, staff and bulky fields", () => {
    const c = changes(
      { discount_approval_threshold: 2000, institution_logo: "data:a", cancelled_by: null },
      { discount_approval_threshold: 3000, institution_logo: "data:b", cancelled_by: "s1" },
      names,
    );
    expect(c.map((x) => [x.label, x.old, x.new])).toEqual([
      ["অনুমোদনের সীমা", "৳২,০০০", "৳৩,০০০"],
      ["লোগো", null, "বদলেছে"],
      ["বাতিল করেছেন", null, "Staff One"],
    ]);
  });
});

group("describe", () => {
  it("names the row and links to it", () => {
    const l = describe(row({ new_data: { student_code: "T-1", full_name: "Test" }, old_data: { student_code: "T-1", full_name: "Old" } }), names);
    expect(l.title).toBe("ছাত্র T-1 (Test)");
    expect(l.link).toBe("/students/r1");
    expect(describe(row({ table_name: "receipts", old_data: { receipt_no: "R-1" }, new_data: { receipt_no: "R-1", cancelled_at: "t" } }), names).title).toBe(
      "রসিদ R-1 বাতিল হয়েছে",
    );
    expect(describe(row({ table_name: "approvals", action: "INSERT", new_data: { kind: "discount", amount: 3000, student_id: "s" } }), names)).toMatchObject({
      title: "অনুমোদন: ডিসকাউন্ট ৳৩,০০০",
      link: "/students/s",
    });
  });

  it("names account security work on a staff member", () => {
    const l = describe(row({ table_name: "staff", action: "SECURITY", new_data: { full_name: "স্টাফ ক", event: "password_set" } }), names);
    expect(l).toEqual({ title: "স্টাফ: স্টাফ ক · নতুন পাসওয়ার্ড বসানো হয়েছে", link: null, changes: [] });
  });
});

group("logo", () => {
  it("shows a logo change from the view's flag", () => {
    const l = describe(row({ table_name: "app_settings", old_data: { receipt_prefix: "A" }, new_data: { receipt_prefix: "A" }, logo_changed: true }), names);
    expect(l.changes).toEqual([{ field: "institution_logo", label: "লোগো", old: null, new: "বদলেছে", bulky: true }]);
  });
});

group("filters", () => {
  it("keeps only valid values", () => {
    const f = readAuditFilters({ from: "2026-12-01", to: "bad", actor: "system", group: "staff", action: "DROP", page: "0", student: "x" }, "2026-12-16");
    expect(f).toEqual({ from: "2026-12-01", to: "", actor: "system", group: "staff", action: "", student: "", receipt: "", page: 1 });
    // A day that is in no calendar.
    expect(readAuditFilters({ from: "2026-02-31" }, "2026-12-16").from).toBe("");
    expect(readAuditFilters({ group: "toString" }, "2026-12-16").group).toBe("");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
  });
});

group("app sign-in", () => {
  it("reads as what happened, never a password", () => {
    const l = describe(row({ action: "APP_LOGIN", new_data: { student_code: "T-1", full_name: "Test", event: "password_set" } }), names);
    expect(l.title).toBe("ছাত্র T-1 (Test) · অফিস থেকে পাসওয়ার্ড দেওয়া হয়েছে");
    expect(l.link).toBe("/students/r1");
    expect(l.changes).toEqual([]);
  });
});

group("names", () => {
  const dir = "../supabase/migrations/";
  const sql = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("\n");
  const tables = [...new Set([...sql.matchAll(/ on public\.(\w+)\s+for each row execute function public\.audit_trigger/g)].map((m) => m[1]))];
  const types = readFileSync("src/lib/database.types.ts", "utf8");

  it("has a name and a filter for every table in the log, and a name for each of its fields", () => {
    expect(tables.length).toBeGreaterThan(20);
    const raw: string[] = [];
    for (const t of tables) {
      if (!auditGroupOf(t)) raw.push(t);
      if (describe(row({ table_name: t }), names).title.includes(t)) raw.push(t);
      const fields = types.match(new RegExp(`\\n      ${t}: \\{\\s+Row: \\{([^}]*)\\}`))?.[1] ?? "";
      const all = Object.fromEntries([...fields.matchAll(/(\w+):/g)].map((m) => [m[1], "x"]));
      expect(Object.keys(all), t).not.toEqual([]);
      raw.push(...changes(null, all, names).filter((c) => c.label === c.field).map((c) => `${t}.${c.field}`));
    }
    expect(raw).toEqual([]);
  });
  it("never shows an ID card's secret", () => {
    const l = describe(row({ table_name: "student_cards", action: "INSERT", new_data: { serial: "C-1", token: "secret", student_id: "s" } }), names);
    expect(JSON.stringify(l)).not.toContain("secret");
    expect(l).toMatchObject({ title: "আইডি কার্ড C-1", link: "/students/s" });
  });
});
