import { describe, expect, it } from "bun:test";

import {
  collectContributorsUpToDate,
  collectDayOverviewOrders,
  collectUnlinkedPrepLines,
  computeDefaultPrepRange,
  computePrepBoxes,
  computePrepPacks,
  computePrepRunningTotals,
  computePrepTable,
  summarizeContributorSources,
} from "./prep";
import type {
  PrepBoxLineInput,
  PrepOrderLineInput,
  PrepPackLineInput,
  PrepStockItemInput,
  PrepUnlinkedLineInput,
} from "./prep";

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
        lineId: 1001,
        lineName: "Assorted Sweets Box Small",
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: true,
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
        lineId: 1002,
        lineName: "Assorted Sweets Box Small (Eggless)",
        orderId: 102,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: true,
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
        lineId: 1003,
        lineName: "Marzipan 250g",
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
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
        directQuantity: 250,
        boxQuantity: 100,
        lines: [
          {
            lineId: 1001,
            lineName: "Assorted Sweets Box Small",
            lineQuantity: 2,
            quantity: 100,
            isBox: true,
          },
          {
            lineId: 1003,
            lineName: "Marzipan 250g",
            lineQuantity: 1,
            quantity: 250,
            isBox: false,
          },
        ],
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
        lineId: 1,
        lineName: "Dark Fruit Rum Cake 1/2 kg",
        orderId: 1,
        orderNo: "XMAS26-001",
        customerName: "Packed Line",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: true,
        isBox: false,
        quantity: 2,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        lineId: 2,
        lineName: "Dark Fruit Rum Cake 1/2 kg",
        orderId: 2,
        orderNo: "XMAS26-002",
        customerName: "Completed Order",
        orderStatus: "completed",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 3,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        lineId: 3,
        lineName: "Dark Fruit Rum Cake 1/2 kg",
        orderId: 3,
        orderNo: "XMAS26-003",
        customerName: "Cancelled Order",
        orderStatus: "cancelled",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 4,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        lineId: 4,
        lineName: "Dark Fruit Rum Cake 1/2 kg",
        orderId: 4,
        orderNo: "XMAS26-004",
        customerName: "Future Order",
        orderStatus: "open",
        dueOn: "2026-12-26",
        isPacked: false,
        isBox: false,
        quantity: 5,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        lineId: 5,
        lineName: "Dark Fruit Rum Cake 1/2 kg",
        orderId: 5,
        orderNo: "XMAS26-005",
        customerName: "Counted Order",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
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
        lineId: 10,
        lineName: "Dark Fruit Rum Cake 1 kg",
        orderId: 10,
        orderNo: "XMAS26-010",
        customerName: "Late Order",
        orderStatus: "open",
        dueOn: "2026-12-15",
        isPacked: false,
        isBox: false,
        quantity: 2,
        components: [{ stockItemId: 2, quantityPerUnit: 1 }],
      },
      {
        lineId: 11,
        lineName: "Dark Fruit Rum Cake 1 kg",
        orderId: 11,
        orderNo: "XMAS26-011",
        customerName: "On Time Order",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 3,
        components: [{ stockItemId: 2, quantityPerUnit: 1 }],
      },
      {
        lineId: 12,
        lineName: "Dark Fruit Rum Cake 1 kg",
        orderId: 12,
        orderNo: "XMAS26-012",
        customerName: "Late Packed",
        orderStatus: "open",
        dueOn: "2026-12-14",
        isPacked: true,
        isBox: false,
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
        directQuantity: 2,
        boxQuantity: 0,
        lines: [
          {
            lineId: 10,
            lineName: "Dark Fruit Rum Cake 1 kg",
            lineQuantity: 2,
            quantity: 2,
            isBox: false,
          },
        ],
      },
    ]);
  });

  it("treats negative on-hand as 0 for toMake while preserving negative inStock", () => {
    const lines: PrepOrderLineInput[] = [
      {
        lineId: 20,
        lineName: "Marzipan 500g",
        orderId: 20,
        orderNo: "XMAS26-020",
        customerName: "Customer A",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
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
        lineId: 30,
        lineName: "Nevries 1 dozen",
        orderId: 30,
        orderNo: "XMAS26-030",
        customerName: "Day 3",
        orderStatus: "open",
        dueOn: "2026-12-23",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
      {
        lineId: 31,
        lineName: "Nevries 1 dozen",
        orderId: 31,
        orderNo: "XMAS26-031",
        customerName: "Day 1",
        orderStatus: "open",
        dueOn: "2026-12-19",
        isPacked: false,
        isBox: false,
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

  it("tracks line-level contributors and direct vs box subtotals including repeated identical lines", () => {
    const lines: PrepOrderLineInput[] = [
      // Order 40: direct Nevries + Assorted Box Large (both contribute to Nevries)
      {
        lineId: 401,
        lineName: "Nevries 1 dozen",
        orderId: 40,
        orderNo: "XMAS26-040",
        customerName: "Cora",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 2,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
      {
        lineId: 402,
        lineName: "Assorted Sweets Box Large",
        orderId: 40,
        orderNo: "XMAS26-040",
        customerName: "Cora",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: true,
        quantity: 3,
        components: [
          { stockItemId: 5, quantityPerUnit: 100 },
          { stockItemId: 9, quantityPerUnit: 4 },
        ],
      },
      // Order 41: two identical direct Nevries lines
      {
        lineId: 403,
        lineName: "Nevries 1 dozen",
        orderId: 41,
        orderNo: "XMAS26-041",
        customerName: "Dev",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
      {
        lineId: 404,
        lineName: "Nevries 1 dozen",
        orderId: 41,
        orderNo: "XMAS26-041",
        customerName: "Dev",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map(),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    const nevries = table.rows.find((row) => row.stockItemId === 9);
    expect(nevries?.needed).toBe(60);

    const contributors = nevries?.contributorsByDate["2026-12-20"] ?? [];
    expect(contributors).toHaveLength(2);
    expect(contributors[0]).toEqual({
      orderId: 40,
      orderNo: "XMAS26-040",
      customerName: "Cora",
      dueOn: "2026-12-20",
      quantity: 36,
      directQuantity: 24,
      boxQuantity: 12,
      lines: [
        {
          lineId: 401,
          lineName: "Nevries 1 dozen",
          lineQuantity: 2,
          quantity: 24,
          isBox: false,
        },
        {
          lineId: 402,
          lineName: "Assorted Sweets Box Large",
          lineQuantity: 3,
          quantity: 12,
          isBox: true,
        },
      ],
    });
    expect(contributors[1]).toEqual({
      orderId: 41,
      orderNo: "XMAS26-041",
      customerName: "Dev",
      dueOn: "2026-12-20",
      quantity: 24,
      directQuantity: 24,
      boxQuantity: 0,
      lines: [
        {
          lineId: 403,
          lineName: "Nevries 1 dozen",
          lineQuantity: 1,
          quantity: 12,
          isBox: false,
        },
        {
          lineId: 404,
          lineName: "Nevries 1 dozen",
          lineQuantity: 1,
          quantity: 12,
          isBox: false,
        },
      ],
    });

    expect(summarizeContributorSources(contributors)).toEqual({
      directQuantity: 48,
      boxQuantity: 12,
    });
  });

  it("computes cumulative running totals and contributors up to a target date", () => {
    const lines: PrepOrderLineInput[] = [
      {
        lineId: 501,
        lineName: "Nevries 1 dozen",
        orderId: 50,
        orderNo: "XMAS26-050",
        customerName: "Late",
        orderStatus: "open",
        dueOn: "2026-12-16",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
      {
        lineId: 502,
        lineName: "Nevries 1 dozen",
        orderId: 51,
        orderNo: "XMAS26-051",
        customerName: "Day One",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 2,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
      {
        lineId: 503,
        lineName: "Nevries 1 dozen",
        orderId: 52,
        orderNo: "XMAS26-052",
        customerName: "Day Two",
        orderStatus: "open",
        dueOn: "2026-12-22",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map(),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    const nevries = table.rows.find((row) => row.stockItemId === 9);
    expect(nevries).toBeDefined();

    if (nevries === undefined) {
      return;
    }

    expect(computePrepRunningTotals(nevries, table.dates)).toEqual({
      overdue: 12,
      byDate: {
        "2026-12-20": 36,
        "2026-12-22": 48,
      },
    });

    const upTo20 = collectContributorsUpToDate(
      nevries,
      table.dates,
      "2026-12-20"
    );

    expect(upTo20.map((entry) => entry.orderNo)).toEqual([
      "XMAS26-050",
      "XMAS26-051",
    ]);
  });

  it("collects day overview orders for overdue and specific dates", () => {
    const lines: PrepOrderLineInput[] = [
      {
        lineId: 601,
        lineName: "Dark Fruit Rum Cake 1/2 kg",
        orderId: 60,
        orderNo: "XMAS26-060",
        customerName: "Late Order",
        orderStatus: "open",
        dueOn: "2026-12-15",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 1, quantityPerUnit: 1 }],
      },
      {
        lineId: 602,
        lineName: "Assorted Sweets Box Small",
        orderId: 61,
        orderNo: "XMAS26-061",
        customerName: "Eve",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: true,
        quantity: 2,
        components: [
          { stockItemId: 5, quantityPerUnit: 50 },
          { stockItemId: 9, quantityPerUnit: 2 },
        ],
      },
      {
        lineId: 603,
        lineName: "Nevries 1 dozen",
        orderId: 62,
        orderNo: "XMAS26-062",
        customerName: "Fay",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        isBox: false,
        quantity: 1,
        components: [{ stockItemId: 9, quantityPerUnit: 12 }],
      },
    ];

    const table = computePrepTable({
      stockItems: STOCK_ITEMS,
      onHandByStockItemId: new Map(),
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    const overdueOrders = collectDayOverviewOrders(table.rows, {
      kind: "overdue",
    });

    expect(overdueOrders).toHaveLength(1);
    expect(overdueOrders[0]?.orderNo).toBe("XMAS26-060");
    expect(overdueOrders[0]?.items.map((item) => item.name)).toEqual([
      "Dark Fruit Rum Cake 1/2 kg",
    ]);

    const dec20Orders = collectDayOverviewOrders(table.rows, {
      kind: "date",
      date: "2026-12-20",
    });

    expect(dec20Orders.map((order) => order.orderNo)).toEqual([
      "XMAS26-061",
      "XMAS26-062",
    ]);
    expect(
      dec20Orders[0]?.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
      }))
    ).toEqual([
      { name: "Marzipan", quantity: 100 },
      { name: "Nevries", quantity: 4 },
    ]);
  });
});

describe("computePrepBoxes", () => {
  it("groups assorted box sizes combining regular, eggless, and mixed, and tracks distinct orders", () => {
    const lines: PrepBoxLineInput[] = [
      // Order 101: 2 regular Small + 1 eggless Small + 1 regular Large
      {
        lineId: 1,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 2,
        egglessMode: "regular",
        inSeasonScope: true,
      },
      {
        lineId: 2,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box (Eggless) Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 1,
        egglessMode: "eggless",
        inSeasonScope: true,
      },
      {
        lineId: 3,
        variantId: 11,
        nameSnapshot: "Assorted Sweets Box Large (approx. 1 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 1,
        egglessMode: "regular",
        inSeasonScope: true,
      },
      // Order 102: 1 mixed Small (overdue)
      {
        lineId: 4,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 102,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        orderStatus: "open",
        dueOn: "2026-12-16",
        isPacked: false,
        quantity: 1,
        egglessMode: "mixed",
        inSeasonScope: true,
      },
      // Order 103: non-box Brownies line (must be ignored)
      {
        lineId: 5,
        variantId: 20,
        nameSnapshot: "Brownies 6 pc box",
        isCustomBox: false,
        isBox: false,
        orderId: 103,
        orderNo: "XMAS26-003",
        customerName: "Cora",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 3,
        egglessMode: "regular",
        inSeasonScope: true,
      },
    ];

    const result = computePrepBoxes({
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    expect(result.hasOverdue).toBe(true);
    expect(result.dates).toEqual(["2026-12-20"]);
    expect(result.boxSummary).toEqual({
      totalOrdersToPack: 2,
      totalBoxesToPack: 5,
      totalSeasonOrders: 2,
      totalSeasonBoxes: 5,
    });

    expect(result.boxes).toHaveLength(2);
    const [large, small] = result.boxes;

    expect(large?.name).toBe("Assorted Sweets Box Large (approx. 1 kg)");
    expect(large?.toPack).toBe(1);
    expect(large?.regularToPack).toBe(1);
    expect(large?.egglessToPack).toBe(0);
    expect(large?.mixedToPack).toBe(0);
    expect(large?.orderCount).toBe(1);

    expect(small?.name).toBe("Assorted Sweets Box Small (approx. 1/2 kg)");
    expect(small?.overdue).toBe(1);
    expect(small?.byDate).toEqual({ "2026-12-20": 3 });
    expect(small?.toPack).toBe(4);
    expect(small?.regularToPack).toBe(2);
    expect(small?.egglessToPack).toBe(1);
    expect(small?.mixedToPack).toBe(1);
    expect(small?.orderCount).toBe(2);
    expect(small?.contributorsByDate["2026-12-20"]).toEqual([
      {
        orderId: 101,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        dueOn: "2026-12-20",
        quantity: 3,
        regularQuantity: 2,
        egglessQuantity: 1,
        mixedQuantity: 0,
      },
    ]);
    expect(small?.overdueContributors).toEqual([
      {
        orderId: 102,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        dueOn: "2026-12-16",
        quantity: 1,
        regularQuantity: 0,
        egglessQuantity: 0,
        mixedQuantity: 1,
      },
    ]);
  });

  it("tracks seasonTotal vs toPack across packed, completed, future, and cancelled orders, and groups custom boxes", () => {
    const lines: PrepBoxLineInput[] = [
      // Open unpacked in range
      {
        lineId: 10,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 201,
        orderNo: "XMAS26-201",
        customerName: "Dev",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 2,
        egglessMode: "regular",
        inSeasonScope: true,
      },
      // Packed on an open order (counts in seasonTotal & seasonPackedOrCompleted, not toPack)
      {
        lineId: 11,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 202,
        orderNo: "XMAS26-202",
        customerName: "Eve",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: true,
        quantity: 1,
        egglessMode: "regular",
        inSeasonScope: true,
      },
      // Completed order (counts in seasonTotal & seasonPackedOrCompleted, not toPack)
      {
        lineId: 12,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 203,
        orderNo: "XMAS26-203",
        customerName: "Fay",
        orderStatus: "completed",
        dueOn: "2026-12-19",
        isPacked: true,
        quantity: 3,
        egglessMode: "eggless",
        inSeasonScope: true,
      },
      // Cancelled order (excluded from everything)
      {
        lineId: 13,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 204,
        orderNo: "XMAS26-204",
        customerName: "Gita",
        orderStatus: "cancelled",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 5,
        egglessMode: "regular",
        inSeasonScope: true,
      },
      // Custom box with blank name falls back to "Custom Box"
      {
        lineId: 14,
        variantId: null,
        nameSnapshot: "   ",
        isCustomBox: true,
        isBox: true,
        orderId: 205,
        orderNo: "XMAS26-205",
        customerName: "Hari",
        orderStatus: "open",
        dueOn: "2026-12-22",
        isPacked: false,
        quantity: 2,
        egglessMode: "eggless",
        inSeasonScope: true,
      },
      // Completed-only custom box still appears in season context with toPack: 0
      {
        lineId: 15,
        variantId: null,
        nameSnapshot: "Corporate Hamper",
        isCustomBox: true,
        isBox: true,
        orderId: 206,
        orderNo: "XMAS26-206",
        customerName: "Isha",
        orderStatus: "completed",
        dueOn: "2026-12-18",
        isPacked: true,
        quantity: 4,
        egglessMode: "regular",
        inSeasonScope: true,
      },
    ];

    const result = computePrepBoxes({
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    expect(result.boxSummary).toEqual({
      totalOrdersToPack: 2,
      totalBoxesToPack: 4,
      totalSeasonOrders: 5,
      totalSeasonBoxes: 12,
    });

    const small = result.boxes.find(
      (box) => box.name === "Assorted Sweets Box Small (approx. 1/2 kg)"
    );

    expect(small?.toPack).toBe(2);
    expect(small?.seasonTotal).toBe(6);
    expect(small?.seasonOrderCount).toBe(3);
    expect(small?.seasonPackedOrCompleted).toBe(4);
    expect(small?.isCustomBox).toBe(false);

    const customBlank = result.boxes.find((box) => box.name === "Custom Box");
    expect(customBlank?.isCustomBox).toBe(true);
    expect(customBlank?.toPack).toBe(2);
    expect(customBlank?.egglessToPack).toBe(2);

    const corporate = result.boxes.find(
      (box) => box.name === "Corporate Hamper"
    );

    expect(corporate?.isCustomBox).toBe(true);
    expect(corporate?.toPack).toBe(0);
    expect(corporate?.seasonTotal).toBe(4);
    expect(corporate?.seasonPackedOrCompleted).toBe(4);
  });

  it("supports running totals, contributors up to date, and day overview boxes", () => {
    const lines: PrepBoxLineInput[] = [
      {
        lineId: 30,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 301,
        orderNo: "XMAS26-301",
        customerName: "Jaya",
        orderStatus: "open",
        dueOn: "2026-12-15",
        isPacked: false,
        quantity: 1,
        egglessMode: "regular",
        inSeasonScope: true,
      },
      {
        lineId: 31,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 302,
        orderNo: "XMAS26-302",
        customerName: "Kiran",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        quantity: 2,
        egglessMode: "eggless",
        inSeasonScope: true,
      },
      {
        lineId: 32,
        variantId: 10,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        isCustomBox: false,
        isBox: true,
        orderId: 303,
        orderNo: "XMAS26-303",
        customerName: "Lata",
        orderStatus: "open",
        dueOn: "2026-12-22",
        isPacked: false,
        quantity: 3,
        egglessMode: "regular",
        inSeasonScope: true,
      },
    ];

    const result = computePrepBoxes({
      lines,
      range: { from: "2026-12-18", to: "2026-12-25" },
    });

    const [small] = result.boxes;
    expect(small).toBeDefined();

    if (small === undefined) {
      return;
    }

    expect(computePrepRunningTotals(small, result.dates)).toEqual({
      overdue: 1,
      byDate: {
        "2026-12-20": 3,
        "2026-12-22": 6,
      },
    });

    const upTo20 = collectContributorsUpToDate(
      small,
      result.dates,
      "2026-12-20"
    );

    expect(upTo20.map((entry) => entry.orderNo)).toEqual([
      "XMAS26-301",
      "XMAS26-302",
    ]);

    const dec20Orders = collectDayOverviewOrders(
      [],
      { kind: "date", date: "2026-12-20" },
      result.boxes
    );

    expect(dec20Orders).toHaveLength(1);
    expect(dec20Orders[0]?.orderNo).toBe("XMAS26-302");
    expect(dec20Orders[0]?.boxes).toEqual([
      {
        key: small.key,
        name: small.name,
        isCustomBox: false,
        quantity: 2,
        regularQuantity: 0,
        egglessQuantity: 2,
        mixedQuantity: 0,
      },
    ]);
  });
});

const makePackLine = (
  overrides: Partial<PrepPackLineInput>
): PrepPackLineInput => ({
  orderId: 1,
  orderNo: "XMAS26-001",
  customerName: "Asha",
  orderStatus: "open",
  seasonId: 1,
  dueOn: "2026-12-20",
  isPacked: false,
  quantity: 1,
  variantId: 10,
  productName: "Marzipan",
  productCategory: "sweet",
  productSortOrder: 10,
  variantLabel: "1/2 kg",
  variantSortOrder: 2,
  nameSnapshot: "Marzipan 1/2 kg",
  isCustomBox: false,
  egglessMode: "regular",
  ...overrides,
});

describe("computePrepPacks", () => {
  it("separates regular and eggless non-box products across sizes and sorts by category, product, and size", () => {
    const lines: PrepPackLineInput[] = [
      makePackLine({
        orderId: 1,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        variantId: 11,
        variantLabel: "1 kg",
        variantSortOrder: 3,
        quantity: 1,
        egglessMode: "regular",
      }),
      makePackLine({
        orderId: 2,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        variantId: 9,
        variantLabel: "1/4 kg",
        variantSortOrder: 1,
        quantity: 3,
        egglessMode: "regular",
      }),
      makePackLine({
        orderId: 3,
        orderNo: "XMAS26-003",
        customerName: "Cora",
        variantId: 10,
        variantLabel: "1/2 kg",
        variantSortOrder: 2,
        quantity: 2,
        egglessMode: "regular",
      }),
      makePackLine({
        orderId: 4,
        orderNo: "XMAS26-004",
        customerName: "Dev",
        variantId: 12,
        variantLabel: "1/4 kg",
        variantSortOrder: 1,
        quantity: 2,
        egglessMode: "eggless",
      }),
      makePackLine({
        orderId: 5,
        orderNo: "XMAS26-005",
        customerName: "Eve",
        variantId: 13,
        variantLabel: "1/2 kg",
        variantSortOrder: 2,
        quantity: 4,
        egglessMode: "eggless",
      }),
    ];

    const result = computePrepPacks(
      lines,
      { from: "2026-12-18", to: "2026-12-25" },
      1
    );

    expect(result.packGroups).toHaveLength(2);

    const [regularMarzipan, egglessMarzipan] = result.packGroups;

    expect(regularMarzipan?.productName).toBe("Marzipan");
    expect(regularMarzipan?.egglessMode).toBe("regular");
    expect(regularMarzipan?.totalToPack).toBe(6);
    expect(regularMarzipan?.totalSeason).toBe(6);
    expect(regularMarzipan?.sizes.map((size) => size.sizeLabel)).toEqual([
      "1/4 kg",
      "1/2 kg",
      "1 kg",
    ]);
    expect(regularMarzipan?.sizes.map((size) => size.toPack)).toEqual([
      3, 2, 1,
    ]);

    expect(egglessMarzipan?.productName).toBe("Marzipan");
    expect(egglessMarzipan?.egglessMode).toBe("eggless");
    expect(egglessMarzipan?.totalToPack).toBe(6);
    expect(egglessMarzipan?.sizes.map((size) => size.sizeLabel)).toEqual([
      "1/4 kg",
      "1/2 kg",
    ]);
    expect(egglessMarzipan?.sizes.map((size) => size.toPack)).toEqual([2, 4]);
  });

  it("excludes packed and completed lines from toPack while counting them in seasonTotal, and excludes cancelled orders", () => {
    const lines: PrepPackLineInput[] = [
      // Open unpacked in range
      makePackLine({
        orderId: 1,
        orderNo: "XMAS26-001",
        quantity: 2,
        isPacked: false,
      }),
      // Packed on open order
      makePackLine({
        orderId: 2,
        orderNo: "XMAS26-002",
        quantity: 3,
        isPacked: true,
      }),
      // Completed order
      makePackLine({
        orderId: 3,
        orderNo: "XMAS26-003",
        orderStatus: "completed",
        quantity: 4,
        isPacked: true,
      }),
      // Cancelled order (excluded from both)
      makePackLine({
        orderId: 4,
        orderNo: "XMAS26-004",
        orderStatus: "cancelled",
        quantity: 10,
      }),
      // Future open order after range.to (counted in seasonTotal, not toPack)
      makePackLine({
        orderId: 5,
        orderNo: "XMAS26-005",
        dueOn: "2026-12-28",
        quantity: 1,
      }),
    ];

    const result = computePrepPacks(
      lines,
      { from: "2026-12-18", to: "2026-12-25" },
      1
    );

    expect(result.packGroups).toHaveLength(1);
    const size = result.packGroups[0]?.sizes[0];
    expect(size?.toPack).toBe(2);
    expect(size?.orderCount).toBe(1);
    expect(size?.seasonTotal).toBe(10);
    expect(size?.seasonOrderCount).toBe(4);
    expect(size?.contributors).toHaveLength(1);
    expect(size?.contributors[0]?.orderNo).toBe("XMAS26-001");
  });

  it("counts overdue lines in both overdue and toPack", () => {
    const lines: PrepPackLineInput[] = [
      makePackLine({
        orderId: 10,
        orderNo: "XMAS26-010",
        customerName: "Late",
        dueOn: "2026-12-15",
        quantity: 2,
      }),
      makePackLine({
        orderId: 11,
        orderNo: "XMAS26-011",
        customerName: "On Time",
        dueOn: "2026-12-20",
        quantity: 3,
      }),
    ];

    const result = computePrepPacks(
      lines,
      { from: "2026-12-18", to: "2026-12-25" },
      1
    );

    const size = result.packGroups[0]?.sizes[0];
    expect(size?.overdue).toBe(2);
    expect(size?.toPack).toBe(5);
    expect(size?.contributors.map((entry) => entry.orderNo)).toEqual([
      "XMAS26-010",
      "XMAS26-011",
    ]);
  });

  it("combines sweets and chocolates by size in containerTotals and keeps other buckets separate", () => {
    const lines: PrepPackLineInput[] = [
      makePackLine({
        orderId: 1,
        productName: "Marzipan",
        productCategory: "sweet",
        variantLabel: "1/4 kg",
        variantSortOrder: 1,
        quantity: 4,
      }),
      makePackLine({
        orderId: 2,
        productName: "Milkcream",
        productCategory: "sweet",
        variantLabel: "1/2 kg",
        variantSortOrder: 2,
        quantity: 5,
      }),
      makePackLine({
        orderId: 3,
        productName: "Plain Chocolates",
        productCategory: "chocolate",
        variantLabel: "1/4 kg",
        variantSortOrder: 1,
        quantity: 3,
      }),
      makePackLine({
        orderId: 4,
        productName: "Plain Chocolates",
        productCategory: "chocolate",
        variantLabel: "1 kg",
        variantSortOrder: 3,
        quantity: 2,
      }),
      makePackLine({
        orderId: 5,
        productName: "Dark Fruit Rum Cake",
        productCategory: "cake",
        variantLabel: "1/2 kg",
        variantSortOrder: 1,
        quantity: 6,
      }),
    ];

    const result = computePrepPacks(
      lines,
      { from: "2026-12-18", to: "2026-12-25" },
      1
    );

    expect(result.containerTotals).toEqual([
      {
        bucket: "sweets_chocolates",
        bucketLabel: "Sweets & chocolates",
        sizeLabel: "1/4 kg",
        toPack: 7,
        seasonTotal: 7,
      },
      {
        bucket: "sweets_chocolates",
        bucketLabel: "Sweets & chocolates",
        sizeLabel: "1/2 kg",
        toPack: 5,
        seasonTotal: 5,
      },
      {
        bucket: "sweets_chocolates",
        bucketLabel: "Sweets & chocolates",
        sizeLabel: "1 kg",
        toPack: 2,
        seasonTotal: 2,
      },
      {
        bucket: "cake",
        bucketLabel: "Cakes",
        sizeLabel: "1/2 kg",
        toPack: 6,
        seasonTotal: 6,
      },
    ]);
  });

  it("aggregates multi-line orders once in orderCount and contributors and splits box eggless modes per size", () => {
    const lines: PrepPackLineInput[] = [
      // Same order with two Marzipan 1/2 kg lines
      makePackLine({
        orderId: 20,
        orderNo: "XMAS26-020",
        customerName: "Fay",
        quantity: 2,
      }),
      makePackLine({
        orderId: 20,
        orderNo: "XMAS26-020",
        customerName: "Fay",
        quantity: 3,
      }),
      // Box lines: regular + eggless + mixed on same Small size
      makePackLine({
        orderId: 21,
        orderNo: "XMAS26-021",
        customerName: "Gita",
        variantId: 50,
        productName: "Assorted Sweets Box",
        productCategory: "box",
        productSortOrder: 50,
        variantLabel: "Small (approx. 1/2 kg)",
        variantSortOrder: 1,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        quantity: 2,
        egglessMode: "regular",
      }),
      makePackLine({
        orderId: 21,
        orderNo: "XMAS26-021",
        customerName: "Gita",
        variantId: 51,
        productName: "Assorted Sweets Box",
        productCategory: "box",
        productSortOrder: 50,
        variantLabel: "Small (approx. 1/2 kg)",
        variantSortOrder: 1,
        nameSnapshot: "Assorted Sweets Box (Eggless) Small (approx. 1/2 kg)",
        quantity: 1,
        egglessMode: "eggless",
      }),
      makePackLine({
        orderId: 22,
        orderNo: "XMAS26-022",
        customerName: "Hari",
        variantId: 50,
        productName: "Assorted Sweets Box",
        productCategory: "box",
        productSortOrder: 50,
        variantLabel: "Small (approx. 1/2 kg)",
        variantSortOrder: 1,
        nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
        quantity: 1,
        egglessMode: "mixed",
      }),
      // Custom one-off item
      makePackLine({
        orderId: 23,
        orderNo: "XMAS26-023",
        customerName: "Isha",
        variantId: null,
        productName: null,
        productCategory: null,
        productSortOrder: null,
        variantLabel: null,
        variantSortOrder: null,
        nameSnapshot: "Special Ribbon Tin",
        isCustomBox: false,
        quantity: 2,
        egglessMode: "regular",
      }),
    ];

    const result = computePrepPacks(
      lines,
      { from: "2026-12-18", to: "2026-12-25" },
      1
    );

    const marzipan = result.packGroups.find(
      (group) => group.productName === "Marzipan"
    );

    const marzipanHalf = marzipan?.sizes[0];
    expect(marzipanHalf?.toPack).toBe(5);
    expect(marzipanHalf?.orderCount).toBe(1);
    expect(marzipanHalf?.contributors).toEqual([
      {
        orderId: 20,
        orderNo: "XMAS26-020",
        customerName: "Fay",
        dueOn: "2026-12-20",
        quantity: 5,
        regularQuantity: 5,
        egglessQuantity: 0,
        mixedQuantity: 0,
      },
    ]);

    const box = result.packGroups.find(
      (group) => group.productName === "Assorted Sweets Box"
    );

    expect(box?.category).toBe("box");
    const boxSmall = box?.sizes[0];
    expect(boxSmall?.sizeLabel).toBe("Small (approx. 1/2 kg)");
    expect(boxSmall?.toPack).toBe(4);
    expect(boxSmall?.regularToPack).toBe(2);
    expect(boxSmall?.egglessToPack).toBe(1);
    expect(boxSmall?.mixedToPack).toBe(1);
    expect(boxSmall?.orderCount).toBe(2);
    expect(boxSmall?.contributors[0]).toEqual({
      orderId: 21,
      orderNo: "XMAS26-021",
      customerName: "Gita",
      dueOn: "2026-12-20",
      quantity: 3,
      regularQuantity: 2,
      egglessQuantity: 1,
      mixedQuantity: 0,
    });

    const customItem = result.packGroups.find(
      (group) => group.productName === "Special Ribbon Tin"
    );

    expect(customItem?.category).toBe("other");
    expect(customItem?.sizes[0]?.sizeLabel).toBe("Custom");
    expect(customItem?.sizes[0]?.toPack).toBe(2);
  });

  it("throws when range.from is after range.to", () => {
    expect(() =>
      computePrepPacks([], { from: "2026-12-25", to: "2026-12-18" }, 1)
    ).toThrow(RangeError);
  });
});

describe("collectUnlinkedPrepLines", () => {
  it("returns open unpacked lines with zero components in range or overdue, sorted by dueOn then orderNo", () => {
    const lines: PrepUnlinkedLineInput[] = [
      {
        lineId: 1,
        orderId: 10,
        orderNo: "XMAS26-010",
        customerName: "Asha",
        orderStatus: "open",
        dueOn: "2026-12-20",
        isPacked: false,
        nameSnapshot: "Christmas chocolate 1 kg",
        quantity: 1,
        componentCount: 0,
      },
      {
        lineId: 2,
        orderId: 11,
        orderNo: "XMAS26-005",
        customerName: "Bina",
        orderStatus: "open",
        dueOn: "2026-12-15",
        isPacked: false,
        nameSnapshot: "Ribbon basket",
        quantity: 2,
        componentCount: 0,
      },
      // Excluded: has components
      {
        lineId: 3,
        orderId: 12,
        orderNo: "XMAS26-012",
        customerName: "Cara",
        orderStatus: "open",
        dueOn: "2026-12-19",
        isPacked: false,
        nameSnapshot: "Marzipan 1/2 kg",
        quantity: 1,
        componentCount: 1,
      },
      // Excluded: already packed
      {
        lineId: 4,
        orderId: 13,
        orderNo: "XMAS26-013",
        customerName: "Dev",
        orderStatus: "open",
        dueOn: "2026-12-19",
        isPacked: true,
        nameSnapshot: "Gift card",
        quantity: 1,
        componentCount: 0,
      },
      // Excluded: completed or cancelled
      {
        lineId: 5,
        orderId: 14,
        orderNo: "XMAS26-014",
        customerName: "Esha",
        orderStatus: "completed",
        dueOn: "2026-12-19",
        isPacked: false,
        nameSnapshot: "Custom hamper",
        quantity: 1,
        componentCount: 0,
      },
      {
        lineId: 6,
        orderId: 15,
        orderNo: "XMAS26-015",
        customerName: "Fay",
        orderStatus: "cancelled",
        dueOn: "2026-12-19",
        isPacked: false,
        nameSnapshot: "Cancelled item",
        quantity: 1,
        componentCount: 0,
      },
      // Excluded: due after range.to
      {
        lineId: 7,
        orderId: 16,
        orderNo: "XMAS26-016",
        customerName: "Gita",
        orderStatus: "open",
        dueOn: "2026-12-26",
        isPacked: false,
        nameSnapshot: "Future custom item",
        quantity: 1,
        componentCount: 0,
      },
    ];

    const result = collectUnlinkedPrepLines(lines, {
      from: "2026-12-18",
      to: "2026-12-25",
    });

    expect(result).toEqual([
      {
        lineId: 2,
        orderId: 11,
        orderNo: "XMAS26-005",
        customerName: "Bina",
        dueOn: "2026-12-15",
        nameSnapshot: "Ribbon basket",
        quantity: 2,
      },
      {
        lineId: 1,
        orderId: 10,
        orderNo: "XMAS26-010",
        customerName: "Asha",
        dueOn: "2026-12-20",
        nameSnapshot: "Christmas chocolate 1 kg",
        quantity: 1,
      },
    ]);
  });
});
