import { describe, expect, it } from "bun:test";

import {
  computeOrderMoney,
  percentToRupees,
  splitGrams,
  suggestCustomBoxPrice,
} from "./money";

describe("computeOrderMoney", () => {
  it("computes subtotal, discount, on-bill delivery fee, total, paid, and balance", () => {
    const result = computeOrderMoney({
      lines: [
        { quantity: 2, unitPrice: 1550 },
        { quantity: 1, unitPrice: 850 },
      ],
      discount: 150,
      deliveryFee: 100,
      deliveryFeeMode: "on_bill",
      payments: [{ amount: 2000 }],
    });

    expect(result).toEqual({
      subtotal: 3950,
      discount: 150,
      deliveryFeeInTotal: 100,
      total: 3900,
      paid: 2000,
      balance: 1900,
      overpaidBy: 0,
      isOverpaid: false,
      paymentStatus: "partial",
    });
  });

  it("excludes delivery fee from total when mode is paid_to_rider or null", () => {
    const paidToRider = computeOrderMoney({
      lines: [{ quantity: 1, unitPrice: 1000 }],
      discount: null,
      deliveryFee: 150,
      deliveryFeeMode: "paid_to_rider",
      payments: [],
    });

    expect(paidToRider.deliveryFeeInTotal).toBe(0);
    expect(paidToRider.total).toBe(1000);
    expect(paidToRider.paymentStatus).toBe("unpaid");
  });

  it("clamps discount to [0, subtotal] so total never goes negative", () => {
    const result = computeOrderMoney({
      lines: [{ quantity: 1, unitPrice: 500 }],
      discount: 800,
      deliveryFee: null,
      deliveryFeeMode: null,
      payments: [],
    });

    expect(result.discount).toBe(500);
    expect(result.total).toBe(0);
    expect(result.paymentStatus).toBe("paid");
  });

  it("handles overpayment with negative balance, overpaid flag, and Paid status", () => {
    const result = computeOrderMoney({
      lines: [{ quantity: 1, unitPrice: 1000 }],
      discount: null,
      deliveryFee: null,
      deliveryFeeMode: null,
      payments: [{ amount: 1250 }],
    });

    expect(result.paid).toBe(1250);
    expect(result.balance).toBe(-250);
    expect(result.overpaidBy).toBe(250);
    expect(result.isOverpaid).toBe(true);
    expect(result.paymentStatus).toBe("paid");
  });

  it("supports negative refund payments", () => {
    const result = computeOrderMoney({
      lines: [{ quantity: 1, unitPrice: 1000 }],
      discount: null,
      deliveryFee: null,
      deliveryFeeMode: null,
      payments: [{ amount: 1000 }, { amount: -400 }],
    });

    expect(result.paid).toBe(600);
    expect(result.balance).toBe(400);
    expect(result.paymentStatus).toBe("partial");
  });
  it("marks zero-total orders with net negative payments as unpaid with positive balance", () => {
    const result = computeOrderMoney({
      lines: [{ quantity: 1, unitPrice: 500 }],
      discount: 500,
      deliveryFee: null,
      deliveryFeeMode: null,
      payments: [{ amount: -50 }],
    });

    expect(result.total).toBe(0);
    expect(result.paid).toBe(-50);
    expect(result.balance).toBe(50);
    expect(result.paymentStatus).toBe("unpaid");
  });
});

describe("percentToRupees", () => {
  it("rounds half up once without double-rounding and clamps to [0, subtotal]", () => {
    expect(percentToRupees(155, 10)).toBe(16);
    expect(percentToRupees(150, 5)).toBe(8);
    expect(percentToRupees(1000, 12.5)).toBe(125);
    expect(percentToRupees(105, 9.99999)).toBe(10);
    expect(percentToRupees(105, "9.9999999999999999")).toBe(10);
    expect(percentToRupees(1000, "1e-999999999")).toBe(0);
    expect(percentToRupees(1000, "1e999999999")).toBe(1000);
    expect(percentToRupees(1000, 0)).toBe(0);
    expect(percentToRupees(1000, 150)).toBe(1000);
    expect(percentToRupees(0, 10)).toBe(0);
  });
});

describe("splitGrams", () => {
  it("distributes floor + 1 g remainder in listed order and preserves total", () => {
    expect(splitGrams(75, 2)).toEqual([38, 37]);
    expect(splitGrams(100, 3)).toEqual([34, 33, 33]);
    expect(splitGrams(100, 4)).toEqual([25, 25, 25, 25]);
    expect(splitGrams(2, 5)).toEqual([1, 1, 0, 0, 0]);
    expect(splitGrams(100, 0)).toEqual([]);
  });
});

describe("suggestCustomBoxPrice", () => {
  it("multiplies first, divides once at the end, and rounds half up", () => {
    // 1/3 + 1/3 + 1/3 = 1 rupee exact (rounding per component would give 0)
    const thirds = suggestCustomBoxPrice([
      { quantity: 1, refPrice: 1, refQty: 3 },
      { quantity: 1, refPrice: 1, refQty: 3 },
      { quantity: 1, refPrice: 1, refQty: 3 },
    ]);

    expect(thirds).toEqual({
      suggestedPrice: 1,
      pricedCount: 3,
      skippedCount: 0,
    });

    // Exact half rounds up: 150g of Rs. 1550/1000g = 232.5 -> 233
    const halfUp = suggestCustomBoxPrice([
      { quantity: 150, refPrice: 1550, refQty: 1000 },
    ]);

    expect(halfUp).toEqual({
      suggestedPrice: 233,
      pricedCount: 1,
      skippedCount: 0,
    });
  });

  it("skips components without reference price and reports how many were skipped", () => {
    const result = suggestCustomBoxPrice([
      { quantity: 500, refPrice: 1200, refQty: 500 },
      { quantity: 100, refPrice: null, refQty: null },
      { quantity: 2, refPrice: 500, refQty: 12 },
    ]);

    // 1200 + 1000/12 = 1283.333... -> 1283
    expect(result).toEqual({
      suggestedPrice: 1283,
      pricedCount: 2,
      skippedCount: 1,
    });
  });
});
