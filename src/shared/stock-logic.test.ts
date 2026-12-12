import { describe, expect, it } from "bun:test";

import {
  canPerformOrderAction,
  computeLineStockNeeds,
  computeStockOnHand,
  findPackedLinesToUnpack,
  getOrderEditLocks,
  hasLineStockFootprintChanged,
  parseStockQuantityInput,
} from "./stock-logic";
import type { OrderAction } from "./stock-logic";

describe("computeLineStockNeeds", () => {
  it("multiplies quantity by each component's quantityPerUnit", () => {
    expect(
      computeLineStockNeeds({
        quantity: 3,
        components: [
          { stockItemId: 10, quantityPerUnit: 150 },
          { stockItemId: 11, quantityPerUnit: 50 },
          { stockItemId: 12, quantityPerUnit: 2 },
        ],
      })
    ).toEqual([
      { stockItemId: 10, quantity: 450 },
      { stockItemId: 11, quantity: 150 },
      { stockItemId: 12, quantity: 6 },
    ]);
  });

  it("returns an empty array for custom one-off items without components", () => {
    expect(computeLineStockNeeds({ quantity: 2, components: [] })).toEqual([]);
  });

  it("throws when quantity × quantityPerUnit exceeds MAX_SAFE_INTEGER", () => {
    expect(() =>
      computeLineStockNeeds({
        quantity: 100_000_001,
        components: [{ stockItemId: 1, quantityPerUnit: 100_000_001 }],
      })
    ).toThrow(RangeError);
  });
});

describe("computeStockOnHand", () => {
  it("sums movement deltas per stock item including negative balances", () => {
    const onHand = computeStockOnHand([
      { stockItemId: 1, delta: 2000 },
      { stockItemId: 1, delta: -500 },
      { stockItemId: 1, delta: -250 },
      { stockItemId: 1, delta: 250 },
      { stockItemId: 2, delta: -1 },
      { stockItemId: 3, delta: 2 },
    ]);

    expect(onHand.get(1)).toBe(1500);
    expect(onHand.get(2)).toBe(-1);
    expect(onHand.get(3)).toBe(2);
    expect(onHand.get(99)).toBeUndefined();
  });
});

describe("canPerformOrderAction and getOrderEditLocks", () => {
  const allActions: OrderAction[] = [
    "pack_line",
    "unpack_line",
    "pack_all",
    "edit_line",
    "add_line",
    "remove_line",
    "complete",
    "reopen",
    "cancel",
    "restore",
  ];

  it("matches the 5.1 allowed action table for confirmed and packed orders", () => {
    for (const status of ["confirmed", "packed"] as const) {
      const allowed = allActions.filter((action) =>
        canPerformOrderAction(status, action)
      );

      expect(allowed).toEqual([
        "pack_line",
        "unpack_line",
        "pack_all",
        "edit_line",
        "add_line",
        "remove_line",
        "complete",
        "cancel",
      ]);

      expect(getOrderEditLocks(status)).toEqual({
        lockItems: false,
        lockPrices: false,
        lockOrderDetails: false,
        lockNotes: false,
        lockPayments: false,
      });
    }
  });

  it("allows only reopen and cancel on completed orders and locks items only", () => {
    const allowed = allActions.filter((action) =>
      canPerformOrderAction("completed", action)
    );

    expect(allowed).toEqual(["reopen", "cancel"]);
    expect(getOrderEditLocks("completed")).toEqual({
      lockItems: true,
      lockPrices: false,
      lockOrderDetails: false,
      lockNotes: false,
      lockPayments: false,
    });
  });

  it("allows only restore on cancelled orders and locks items, prices, and details", () => {
    const allowed = allActions.filter((action) =>
      canPerformOrderAction("cancelled", action)
    );

    expect(allowed).toEqual(["restore"]);
    expect(getOrderEditLocks("cancelled")).toEqual({
      lockItems: true,
      lockPrices: true,
      lockOrderDetails: true,
      lockNotes: false,
      lockPayments: false,
    });
  });
});

describe("hasLineStockFootprintChanged", () => {
  const baseLine = {
    variantId: 5,
    quantity: 2,
    components: [
      { stockItemId: 10, quantityPerUnit: 150 },
      { stockItemId: 11, quantityPerUnit: 50 },
    ],
  };

  it("returns false when variant, quantity, and components match regardless of component order", () => {
    expect(
      hasLineStockFootprintChanged(baseLine, {
        variantId: 5,
        quantity: 2,
        components: [
          { stockItemId: 11, quantityPerUnit: 50 },
          { stockItemId: 10, quantityPerUnit: 150 },
        ],
      })
    ).toBe(false);
  });

  it("returns true when variant, quantity, or any component changes", () => {
    expect(
      hasLineStockFootprintChanged(baseLine, { ...baseLine, variantId: 6 })
    ).toBe(true);
    expect(
      hasLineStockFootprintChanged(baseLine, { ...baseLine, quantity: 3 })
    ).toBe(true);
    expect(
      hasLineStockFootprintChanged(baseLine, {
        ...baseLine,
        components: [
          { stockItemId: 10, quantityPerUnit: 200 },
          { stockItemId: 11, quantityPerUnit: 50 },
        ],
      })
    ).toBe(true);
    expect(
      hasLineStockFootprintChanged(baseLine, {
        ...baseLine,
        components: [{ stockItemId: 10, quantityPerUnit: 150 }],
      })
    ).toBe(true);
    expect(
      hasLineStockFootprintChanged(
        { variantId: null, quantity: 1, isEggless: false, components: [] },
        { variantId: null, quantity: 1, isEggless: true, components: [] }
      )
    ).toBe(true);
  });
});

describe("findPackedLinesToUnpack", () => {
  const existingLines = [
    {
      id: 1,
      variantId: 10,
      nameSnapshot: "Marzipan 1/2 kg",
      quantity: 2,
      packedAt: 1_700_000_000_000,
      components: [{ stockItemId: 1, quantityPerUnit: 500 }],
    },
    {
      id: 2,
      variantId: 20,
      nameSnapshot: "Dark Fruit Rum Cake 1 kg",
      quantity: 1,
      packedAt: 1_700_000_000_000,
      components: [{ stockItemId: 2, quantityPerUnit: 1 }],
    },
    {
      id: 3,
      variantId: 30,
      nameSnapshot: "Nevries 1 dozen",
      quantity: 1,
      packedAt: null,
      components: [{ stockItemId: 3, quantityPerUnit: 12 }],
    },
  ];

  it("ignores price/note-only edits, unpacked line edits, and added lines", () => {
    const notices = findPackedLinesToUnpack(existingLines, [
      {
        id: 1,
        variantId: 10,
        quantity: 2,
        components: [{ stockItemId: 1, quantityPerUnit: 500 }],
      },
      {
        id: 2,
        variantId: 20,
        quantity: 1,
        components: [{ stockItemId: 2, quantityPerUnit: 1 }],
      },
      {
        id: 3,
        variantId: 30,
        quantity: 4,
        components: [{ stockItemId: 3, quantityPerUnit: 12 }],
      },
      {
        variantId: 40,
        quantity: 1,
        components: [{ stockItemId: 4, quantityPerUnit: 250 }],
      },
    ]);

    expect(notices).toEqual([]);
  });

  it("flags packed lines whose quantity/components changed or that were removed", () => {
    const notices = findPackedLinesToUnpack(existingLines, [
      {
        id: 1,
        variantId: 10,
        quantity: 3,
        components: [{ stockItemId: 1, quantityPerUnit: 500 }],
      },
      {
        id: 3,
        variantId: 30,
        quantity: 1,
        components: [{ stockItemId: 3, quantityPerUnit: 12 }],
      },
    ]);

    expect(notices).toEqual([
      {
        id: 1,
        nameSnapshot: "Marzipan 1/2 kg",
        quantity: 2,
        reason: "changed",
      },
      {
        id: 2,
        nameSnapshot: "Dark Fruit Rum Cake 1 kg",
        quantity: 1,
        reason: "removed",
      },
    ]);
  });
});

describe("parseStockQuantityInput", () => {
  it("converts decimal kg inputs into exact integer grams", () => {
    expect(parseStockQuantityInput("3.4", "g", "kg")).toEqual({
      ok: true,
      value: 3400,
    });
    expect(parseStockQuantityInput("0.9", "g", "kg")).toEqual({
      ok: true,
      value: 900,
    });
    expect(parseStockQuantityInput(".29", "g", "kg")).toEqual({
      ok: true,
      value: 290,
    });
    expect(parseStockQuantityInput("1.255", "g", "kg")).toEqual({
      ok: true,
      value: 1255,
    });
    expect(
      parseStockQuantityInput("-0.35", "g", "kg", { allowNegative: true })
    ).toEqual({
      ok: true,
      value: -350,
    });
  });

  it("rejects sub-gram precision, zero, and disallowed negatives", () => {
    expect(parseStockQuantityInput("1.2345", "g", "kg").ok).toBe(false);
    expect(parseStockQuantityInput("0", "g", "kg").ok).toBe(false);
    expect(parseStockQuantityInput("-1.5", "g", "kg").ok).toBe(false);
    expect(parseStockQuantityInput("900.5", "g", "g").ok).toBe(false);
    expect(parseStockQuantityInput("900", "g", "g")).toEqual({
      ok: true,
      value: 900,
    });
    expect(parseStockQuantityInput("6", "pc", "kg")).toEqual({
      ok: true,
      value: 6,
    });
  });
});
