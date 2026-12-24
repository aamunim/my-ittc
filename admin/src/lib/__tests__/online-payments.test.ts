import { describe, expect, it } from "vitest";
import { applyOnlineFilters, needsAttention, onlineHref, onlineSearchFilter, readOnlineParams, standing } from "@/lib/online-payments";

const ID = "11111111-2222-3333-4444-555555555555";

describe("online payments", () => {
  it("reads only known filters", () => {
    expect(readOnlineParams({ q: " x ", from: "2026-12-10", to: "2026-12-01", state: "constructor", gateway: "moneybag", page: "-2" })).toEqual({
      q: "x", from: "2026-12-01", to: "2026-12-10", state: "", gateway: "moneybag", page: 1,
    });
  });

  it("writes links that go back to page 1 when a filter changes", () => {
    const p = readOnlineParams({ q: "a b", state: "paid", page: "3" });
    expect(onlineHref(p, { page: 4 })).toBe("/online-payments?q=a+b&state=paid&page=4");
    expect(onlineHref(p, { state: "" })).toBe("/online-payments?q=a+b");
    expect(onlineHref(readOnlineParams({}))).toBe("/online-payments");
  });

  it("searches IDs and students, and never lets text add a condition", () => {
    expect(onlineSearchFilter("ITTC", [])).toBeNull(); // it would match every payment
    const f = onlineSearchFilter("ITTC0A,status.eq.paid)", [ID, "x)"])!;
    expect(f.split(",")).toHaveLength(6);
    expect(f).toContain("tran_id.ilike.*ITTC0Astatuseqpaid*");
    expect(f).toContain(`student_id.in.(${ID})`);
  });

  it("shows a mismatch before the status, until it is dealt with", () => {
    const o = { status: "started", mismatch_at: "2026-12-01T00:00:00Z", resolved_at: null } as const;
    expect(needsAttention(o)).toBe(true);
    expect(standing(o)).toEqual({ label: "টাকার অঙ্ক মেলেনি", tone: "bad" });
    expect(standing({ ...o, resolved_at: "2026-12-02T00:00:00Z" }).label).toBe("অমিল, মেটানো হয়েছে");
    expect(standing({ status: "paid" }).tone).toBe("ok");
    expect(standing({ status: "started" }).label).toBe("নিশ্চিত হয়নি");
  });

  it("filters by state and Dhaka day", () => {
    const calls: string[] = [];
    const q: unknown = new Proxy({}, { get: (_, m) => (...a: unknown[]) => (calls.push(`${String(m)} ${a.join(" ")}`), q) });
    applyOnlineFilters(q, readOnlineParams({ state: "waiting", from: "2026-12-01", to: "2026-12-01" }), null);
    expect(calls).toEqual(["gte created_at 2026-12-01T00:00:00+06:00", "lt created_at 2026-12-02T00:00:00+06:00", "eq status started", "is mismatch_at "]);
  });
});
