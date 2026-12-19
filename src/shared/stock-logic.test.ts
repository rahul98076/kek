import { describe, expect, it } from "bun:test";

import { adjustStockSchema, convertStockSchema, logBatchSchema } from "./stock";
import {
  canPerformOrderAction,
  checkLargeGramEntry,
  computeLineStockNeeds,
  computeStockOnHand,
  findPackedLinesToUnpack,
  getLargeWeightWarning,
  getOrderEditLocks,
  groupMovementsByKolkataDay,
  hasLineStockFootprintChanged,
  isLargeGramOnHand,
  parseStockQuantityInput,
  summarizeStockHistory,
  toKolkataIsoDate,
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

describe("summarizeStockHistory", () => {
  it("computes newest-first running balances and preserves the made - packed + adjusted === onHand invariant", () => {
    const result = summarizeStockHistory([
      { id: 1, delta: 1200, reason: "batch" as const },
      { id: 2, delta: -500, reason: "pack" as const },
      { id: 3, delta: -500, reason: "pack" as const },
      { id: 4, delta: -250, reason: "pack" as const },
      { id: 5, delta: 250, reason: "unpack" as const },
      { id: 6, delta: -100, reason: "adjust" as const },
      { id: 7, delta: -200, reason: "pack" as const },
      { id: 8, delta: 50, reason: "restock_cancel" as const },
      { id: 9, delta: 150, reason: "convert" as const },
    ]);

    expect(result.summary).toEqual({
      onHand: 100,
      madeTotal: 1200,
      packedNet: 1150,
      adjustedNet: 50,
    });

    expect(
      result.summary.madeTotal -
        result.summary.packedNet +
        result.summary.adjustedNet
    ).toBe(result.summary.onHand);

    expect(
      result.entries.map((entry) => ({
        id: entry.id,
        balanceAfter: entry.balanceAfter,
      }))
    ).toEqual([
      { id: 9, balanceAfter: 100 },
      { id: 8, balanceAfter: -50 },
      { id: 7, balanceAfter: -100 },
      { id: 6, balanceAfter: 100 },
      { id: 5, balanceAfter: 200 },
      { id: 4, balanceAfter: -50 },
      { id: 3, balanceAfter: 200 },
      { id: 2, balanceAfter: 700 },
      { id: 1, balanceAfter: 1200 },
    ]);
  });

  it("handles empty history and avoids negative zero for packedNet", () => {
    const result = summarizeStockHistory([]);

    expect(result.summary).toEqual({
      onHand: 0,
      madeTotal: 0,
      packedNet: 0,
      adjustedNet: 0,
    });
    expect(Object.is(result.summary.packedNet, -0)).toBe(false);
    expect(result.entries).toEqual([]);
  });

  it("handles negative ending balance when packed exceeds logged batches", () => {
    const result = summarizeStockHistory([
      { id: 1, delta: 500, reason: "batch" as const },
      { id: 2, delta: -750, reason: "pack" as const },
    ]);

    expect(result.summary).toEqual({
      onHand: -250,
      madeTotal: 500,
      packedNet: 750,
      adjustedNet: 0,
    });
    expect(
      result.summary.madeTotal -
        result.summary.packedNet +
        result.summary.adjustedNet
    ).toBe(result.summary.onHand);
    expect(result.entries[0]?.balanceAfter).toBe(-250);
    expect(result.entries[1]?.balanceAfter).toBe(500);
  });
});

describe("toKolkataIsoDate and groupMovementsByKolkataDay", () => {
  it("groups timestamps by Asia/Kolkata calendar day across UTC midnight", () => {
    // 2026-12-11T18:29:59.999Z === 2026-12-11 23:59:59.999 IST
    const justBeforeIstMidnight = Date.parse("2026-12-11T18:29:59.999Z");
    // 2026-12-11T18:30:00.000Z === 2026-12-12 00:00:00.000 IST
    const exactlyIstMidnight = Date.parse("2026-12-11T18:30:00.000Z");
    // 2026-12-12T04:00:00.000Z === 2026-12-12 09:30:00.000 IST
    const nextMorningIst = Date.parse("2026-12-12T04:00:00.000Z");

    expect(toKolkataIsoDate(justBeforeIstMidnight)).toBe("2026-12-11");
    expect(toKolkataIsoDate(exactlyIstMidnight)).toBe("2026-12-12");
    expect(toKolkataIsoDate(nextMorningIst)).toBe("2026-12-12");

    const grouped = groupMovementsByKolkataDay([
      { id: 3, createdAt: nextMorningIst },
      { id: 2, createdAt: exactlyIstMidnight },
      { id: 1, createdAt: justBeforeIstMidnight },
    ]);

    expect(grouped).toEqual([
      {
        date: "2026-12-12",
        items: [
          { id: 3, createdAt: nextMorningIst },
          { id: 2, createdAt: exactlyIstMidnight },
        ],
      },
      {
        date: "2026-12-11",
        items: [{ id: 1, createdAt: justBeforeIstMidnight }],
      },
    ]);
  });
});

describe("kg/g safety checks and stock schemas", () => {
  it("blocks gram entries over 100 kg unless confirmLarge is true", () => {
    expect(checkLargeGramEntry("g", 100_000).ok).toBe(true);
    expect(checkLargeGramEntry("g", -100_000).ok).toBe(true);

    const rejected = checkLargeGramEntry("g", 150_000);
    expect(rejected.ok).toBe(false);

    const rejectedNegative = checkLargeGramEntry("g", -2_250_000);
    expect(rejectedNegative.ok).toBe(false);

    expect(checkLargeGramEntry("g", 2_250_000, true).ok).toBe(true);
    expect(checkLargeGramEntry("g", -150_000, true).ok).toBe(true);
    expect(checkLargeGramEntry("pc", 500_000).ok).toBe(true);
  });

  it("flags gram on-hand quantities of 100 kg or more", () => {
    expect(isLargeGramOnHand("g", 99_999)).toBe(false);
    expect(isLargeGramOnHand("g", 100_000)).toBe(true);
    expect(isLargeGramOnHand("g", 2_250_000)).toBe(true);
    expect(isLargeGramOnHand("g", -150_000)).toBe(true);
    expect(isLargeGramOnHand("pc", 200_000)).toBe(false);
  });

  it("returns kg-to-g warning for kg inputs >= 100 and over-limit warning for g inputs > 100 kg", () => {
    expect(
      getLargeWeightWarning("g", "kg", { ok: true, value: 99_999 })
    ).toBeNull();
    expect(
      getLargeWeightWarning("g", "kg", { ok: true, value: 100_000 })
    ).toEqual({
      kind: "kg_maybe_grams",
      grams: 100_000,
      kgDisplay: "100",
      suggestedGrams: 100,
    });
    expect(
      getLargeWeightWarning("g", "kg", { ok: true, value: 2_250_000 })
    ).toEqual({
      kind: "kg_maybe_grams",
      grams: 2_250_000,
      kgDisplay: "2,250",
      suggestedGrams: 2250,
    });
    expect(
      getLargeWeightWarning("g", "kg", { ok: true, value: 150_500 })
    ).toEqual({
      kind: "kg_maybe_grams",
      grams: 150_500,
      kgDisplay: "150.5",
      suggestedGrams: null,
    });
    expect(
      getLargeWeightWarning("g", "g", { ok: true, value: 100_000 })
    ).toBeNull();
    expect(
      getLargeWeightWarning("g", "g", { ok: true, value: 150_000 })
    ).toEqual({
      kind: "grams_over_limit",
      grams: 150_000,
      kgDisplay: "150",
      suggestedGrams: null,
    });
    expect(
      getLargeWeightWarning("pc", "kg", { ok: true, value: 2_250_000 })
    ).toBeNull();
  });

  it("accepts optional confirmLarge on batch, adjust, and convert schemas", () => {
    expect(
      logBatchSchema.parse({
        stockItemId: 1,
        quantity: 2_250_000,
        confirmLarge: true,
      }).confirmLarge
    ).toBe(true);
    expect(
      adjustStockSchema.parse({
        stockItemId: 1,
        delta: -150_000,
        note: "Fix mistake",
        confirmLarge: true,
      }).confirmLarge
    ).toBe(true);
    expect(
      convertStockSchema.parse({
        fromStockItemId: 1,
        fromQuantity: 150_000,
        toStockItemId: 2,
        toQuantity: 150_000,
        confirmLarge: true,
      }).confirmLarge
    ).toBe(true);
  });
});
