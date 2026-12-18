import { describe, expect, it } from "vitest";
import { DOCK_MAX, currentItem, dockCookie, dockFrom, navFor, togglePin } from "@/lib/nav-items";

const all = navFor("super_admin").flatMap((g) => g.items);
const cashier = navFor("cashier").flatMap((g) => g.items);
const hrefs = (items: { href: string }[]) => items.map((i) => i.href);

describe("dock", () => {
  it("starts with the everyday pages", () => {
    expect(hrefs(dockFrom(undefined, all))).toEqual(["/", "/counter", "/students", "/receipts", "/approvals", "/reports"]);
  });

  it("keeps only pages the role sees, once each, in the saved order", () => {
    expect(hrefs(dockFrom("/settings,/counter,/counter,/nowhere,/", cashier))).toEqual(["/counter", "/"]);
    expect(hrefs(dockFrom("/settings,/counter", all))).toEqual(["/settings", "/counter"]);
  });

  it("an empty cookie means an empty dock, not the default", () => {
    expect(dockFrom("", all)).toEqual([]);
  });

  it("round-trips through the cookie and stops at the limit", () => {
    const many = hrefs(all);
    expect(hrefs(dockFrom(dockCookie(many), all))).toHaveLength(DOCK_MAX);
    expect(hrefs(dockFrom(dockCookie(["/fees", "/bank"]), all))).toEqual(["/fees", "/bank"]);
  });

  it("pins to the end, unpins, and pins nothing past the limit", () => {
    expect(togglePin(["/"], "/fees")).toEqual(["/", "/fees"]);
    expect(togglePin(["/", "/fees"], "/")).toEqual(["/fees"]);
    const full = hrefs(all).slice(0, DOCK_MAX);
    expect(togglePin(full, "/settings")).toEqual(full);
  });

  it("finds the page you are on, deepest match first", () => {
    expect(currentItem("/", all)?.href).toBe("/");
    expect(currentItem("/students/12/edit", all)?.href).toBe("/students");
    expect(currentItem("/receipt-designer/3", all)?.href).toBe("/receipt-designer");
    expect(currentItem("/account/password", all)).toBeUndefined();
  });
});
