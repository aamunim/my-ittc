// The database gives at most 1,000 rows at once, whatever the limit asked for, and says nothing
// when it leaves some out. These read everything, for lists and sums that can grow past that.

export const PAGE_ROWS = 1000;

type Answer<T> = { data: T[] | null; error: { message: string } | null };

/** Every row of a query, page by page, up to max. The query must have an order that never ties. */
export async function allRows<T>(read: (from: number, to: number) => PromiseLike<Answer<T>>, max = Infinity): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < max) {
    const want = Math.min(PAGE_ROWS, max - rows.length);
    const { data, error } = await read(rows.length, rows.length + want - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < want) break;
  }
  return rows;
}

/** Every row for a list of ids, some ids at a time so the address stays short. */
export async function rowsFor<T>(ids: readonly string[], read: (ids: string[], from: number, to: number) => PromiseLike<Answer<T>>): Promise<T[]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) parts.push(ids.slice(i, i + 100));
  return (await Promise.all(parts.map((part) => allRows<T>((from, to) => read(part, from, to))))).flat();
}
