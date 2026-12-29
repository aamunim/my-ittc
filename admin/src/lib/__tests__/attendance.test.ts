import { describe, expect, it } from "vitest";
import { deviceAddress, deviceKey, parsePrincipal, principalAuthEmail } from "../attendance";

const random = (n: number) => new Uint8Array(n).fill(171);
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("staff attendance set-up", () => {
  it("gives the device its address box by box, as attendance-in reads it", () => {
    const a = deviceAddress("https://example.supabase.co", deviceKey(random));
    expect(a).toEqual({ host: "example.supabase.co", port: "443", protocol: "HTTPS", path: `/functions/v1/attendance-in/${"ab".repeat(16)}` });
    expect(a.path).toMatch(/\/attendance-in\/([a-z0-9]{32})$/);
  });
  it("makes an account address the database accepts", () => {
    expect(principalAuthEmail(random)).toMatch(/^p-[0-9a-f]{24}@principal\.invalid$/);
  });
  it("checks the principal's details", () => {
    expect(parsePrincipal(form({ name: " Test  Principal ", email: " P@Example.com " }))).toEqual({ name: "Test Principal", email: "p@example.com" });
    expect(parsePrincipal(form({ name: "", email: "p@example.com" }))).toHaveProperty("message");
    expect(parsePrincipal(form({ name: "P", email: "nope" }))).toHaveProperty("message");
  });
});
