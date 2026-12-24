import { describe, expect, it } from "vitest";
import { appVersion } from "../app-version";

describe("appVersion", () => {
  it("takes the number, in Bangla digits too", () => {
    expect(appVersion(" 1571 ")).toBe(1571);
    expect(appVersion("১৫৭১")).toBe(1571);
    expect(appVersion("1")).toBe(1);
  });
  it("takes nothing that could shut everyone out", () => {
    for (const x of ["", "0", "0.4.0", "0.4.0 (1571)", "-5", "157100", "1e4"]) expect(appVersion(x)).toBeNull();
  });
});
