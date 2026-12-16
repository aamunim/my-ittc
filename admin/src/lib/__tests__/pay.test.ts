import { describe, expect, it } from "vitest";
import { type PayInfo, chooseAmount, gatewayCharge, toPayInfo, toPayResult } from "@/lib/pay";

const info: PayInfo = {
  student_name: "Test S.",
  student_code: "T-1",
  payable: 5000,
  partial_allowed: false,
  enabled: true,
  charge_percent: 0,
  installments: [
    { id: "i1", label: "কিস্তি ১", due_on: "2026-12-05", due: 3000 },
    { id: "i2", label: "কিস্তি ২", due_on: "2027-01-05", due: 2000 },
  ],
};

describe("toPayInfo", () => {
  it("reads the database answer and drops nothing-due rows", () => {
    const i = toPayInfo({ ...info, payable: "5000.00", installments: [{ id: "i1", label: "x", due_on: "d", due: "0" }, info.installments[1]] });
    expect(i?.payable).toBe(5000);
    expect(i?.installments.map((x) => x.id)).toEqual(["i2"]);
    expect(toPayInfo(null)).toBeNull();
  });
  it("reads a result", () => {
    expect(toPayResult({ status: "paid", amount: "10.00", receipt_no: "R-1", verify_token: "abc" })?.amount).toBe(10);
    expect(toPayResult({ status: "weird" })).toBeNull();
  });
});

describe("chooseAmount", () => {
  it("everything or one installment", () => {
    expect(chooseAmount(info, "all", "")).toEqual({ amount: 5000, installmentId: null });
    expect(chooseAmount(info, "inst:i2", "")).toEqual({ amount: 2000, installmentId: "i2" });
    expect(chooseAmount(info, "inst:gone", "")).toHaveProperty("error");
  });
  it("another amount only when part payments are on", () => {
    expect(chooseAmount(info, "other", "1000")).toHaveProperty("error");
    const on = { ...info, partial_allowed: true };
    expect(chooseAmount(on, "other", "১,৫০০")).toEqual({ amount: 1500, installmentId: null });
    expect(chooseAmount(on, "other", "6000")).toHaveProperty("error");
    expect(chooseAmount(on, "other", "5")).toHaveProperty("error");
    expect(chooseAmount(on, "other", "12.345")).toHaveProperty("error");
  });
});

describe("gateway charge", () => {
  it("lets the institute keep the whole amount, rounded up like the database", () => {
    expect(gatewayCharge(1000, 2)).toBe(21); // 20.41
    expect(gatewayCharge(4900, 2)).toBe(100); // exactly 100
    expect(gatewayCharge(1000, 0)).toBe(0);
    expect(gatewayCharge(0, 2)).toBe(0);
  });
});
