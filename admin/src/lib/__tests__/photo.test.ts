import { describe, expect, it } from "vitest";
import { codeFromFileName, cropBox, isJpeg } from "../photo";

describe("photo helpers", () => {
  it("reads the student ID from a file name", () => {
    expect(codeFromFileName("ITTC-27-0001.jpg")).toBe("ITTC-27-0001");
    expect(codeFromFileName("photos/ITTC-27-0002.JPEG")).toBe("ITTC-27-0002");
    expect(codeFromFileName("A.B.png")).toBe("A.B");
  });

  it("knows a JPEG by its first bytes", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });

  it("keeps a 5:6 box that fits, centred unless moved", () => {
    const wide = cropBox(1200, 600);
    expect(wide.h).toBe(1);
    expect(wide.w * 1200 / (wide.h * 600)).toBeCloseTo(5 / 6);
    expect(wide.x).toBeCloseTo((1 - wide.w) / 2);
    const tall = cropBox(500, 1000);
    expect(tall.w).toBe(1);
    expect(tall.y).toBeCloseTo((1 - tall.h) / 2);
    const moved = cropBox(1200, 600, 2, 1, -1);
    expect(moved.x + moved.w).toBeCloseTo(1);
    expect(moved.y).toBeCloseTo(0);
  });
});
