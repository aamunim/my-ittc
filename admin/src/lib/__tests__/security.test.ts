import { describe, expect, it } from "vitest";
import { authTime, clientIp, deviceName, ipInList, isStepUpError, mfaIsFresh, mfaTime } from "@/lib/security";

describe("security helpers", () => {
  const claims = { amr: [{ method: "password", timestamp: 1000 }, { method: "totp", timestamp: 1100 }] };

  it("reads sign-in and code times from the token", () => {
    expect(authTime(claims)).toBe(1000);
    expect(mfaTime(claims)).toBe(1100);
    expect(mfaTime({ amr: [{ method: "password", timestamp: 5 }] })).toBeNull();
    expect(authTime({})).toBeNull();
  });

  it("a code is fresh for four minutes", () => {
    expect(mfaIsFresh(claims, 1100 + 200)).toBe(true);
    expect(mfaIsFresh(claims, 1100 + 300)).toBe(false);
    expect(mfaIsFresh({}, 0)).toBe(false);
  });

  it("knows the step-up error", () => {
    expect(isStepUpError("step_up_required")).toBe(true);
    expect(isStepUpError("permission denied")).toBe(false);
    expect(isStepUpError(undefined)).toBe(false);
  });

  it("takes the visitor's address from the host's headers", () => {
    const h = (m: Record<string, string>) => (n: string) => m[n] ?? null;
    expect(clientIp(h({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "1.1.1.1" }))).toBe("203.0.113.5");
    expect(clientIp(h({ "x-forwarded-for": " 198.51.100.7 , 10.0.0.1" }))).toBe("198.51.100.7");
    expect(clientIp(h({}))).toBeNull();
  });

  it("matches addresses and ranges", () => {
    expect(ipInList("203.0.113.10", "203.0.113.10")).toBe(true);
    expect(ipInList("203.0.113.10", "198.51.100.1, 203.0.113.0/28")).toBe(true);
    expect(ipInList("203.0.113.20", "203.0.113.0/28")).toBe(false);
    expect(ipInList("203.0.113.10", "203.0.113.10/32")).toBe(true);
    expect(ipInList("2001:db8::1", "2001:DB8::1/128")).toBe(true);
    expect(ipInList(null, "203.0.113.10")).toBe(false);
    expect(ipInList("203.0.113.10", undefined)).toBe(false);
    expect(ipInList("203.0.113.10", "0.0.0.0/0")).toBe(true);
  });

  it("names a device", () => {
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36")).toBe("Chrome · Windows");
    expect(deviceName("Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/120 Mobile Safari/537.36")).toBe("Chrome · Android");
    expect(deviceName(null)).toBe("অজানা");
  });
});
