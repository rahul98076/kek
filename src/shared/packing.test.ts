import { describe, expect, it } from "bun:test";

import {
  buildPackingGrid,
  filterAndSortPackingOrders,
  formatBoxContentsDiff,
  formatShortPackingHeader,
  getPackingLineKey,
} from "./packing";
import type { PackingFilters, PackingLine, PackingOrder } from "./packing";
import { computePrepPacks } from "./prep";
import type { PrepPackLineInput } from "./prep";

const makeLine = (
  overrides: Partial<PackingLine> & Pick<PackingLine, "id" | "nameSnapshot">
): PackingLine => {
  const base: Omit<PackingLine, "packKey"> = {
    variantId: 10,
    quantity: 1,
    isEggless: false,
    isCustomBox: false,
    isBox: false,
    egglessMode: "regular",
    notes: null,
    packedAt: null,
    sortOrder: 0,
    productName: "Marzipan",
    productCategory: "sweet",
    productSortOrder: 10,
    variantLabel: "1/2 kg",
    variantSortOrder: 2,
    components: [
      {
        stockItemId: 5,
        stockItemName: "Marzipan",
        stockItemUnit: "g",
        quantityPerUnit: 500,
      },
    ],
    recipeComponents: null,
    ...overrides,
  };

  return {
    ...base,
    packKey: overrides.packKey ?? getPackingLineKey(base),
  };
};

const makeOrder = (
  overrides: Partial<PackingOrder> &
    Pick<PackingOrder, "id" | "orderNo" | "customerName" | "dueOn" | "lines">
): PackingOrder => ({
  customerId: overrides.id * 10,
  customerPhone: null,
  customerAltPhone: null,
  dueTime: null,
  dueSlot: null,
  fulfilment: "pickup",
  status: "open",
  derivedStatus: overrides.lines.every((line) => line.packedAt !== null)
    ? "packed"
    : "confirmed",
  updatedAt: 1_700_000_000_000,
  hasEggless: overrides.lines.some((line) => line.isEggless),
  specialRequests: null,
  remarks: null,
  ...overrides,
});

const DEFAULT_FILTERS: PackingFilters = {
  notPackedYet: true,
  egglessOnly: false,
  boxesOnly: false,
  search: "",
  itemKey: null,
};

describe("filterAndSortPackingOrders", () => {
  it("filters by status, date range, overdue unpacked rule, notPackedYet, eggless, boxes, search, and itemKey, and sorts by dueOn then orderNo", () => {
    const marzipanLine = makeLine({
      id: 1,
      nameSnapshot: "Marzipan 1/2 kg",
      quantity: 2,
    });

    const egglessLine = makeLine({
      id: 2,
      variantId: 11,
      nameSnapshot: "Marzipan (Eggless) 1/2 kg",
      isEggless: true,
      egglessMode: "eggless",
      quantity: 1,
    });

    const boxLine = makeLine({
      id: 3,
      variantId: 50,
      nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
      isBox: true,
      productName: "Assorted Sweets Box",
      productCategory: "box",
      productSortOrder: 50,
      variantLabel: "Small (approx. 1/2 kg)",
      variantSortOrder: 1,
      quantity: 3,
    });

    const orders: PackingOrder[] = [
      // Overdue with unpacked line -> INCLUDED
      makeOrder({
        id: 1,
        orderNo: "XMAS26-005",
        customerName: "Asha",
        customerPhone: "9820012345",
        dueOn: "2026-12-15",
        lines: [marzipanLine],
      }),
      // Overdue but fully packed -> EXCLUDED
      makeOrder({
        id: 2,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        dueOn: "2026-12-14",
        lines: [{ ...marzipanLine, id: 20, packedAt: 1_700_000_000_000 }],
      }),
      // In range, unpacked, eggless + box -> INCLUDED
      makeOrder({
        id: 3,
        orderNo: "XMAS26-010",
        customerName: "Cara",
        dueOn: "2026-12-20",
        lines: [egglessLine, boxLine],
      }),
      // In range, same dueOn as order 3, earlier orderNo -> sorts BEFORE order 3
      makeOrder({
        id: 4,
        orderNo: "XMAS26-008",
        customerName: "Dev",
        dueOn: "2026-12-20",
        lines: [
          makeLine({ id: 40, nameSnapshot: "Marzipan 1/2 kg", quantity: 1 }),
        ],
      }),
      // In range, fully packed -> hidden by default notPackedYet=true, shown when false
      makeOrder({
        id: 5,
        orderNo: "XMAS26-011",
        customerName: "Esha",
        dueOn: "2026-12-21",
        lines: [{ ...marzipanLine, id: 50, packedAt: 1_700_000_000_000 }],
      }),
      // Completed / Cancelled / Future -> always EXCLUDED
      makeOrder({
        id: 6,
        orderNo: "XMAS26-012",
        customerName: "Fay",
        dueOn: "2026-12-19",
        status: "completed",
        derivedStatus: "completed",
        lines: [marzipanLine],
      }),
      makeOrder({
        id: 7,
        orderNo: "XMAS26-013",
        customerName: "Gita",
        dueOn: "2026-12-19",
        status: "cancelled",
        derivedStatus: "cancelled",
        lines: [marzipanLine],
      }),
      makeOrder({
        id: 8,
        orderNo: "XMAS26-014",
        customerName: "Hari",
        dueOn: "2026-12-28",
        lines: [marzipanLine],
      }),
    ];

    const range = { from: "2026-12-18", to: "2026-12-25" };

    const defaultResult = filterAndSortPackingOrders(
      orders,
      range,
      DEFAULT_FILTERS
    );

    expect(defaultResult.orders.map((order) => order.orderNo)).toEqual([
      "XMAS26-005",
      "XMAS26-008",
      "XMAS26-010",
    ]);
    expect(defaultResult.summary).toEqual({
      ordersToPack: 3,
      itemsToPack: 7,
      packedOrders: 1,
    });

    const withPacked = filterAndSortPackingOrders(orders, range, {
      ...DEFAULT_FILTERS,
      notPackedYet: false,
    });

    expect(withPacked.orders.map((order) => order.orderNo)).toEqual([
      "XMAS26-005",
      "XMAS26-008",
      "XMAS26-010",
      "XMAS26-011",
    ]);

    const eggless = filterAndSortPackingOrders(orders, range, {
      ...DEFAULT_FILTERS,
      egglessOnly: true,
    });

    expect(eggless.orders.map((order) => order.orderNo)).toEqual([
      "XMAS26-010",
    ]);

    const boxes = filterAndSortPackingOrders(orders, range, {
      ...DEFAULT_FILTERS,
      boxesOnly: true,
    });

    expect(boxes.orders.map((order) => order.orderNo)).toEqual(["XMAS26-010"]);

    const byPhone = filterAndSortPackingOrders(orders, range, {
      ...DEFAULT_FILTERS,
      search: "012345",
    });

    expect(byPhone.orders.map((order) => order.orderNo)).toEqual([
      "XMAS26-005",
    ]);

    const byItem = filterAndSortPackingOrders(orders, range, {
      ...DEFAULT_FILTERS,
      itemKey: boxLine.packKey,
    });

    expect(byItem.orders.map((order) => order.orderNo)).toEqual(["XMAS26-010"]);

    // Order where selected item is packed, while another line is unpacked
    const partiallyPackedOrders: PackingOrder[] = [
      makeOrder({
        id: 99,
        orderNo: "XMAS26-099",
        customerName: "Isha",
        dueOn: "2026-12-20",
        lines: [
          { ...marzipanLine, id: 901, packedAt: 1_700_000_000_000 },
          { ...boxLine, id: 902, packedAt: null },
        ],
      }),
    ];

    expect(
      filterAndSortPackingOrders(partiallyPackedOrders, range, {
        ...DEFAULT_FILTERS,
        notPackedYet: true,
        itemKey: marzipanLine.packKey,
      }).orders
    ).toEqual([]);

    expect(
      filterAndSortPackingOrders(partiallyPackedOrders, range, {
        ...DEFAULT_FILTERS,
        notPackedYet: false,
        itemKey: marzipanLine.packKey,
      }).orders.map((order) => order.orderNo)
    ).toEqual(["XMAS26-099"]);
  });
});

describe("buildPackingGrid", () => {
  it("matches computePrepPacks to-pack counts per item+size column for the same range", () => {
    const range = { from: "2026-12-18", to: "2026-12-25" };

    const orders: PackingOrder[] = [
      makeOrder({
        id: 1,
        orderNo: "XMAS26-001",
        customerName: "Asha",
        dueOn: "2026-12-16",
        lines: [
          makeLine({
            id: 101,
            variantId: 10,
            nameSnapshot: "Marzipan 1/2 kg",
            quantity: 2,
          }),
          makeLine({
            id: 102,
            variantId: 11,
            nameSnapshot: "Marzipan (Eggless) 1/2 kg",
            isEggless: true,
            egglessMode: "eggless",
            quantity: 1,
          }),
        ],
      }),
      makeOrder({
        id: 2,
        orderNo: "XMAS26-002",
        customerName: "Bina",
        dueOn: "2026-12-20",
        lines: [
          makeLine({
            id: 103,
            variantId: 10,
            nameSnapshot: "Marzipan 1/2 kg",
            quantity: 3,
          }),
          // Already packed line: should appear in cell as packed, NOT in toPackTotal
          makeLine({
            id: 104,
            variantId: 10,
            nameSnapshot: "Marzipan 1/2 kg",
            quantity: 4,
            packedAt: 1_700_000_000_000,
          }),
          makeLine({
            id: 105,
            variantId: 50,
            nameSnapshot: "Assorted Sweets Box Small (approx. 1/2 kg)",
            isBox: true,
            productName: "Assorted Sweets Box",
            productCategory: "box",
            productSortOrder: 50,
            variantLabel: "Small (approx. 1/2 kg)",
            variantSortOrder: 1,
            quantity: 2,
          }),
          makeLine({
            id: 106,
            variantId: 51,
            nameSnapshot:
              "Assorted Sweets Box (Eggless) Small (approx. 1/2 kg)",
            isBox: true,
            isEggless: true,
            egglessMode: "eggless",
            productName: "Assorted Sweets Box",
            productCategory: "box",
            productSortOrder: 50,
            variantLabel: "Small (approx. 1/2 kg)",
            variantSortOrder: 1,
            quantity: 1,
          }),
        ],
      }),
    ];

    const filtered = filterAndSortPackingOrders(orders, range, {
      ...DEFAULT_FILTERS,
      notPackedYet: false,
    });

    const grid = buildPackingGrid(filtered.orders, range);

    const prepPackLines: PrepPackLineInput[] = orders.flatMap((order) =>
      order.lines.map((line) => ({
        orderId: order.id,
        orderNo: order.orderNo,
        customerName: order.customerName,
        orderStatus: order.status,
        seasonId: 1,
        dueOn: order.dueOn,
        isPacked: line.packedAt !== null,
        quantity: line.quantity,
        variantId: line.variantId,
        productName: line.productName,
        productCategory: line.productCategory,
        productSortOrder: line.productSortOrder,
        variantLabel: line.variantLabel,
        variantSortOrder: line.variantSortOrder,
        nameSnapshot: line.nameSnapshot,
        isCustomBox: line.isCustomBox,
        egglessMode: line.egglessMode,
      }))
    );

    const prepPacks = computePrepPacks(prepPackLines, range, 1);

    const prepToPackByKey = new Map<string, number>();

    for (const group of prepPacks.packGroups) {
      for (const size of group.sizes) {
        prepToPackByKey.set(size.key, size.toPack);
      }
    }

    expect(grid.columns.length).toBe(4);

    // Sum grid columns by Prep packKey: regular + eggless boxes split in grid
    // and sum to Prep's combined size total.
    const gridToPackByPackKey = new Map<string, number>();

    for (const column of grid.columns) {
      gridToPackByPackKey.set(
        column.packKey,
        (gridToPackByPackKey.get(column.packKey) ?? 0) + column.toPackTotal
      );
    }

    for (const [packKey, total] of gridToPackByPackKey) {
      expect(prepToPackByKey.get(packKey)).toBe(total);
    }

    expect(grid.rows[0]?.isOverdue).toBe(true);
    expect(grid.rows[1]?.isOverdue).toBe(false);
    expect(grid.columns.map((column) => column.shortLabel)).toEqual([
      "Marzipan ½ kg",
      "Marzipan (Eggless) ½ kg",
      "Assorted Sweets Box Small",
      "Assorted Sweets Box (Eggless) Small",
    ]);
  });
});

describe("formatBoxContentsDiff and formatShortPackingHeader", () => {
  it("formats edited assorted box diff text and returns null for unedited boxes", () => {
    const boxCake = {
      stockItemId: 1,
      stockItemName: "Box Dark Fruit Cake",
      stockItemUnit: "g" as const,
      quantityPerUnit: 150,
    };

    const marzipan = {
      stockItemId: 2,
      stockItemName: "Marzipan",
      stockItemUnit: "g" as const,
      quantityPerUnit: 50,
    };

    const nevries = {
      stockItemId: 3,
      stockItemName: "Nevries",
      stockItemUnit: "pc" as const,
      quantityPerUnit: 2,
    };

    const recipe = [boxCake, marzipan, nevries];

    expect(
      formatBoxContentsDiff({
        variantId: 50,
        isCustomBox: false,
        isBox: true,
        components: recipe,
        recipeComponents: recipe,
      })
    ).toBeNull();

    expect(
      formatBoxContentsDiff({
        variantId: 50,
        isCustomBox: false,
        isBox: true,
        components: [
          boxCake,
          { ...marzipan, quantityPerUnit: 75 },
          {
            stockItemId: 4,
            stockItemName: "Milkcream",
            stockItemUnit: "g",
            quantityPerUnit: 100,
          },
        ],
        recipeComponents: recipe,
      })
    ).toBe("Marzipan 75 g (std 50 g) · + Milkcream 100 g · no Nevries");

    expect(
      formatBoxContentsDiff({
        variantId: null,
        isCustomBox: true,
        isBox: true,
        components: [
          {
            stockItemId: 4,
            stockItemName: "Milkcream",
            stockItemUnit: "g",
            quantityPerUnit: 250,
          },
          {
            stockItemId: 2,
            stockItemName: "Marzipan",
            stockItemUnit: "g",
            quantityPerUnit: 250,
          },
        ],
        recipeComponents: null,
      })
    ).toBe("Milkcream 250 g · Marzipan 250 g");
  });

  it("formats compact headers with unicode fractions", () => {
    expect(formatShortPackingHeader("Marzipan", "1/2 kg", "regular")).toBe(
      "Marzipan ½ kg"
    );
    expect(formatShortPackingHeader("Marzipan", "1/4 kg", "eggless")).toBe(
      "Marzipan (Eggless) ¼ kg"
    );
    expect(
      formatShortPackingHeader(
        "Assorted Sweets Box",
        "Small (approx. 1/2 kg)",
        "regular"
      )
    ).toBe("Assorted Sweets Box Small");
  });
});
