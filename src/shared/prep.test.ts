import { describe, expect, it } from "bun:test";

import { computeDefaultPrepRange, computePrepTable } from "./prep";
import type { PrepOrderLineInput, PrepStockItemInput } from "./prep";

const STOCK_ITEMS: PrepStockItemInput[] = [
  {
    id: 1,
    name: "Dark Fruit Rum Cake 1/2 kg",
    unit: "pc",
    group: "cake_half",
    isEggless: false,
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 2,
    name: "Dark Fruit Rum Cake 1 kg",
    unit: "pc",
    group: "cake_full",
    isEggless: false,
    isActive: true,
    sortOrder: 2,
  },
  {
    id: 3,
    name: "Box Dark Fruit Cake",
    unit: "g",
    group: "box_cake",
    isEggless: false,
    isActive: true,
    sortOrder: 10,
  },
  {
    id: 4,
    name: "Box Dark Fruit Cake (Eggless)",
    unit: "g",
    group: "box_cake",
    isEggless: true,
    isActive: true,
    sortOrder: 11,
  },
  {
    id: 5,
    name: "Marzipan",
    unit: "g",
    group: "sweet",
    isEggless: false,
    isActive: true,
    sortOrder: 12,
  },
  {
    id: 6,
    name: "Marzipan (Eggless)",
    unit: "g",
    group: "sweet",
    isEggless: true,
    isActive: true,
    sortOrder: 13,
  },
  {
    id: 7,
    name: "Guava Cheese",
    unit: "g",
    group: "sweet",
    isEggless: false,
    isActive: true,
    sortOrder: 14,
  },
  {
    id: 8,
    name: "Plain Chocolates",
    unit: "g",
    group: "chocolate",
    isEggless: false,
    isActive: true,
    sortOrder: 20,
  },
  {
    id: 9,
    name: "Nevries",
    unit: "pc",
    group: "pieces",
    isEggless: false,
    isActive: true,
    sortOrder: 25,
  },
  {
    id: 10,
    name: "Retired Sweet",
    unit: "g",
    group: "sweet",
    isEggless: false,
    isActive: false,
    sortOrder: 99,
  },
];

describe("computeDefaultPrepRange", () => {
  it("picks the later of active season end date and latest open order due date", () => {
    expect(
      computeDefaultPrepRange({
        today: "2026-12-10",
        activeSeasonEndsOn: "2026-12-31",
        latestOpenOrderDueOn: "2027-01-05",
      })
    ).toEqual({ from: "2026-12-10", to: "2027-01-05" });

    expect(
      computeDefaultPrepRange({
        today: "2026-12-10",
        activeSeasonEndsOn: "2026-12-31",
        latestOpenOrderDueOn: "2026-12-24",
      })
    ).toEqual({ from: "2026-12-10", to: "2026-12-31" });
  });

  it("defaults to today + 14 days when season has no end date and no open orders", () => {
    expect(
      computeDefaultPrepRange({
        today: "2026-12-10",
        activeSeasonEndsOn: null,
        latestOpenOrderDueOn: null,
      })
    ).toEqual({ from: "2026-12-10", to: "2026-12-24" });
  });

  it("clamps end date to today when both season end and latest open order are in the past", () => {
    expect(
      computeDefaultPrepRange({
        today: "2027-01-10",
        activeSeasonEndsOn: "2026-12-31",
        latestOpenOrderDueOn: "2027-01-02",
      })
    ).toEqual({ from: "2027-01-10", to: "2027-01-10" });
  });
});

describe("computePrepTable", () => {
  it("breaks down boxes into components and separates regular and eggless items", () => {
    const lines: PrepOrderLineInput[] = [
      // 2 × Small Assorted Box
      {
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 2,
        components: [
          { stockItemId: 3, quantityPerUnit: 150 },
          { stockItemId: 5, quantityPerUnit: 50 },
          { stockItemId: 7, quantityPerUnit: 75 },
          { stockItemId: 8, quantityPerUnit: 50 },
          { stockItemId: 9, quantityPerUnit: 2 },
        ],
      },
      // 1 × Small Assorted Box (Eggless swap: Box Dark Fruit Cake + Marzipan swapped)
      {
        orderId: 102,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 1,
        components: [
          { stockItemId: 4, quantityPerUnit: 150 },
          { stockItemId: 6, quantityPerUnit: 50 },
          { stockItemId: 7, quantityPerUnit: 75 },
          { stockItemId: 8, quantityPerUnit: 50 },
          { stockItemId: 9, quantityPerUnit: 2 },
        ],
      },
      // Additional Marzipan line on order 101 to verify per-order aggregation
      {
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 1,
        components: [{ stockItemId: 5, quantityPerUnit: 250 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map([
        [3, 100],
        [5, 500],
      ]),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    expect(table.dates).toEqual(["2026-12-20"]);
    expect(table.hasOverdue).toBe(false);

    const byId = new Map(table.rows.map((row) => [row.stockItemId, row]));

    // Regular Box Dark Fruit Cake: 2 * 150 = 300, in stock 100 -> toMake 200
    expect(byId.get(3)?.needed).toBe(300);
    expect(byId.get(3)?.toMake).toBe(200);
    // Eggless Box Dark Fruit Cake: 1 * 150 = 150, separate row
    expect(byId.get(4)?.needed).toBe(150);
    expect(byId.get(4)?.toMake).toBe(150);

    // Regular Marzipan: 2*50 + 250 = 350, in stock 500 -> toMake 0
    const marzipan = byId.get(5);
    expect(marzipan?.needed).toBe(350);
    expect(marzipan?.toMake).toBe(0);
    expect(marzipan?.contributorsByDate["2026-12-20"]).toEqual([
      {
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        dueOn: "2026-12-20",
        quantity: 350,
      },
    ]);

    // Eggless Marzipan: 50
    expect(byId.get(6)?.needed).toBe(50);

    // Shared components across both boxes: Guava Cheese 150 + 75 = 225, Plain Choc 100 + 50 = 150, Nevries 4 + 2 = 6
    expect(byId.get(7)?.needed).toBe(225);
    expect(byId.get(8)?.needed).toBe(150);
    expect(byId.get(9)?.needed).toBe(6);

    // Inactive item with no demand and 0 stock is excluded
    expect(byId.has(10)).toBe(false);
  });

  it("excludes packed lines, completed orders, cancelled orders, and orders after range end", () => {
    const lines: PrepOrderLineInput[] = [
      {
        orderId: 1,
        orderNo: "XMAS26-001",
        customerName: "Packed Line",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: true,
        quantity: 2,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        orderId: 2,
        orderNo: "XMAS26-002",
        customerName: "Completed Order",
        orderStatus: "completed",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 3,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        orderId: 3,
        orderNo: "XMAS26-003",
        customerName: "Cancelled Order",
        orderStatus: "cancelled",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 4,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        orderId: 4,
        orderNo: "XMAS26-004",
        customerName: "Future Order",
        orderStatus: "open",
        dueOn: "2026-12-26",
        isPacked: false,
        quantity: 5,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        orderId: 5,
        orderNo: "XMAS26-005",
        customerName: "Counted Order",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 1,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map(),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    const cake = table.rows.find((row) => row.stockItemId === 1);
    expect(cake?.needed).toBe(1);
    expect(cake?.toMake).toBe(1);
  });

  it("places open unpacked lines due before range start into Overdue and includes them in Needed", () => {
    const lines: PrepOrderLineInput[] = [
      {
        orderId: 10,
        orderNo: "XMAS26-010",
        customerName: "Late Order",
        orderStatus: "open",
        dueOn: "2026-12-15",
        isPacked: false,
        quantity: 2,
        components: [{ stockItemId: 2, quantityPerUnit: 1 }],
      },
      {
        orderId: 11,
        orderNo: "XMAS26-011",
        customerName: "On Time Order",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 3,
        components: [{ stockItemId: 2, quantityPerUnit: 1 }],
      },
      {
        orderId: 12,
        orderNo: "XMAS26-012",
        customerName: "Late Packed",
        orderStatus: "open",
        dueOn: "2026-12-14",
        isPacked: true,
        quantity: 5,
        components: [{ stockItemId: 2, quantityPerUnit: 1 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map([[2, 1]]),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    expect(table.hasOverdue).toBe(true);
    expect(table.dates).toEqual(["2026-12-20"]);

    const cake = table.rows.find((row) => row.stockItemId === 2);
    expect(cake?.overdue).toBe(2);
    expect(cake?.byDate).toEqual({ "2026-12-20": 3 });
    expect(cake?.needed).toBe(5);
    expect(cake?.inStock).toBe(1);
    expect(cake?.toMake).toBe(4);
    expect(cake?.overdueContributors).toEqual([
      {
        orderId: 10,
        orderNo: "XMAS26-010",
        customerName: "Late Order",
        dueOn: "2026-12-15",
        quantity: 2,
      },
    ]);
  });

  it("treats negative on-hand as 0 for toMake while preserving negative inStock", () => {
    const lines: PrepOrderLineInput[] = [
      {
        orderId: 20,
        orderNo: "XMAS26-020",
        customerName: "Customer A",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 1,
        components: [{ stockItemId: 5, quantityPerUnit: 500 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map([
        [5, -250],
        [7, -100],
      ]),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    const marzipan = table.rows.find((row) => row.stockItemId === 5);
    expect(marzipan?.needed).toBe(500);
    expect(marzipan?.inStock).toBe(-250);
    // Negative stock is treated as 0, NOT added to needed (so 500, not 750)
    expect(marzipan?.toMake).toBe(500);

    const guava = table.rows.find((row) => row.stockItemId === 7);
    expect(guava?.needed).toBe(0);
    expect(guava?.inStock).toBe(-100);
    expect(guava?.toMake).toBe(0);
  });

  it("builds sorted multi-day columns only for dates with demand and handles empty range", () => {
    const lines: PrepOrderLineInput[] = [
      {
        orderId: 30,
        orderNo: "XMAS26-030",
        customerName: "Day 3",
        orderStatus: "open",
        dueOn: "2026-12-23",
        isPacked: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
      {
        orderId: 31,
        orderNo: "XMAS26-031",
        customerName: "Day 1",
        orderStatus: "open",
        dueOn: "2026-12-19",
        isPacked: false,
        quantity: 2,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map(),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    expect(table.dates).toEqual(["2026-12-19", "2026-12-23"]);
    const nevries = table.rows.find((row) => row.stockItemId === 9);
    expect(nevries?.byDate).toEqual({ "2026-12-19": 24, "2026-12-23": 12 });
    expect(nevries?.needed).toBe(36);

    const empty = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map(),
      lines: [],
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    expect(empty.dates).toEqual([]);
    expect(empty.hasOverdue).toBe(false);
    expect(
      empty.rows.every((row) => row.needed === 0 && row.toMake === 0)
    ).toBe(true);
  });

  it("throws when range.from is after range.to", () => {
    expect(() =>
      computePrepTable({
        stockItems: STOCK_ITEMS,
        onHandByStockItemId: new Map(),
        lines: [],
        range: { from: "2026-12-25", to: "2026-12-18" },
      })
    ).toThrow(RangeError);
  });
});
