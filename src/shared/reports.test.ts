import { describe, expect, it } from "bun:test";

import { computeReports } from "./reports";
import type { ReportOrderInput } from "./reports";

const makeOrder = (
  overrides: Partial<ReportOrderInput> & { id: number; orderNo: string }
): ReportOrderInput => ({
  dueOn: "2026-12-20",
  dueTime: null,
  dueSlot: null,
  fulfilment: "pickup",
  deliveryFee: null,
  deliveryFeeMode: null,
  discount: null,
  status: "open",
  customer: {
    id: overrides.id,
    name: `Customer ${overrides.id}`,
    phone: "9876543210",
  },
  lines: [
    {
      nameSnapshot: "Dark Fruit Rum Cake 1 kg",
      quantity: 1,
      unitPrice: 1550,
      isEggless: false,
      isCustomBox: false,
      isBox: false,
      packedAt: null,
      components: [],
    },
  ],
  payments: [],
  ...overrides,
});

describe("computeReports", () => {
  it("returns zeroed totals and all payment methods for an empty list", () => {
    const report = computeReports([]);

    expect(report.summary).toEqual({
      billed: 0,
      collected: 0,
      outstanding: 0,
      overpaid: 0,
      paymentsOnCancelled: 0,
      itemsSubtotal: 0,
      totalDiscounts: 0,
      totalDeliveryFeesOnBill: 0,
    });
    expect(report.counts).toEqual({
      total: 0,
      confirmed: 0,
      packed: 0,
      completed: 0,
      cancelled: 0,
    });
    expect(report.byItem).toEqual([]);
    expect(report.byPaymentMethod).toEqual([
      { method: "cash", total: 0, count: 0 },
      { method: "upi", total: 0, count: 0 },
      { method: "bank", total: 0, count: 0 },
      { method: "other", total: 0, count: 0 },
    ]);
    expect(report.cancelledWithPayments).toEqual([]);
    expect(report.outstandingOrders).toEqual([]);
  });

  it("computes billed, collected, outstanding, overpaid, refunds, discounts, fees, and reconciliation identity", () => {
    const orders: ReportOrderInput[] = [
      // 1. Confirmed, discount 100, delivery fee 150 on_bill, partial UPI payment
      // subtotal=3100, total=3150, paid=1000, balance=2150
      makeOrder({
        id: 1,
        orderNo: "XMAS26-001",
        dueOn: "2026-12-22",
        fulfilment: "delivery",
        deliveryFee: 150,
        deliveryFeeMode: "on_bill",
        discount: 100,
        lines: [
          {
            nameSnapshot: "Dark Fruit Rum Cake 1 kg",
            quantity: 2,
            unitPrice: 1550,
            isEggless: false,
            isCustomBox: false,
            isBox: false,
            packedAt: null,
            components: [],
          },
        ],
        payments: [{ amount: 1000, method: "upi" }],
      }),
      // 2. Packed, delivery fee paid_to_rider (excluded from total), paid + refund
      // subtotal=1200, total=1200, paid=1200 - 200 = 1000, balance=200
      makeOrder({
        id: 2,
        orderNo: "XMAS26-002",
        dueOn: "2026-12-20",
        fulfilment: "delivery",
        deliveryFee: 200,
        deliveryFeeMode: "paid_to_rider",
        lines: [
          {
            nameSnapshot: "Marzipan (Eggless) 1/4 kg",
            quantity: 2,
            unitPrice: 600,
            isEggless: true,
            isCustomBox: false,
            isBox: false,
            packedAt: 1_700_000_000_000,
            components: [],
          },
        ],
        payments: [
          { amount: 1200, method: "cash" },
          { amount: -200, method: "cash" },
        ],
      }),
      // 3. Completed, overpaid by 300
      // subtotal=850, total=850, paid=1150, balance=-300 (overpaid=300)
      makeOrder({
        id: 3,
        orderNo: "XMAS26-003",
        dueOn: "2026-12-19",
        status: "completed",
        lines: [
          {
            nameSnapshot: "Assorted Box — Small",
            quantity: 1,
            unitPrice: 850,
            isEggless: false,
            isCustomBox: false,
            isBox: true,
            packedAt: 1_700_000_000_000,
            components: [],
          },
        ],
        payments: [{ amount: 1150, method: "bank" }],
      }),
      // 4. Cancelled with unrefunded advance of 500
      makeOrder({
        id: 4,
        orderNo: "XMAS26-004",
        dueOn: "2026-12-21",
        status: "cancelled",
        lines: [
          {
            nameSnapshot: "Dark Fruit Rum Cake 1 kg",
            quantity: 3,
            unitPrice: 1550,
            isEggless: false,
            isCustomBox: false,
            isBox: false,
            packedAt: null,
            components: [],
          },
        ],
        payments: [{ amount: 500, method: "upi" }],
      }),
      // 5. Cancelled with advance fully refunded (net 0 held)
      makeOrder({
        id: 5,
        orderNo: "XMAS26-005",
        dueOn: "2026-12-18",
        status: "cancelled",
        payments: [
          { amount: 400, method: "cash" },
          { amount: -400, method: "cash" },
        ],
      }),
      // 6. Cancelled with excess refund (net -100) — must not reduce other held advances
      makeOrder({
        id: 6,
        orderNo: "XMAS26-006",
        dueOn: "2026-12-17",
        status: "cancelled",
        payments: [
          { amount: 100, method: "upi" },
          { amount: -200, method: "upi" },
        ],
      }),
    ];

    const report = computeReports(orders);

    expect(report.summary.billed).toBe(3150 + 1200 + 850);
    expect(report.summary.collected).toBe(1000 + 1000 + 1150);
    expect(report.summary.outstanding).toBe(2150 + 200);
    expect(report.summary.overpaid).toBe(300);
    expect(report.summary.paymentsOnCancelled).toBe(500);
    expect(report.summary.itemsSubtotal).toBe(3100 + 1200 + 850);
    expect(report.summary.totalDiscounts).toBe(100);
    expect(report.summary.totalDeliveryFeesOnBill).toBe(150);

    // Reconciliation identity: Σ items - discounts + fees = Billed
    const itemRevenueSum = report.byItem.reduce(
      (sum, row) => sum + row.revenue,
      0
    );

    expect(itemRevenueSum).toBe(report.summary.itemsSubtotal);
    expect(
      itemRevenueSum -
        report.summary.totalDiscounts +
        report.summary.totalDeliveryFeesOnBill
    ).toBe(report.summary.billed);

    // Balance identity: billed - collected = outstanding - overpaid
    expect(report.summary.billed - report.summary.collected).toBe(
      report.summary.outstanding - report.summary.overpaid
    );

    // Payment method sum matches collected (non-cancelled only)
    const methodSum = report.byPaymentMethod.reduce(
      (sum, row) => sum + row.total,
      0
    );

    expect(methodSum).toBe(report.summary.collected);
    expect(report.byPaymentMethod).toEqual([
      { method: "cash", total: 1000, count: 2 },
      { method: "upi", total: 1000, count: 1 },
      { method: "bank", total: 1150, count: 1 },
      { method: "other", total: 0, count: 0 },
    ]);

    expect(report.counts).toEqual({
      total: 6,
      confirmed: 1,
      packed: 1,
      completed: 1,
      cancelled: 3,
    });

    // Only cancelled orders with positive held payments appear in the list
    expect(report.cancelledWithPayments).toEqual([
      {
        id: 4,
        orderNo: "XMAS26-004",
        customerId: 4,
        customerName: "Customer 4",
        customerPhone: "9876543210",
        dueOn: "2026-12-21",
        paid: 500,
        paymentCount: 1,
      },
    ]);

    // Outstanding list sorted by due date ascending
    expect(report.outstandingOrders.map((o) => o.orderNo)).toEqual([
      "XMAS26-002",
      "XMAS26-001",
    ]);
    expect(report.outstandingOrders[0]?.money.balance).toBe(200);
    expect(report.outstandingOrders[0]?.derivedStatus).toBe("packed");
    expect(report.outstandingOrders[1]?.money.balance).toBe(2150);
    expect(report.outstandingOrders[1]?.derivedStatus).toBe("confirmed");
  });

  it("groups regular, eggless-swapped, and mixed boxes separately", () => {
    const orders: ReportOrderInput[] = [
      makeOrder({
        id: 1,
        orderNo: "XMAS26-001",
        lines: [
          {
            nameSnapshot: "Assorted Box — Small",
            quantity: 1,
            unitPrice: 850,
            isEggless: false,
            isCustomBox: false,
            isBox: true,
            packedAt: null,
            components: [
              {
                stockItemName: "Marzipan",
                stockItemUnit: "g",
                stockItemIsEggless: false,
                stockItemHasEgglessCounterpart: true,
                quantityPerUnit: 50,
              },
              {
                stockItemName: "Guava Cheese",
                stockItemUnit: "g",
                stockItemIsEggless: false,
                stockItemHasEgglessCounterpart: false,
                quantityPerUnit: 75,
              },
            ],
          },
          // Eggless swap replaces swappable components with eggless counterparts while line.isEggless stays false
          {
            nameSnapshot: "Assorted Box — Small",
            quantity: 2,
            unitPrice: 850,
            isEggless: false,
            isCustomBox: false,
            isBox: true,
            packedAt: null,
            components: [
              {
                stockItemName: "Marzipan (Eggless)",
                stockItemUnit: "g",
                stockItemIsEggless: true,
                stockItemHasEgglessCounterpart: false,
                quantityPerUnit: 50,
              },
              {
                stockItemName: "Guava Cheese",
                stockItemUnit: "g",
                stockItemIsEggless: false,
                stockItemHasEgglessCounterpart: false,
                quantityPerUnit: 75,
              },
            ],
          },
          // Mixed custom box with both regular and eggless marzipan stays separate from eggless
          {
            nameSnapshot: "Assorted Box — Small",
            quantity: 1,
            unitPrice: 900,
            isEggless: false,
            isCustomBox: true,
            isBox: true,
            packedAt: null,
            components: [
              {
                stockItemName: "Marzipan",
                stockItemUnit: "g",
                stockItemIsEggless: false,
                stockItemHasEgglessCounterpart: true,
                quantityPerUnit: 50,
              },
              {
                stockItemName: "Marzipan (Eggless)",
                stockItemUnit: "g",
                stockItemIsEggless: true,
                stockItemHasEgglessCounterpart: false,
                quantityPerUnit: 50,
              },
            ],
          },
        ],
      }),
      makeOrder({
        id: 2,
        orderNo: "XMAS26-002",
        lines: [
          {
            nameSnapshot: "Assorted Box — Small",
            quantity: 1,
            unitPrice: 850,
            isEggless: false,
            isCustomBox: false,
            isBox: true,
            packedAt: null,
            components: [
              {
                stockItemName: "Marzipan",
                stockItemUnit: "g",
                stockItemIsEggless: false,
                stockItemHasEgglessCounterpart: true,
                quantityPerUnit: 50,
              },
            ],
          },
        ],
      }),
    ];

    const report = computeReports(orders);

    expect(report.byItem).toHaveLength(3);
    expect(report.byItem).toContainEqual({
      key: "Assorted Box — Small::regular::box",
      name: "Assorted Box — Small",
      isEggless: false,
      egglessMode: "regular",
      isBox: true,
      quantity: 2,
      revenue: 1700,
    });
    expect(report.byItem).toContainEqual({
      key: "Assorted Box — Small::eggless::box",
      name: "Assorted Box — Small",
      isEggless: true,
      egglessMode: "eggless",
      isBox: true,
      quantity: 2,
      revenue: 1700,
    });
    expect(report.byItem).toContainEqual({
      key: "Assorted Box — Small::mixed::box",
      name: "Assorted Box — Small",
      isEggless: false,
      egglessMode: "mixed",
      isBox: true,
      quantity: 1,
      revenue: 900,
    });
    expect(
      report.summary.itemsSubtotal -
        report.summary.totalDiscounts +
        report.summary.totalDeliveryFeesOnBill
    ).toBe(report.summary.billed);
  });

  it("clamps oversized discount per money rules so reconciliation still holds", () => {
    const orders: ReportOrderInput[] = [
      makeOrder({
        id: 1,
        orderNo: "XMAS26-001",
        discount: 9999,
        lines: [
          {
            nameSnapshot: "Marzipan 1/4 kg",
            quantity: 1,
            unitPrice: 600,
            isEggless: false,
            isCustomBox: false,
            isBox: false,
            packedAt: null,
            components: [],
          },
        ],
      }),
    ];

    const report = computeReports(orders);

    expect(report.summary.itemsSubtotal).toBe(600);
    expect(report.summary.totalDiscounts).toBe(600);
    expect(report.summary.billed).toBe(0);
    expect(
      report.summary.itemsSubtotal -
        report.summary.totalDiscounts +
        report.summary.totalDeliveryFeesOnBill
    ).toBe(report.summary.billed);
  });
});
