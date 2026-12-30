import { describe, expect, it } from "vitest";
import { allRows, rowsFor } from "@/lib/all-rows";

// A table that, like the database, never gives more than 1,000 rows at once.
const table = (n: number) => async (from: number, to: number) => ({
  data: Array.from({ length: n }, (_, i) => i).slice(from, Math.min(to + 1, from + 1000)),
  error: null,
});

describe("allRows", () => {
  it("reads past the first thousand", async () => {
    for (const n of [0, 999, 1000, 1001, 2500]) expect(await allRows(table(n))).toEqual(Array.from({ length: n }, (_, i) => i));
  });
  it("stops at the most asked for", async () => {
    expect(await allRows(table(2500), 1500)).toHaveLength(1500);
    expect(await allRows(table(2500), 100)).toHaveLength(100);
  });
  it("throws what the database says", async () => {
    await expect(allRows(async () => ({ data: null, error: { message: "no" } }))).rejects.toThrow("no");
  });
});

describe("rowsFor", () => {
  it("asks for a hundred ids at a time and keeps every row", async () => {
    const asked: number[] = [];
    const rows = await rowsFor(Array.from({ length: 250 }, (_, i) => String(i)), async (ids, from, to) => {
      if (from === 0) asked.push(ids.length);
      return { data: ids.flatMap((id) => Array(12).fill(id)).slice(from, to + 1), error: null };
    });
    expect(asked).toEqual([100, 100, 50]);
    expect(rows).toHaveLength(3000);
  });
  it("asks nothing for no ids", async () => {
    expect(await rowsFor([], async () => Promise.reject(new Error("asked")))).toEqual([]);
  });
});
