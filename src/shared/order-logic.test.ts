import { describe, expect, it } from "bun:test";

import {
  deriveOrderStatus,
  extractPhoneSearchDigits,
  findRepeatedOrderLines,
  formatOrderNo,
  hasSameVariantMultiset,
  normalizeName,
  normalizePhone,
  subtractDaysIso,
  todayInKolkata,
} from "./order-logic";

describe("deriveOrderStatus", () => {
  it("returns Packed when open, has at least one line, and every line is packed", () => {
    expect(
      deriveOrderStatus("open", [
        { packedAt: new Date(1_700_000_000_000) },
        { packedAt: new Date(1_700_000_100_000) },
      ])
    ).toBe("packed");
  });

  it("returns Confirmed when open and any line is unpacked or there are no lines", () => {
    expect(deriveOrderStatus("open", [])).toBe("confirmed");
    expect(
      deriveOrderStatus("open", [
        { packedAt: new Date(1_700_000_000_000) },
        { packedAt: null },
      ])
    ).toBe("confirmed");
  });

  it("returns Completed or Cancelled directly from stored status", () => {
    expect(deriveOrderStatus("completed", [{ packedAt: null }])).toBe(
      "completed"
    );
    expect(
      deriveOrderStatus("cancelled", [
        { packedAt: new Date(1_700_000_000_000) },
      ])
    ).toBe("cancelled");
  });
});

describe("normalizePhone", () => {
  it("strips non-digits and keeps the last 10 digits", () => {
    expect(normalizePhone("+91 55500-01234")).toBe("5550001234");
    expect(normalizePhone("05550001234")).toBe("5550001234");
    expect(normalizePhone("55500 01234")).toBe("5550001234");
    expect(normalizePhone("22334455")).toBe("22334455");
    expect(normalizePhone("   ---   ")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it("extracts normalized phone digits only for phone-like queries", () => {
    expect(extractPhoneSearchDigits("+91 55500-01234")).toBe("5550001234");
    expect(extractPhoneSearchDigits("01234")).toBe("01234");
    expect(extractPhoneSearchDigits("1/2")).toBeNull();
    expect(extractPhoneSearchDigits("1 kg")).toBeNull();
    expect(extractPhoneSearchDigits("XMAS26-001")).toBeNull();
  });
});

describe("normalizeName", () => {
  it("trims, lowercases, and collapses internal whitespace", () => {
    expect(normalizeName("  Test   User  ")).toBe("test user");
    expect(normalizeName("SAMPLE\t\nCUSTOMER")).toBe("sample customer");
  });
});

describe("formatOrderNo", () => {
  it("zero-pads sequence numbers to 3 digits and preserves 4+ digits", () => {
    expect(formatOrderNo("XMAS26", 1)).toBe("XMAS26-001");
    expect(formatOrderNo("XMAS26", 42)).toBe("XMAS26-042");
    expect(formatOrderNo("XMAS26", 999)).toBe("XMAS26-999");
    expect(formatOrderNo("XMAS26", 1000)).toBe("XMAS26-1000");
  });
});

describe("date helpers", () => {
  it("computes Asia/Kolkata date across UTC midnight boundaries", () => {
    // 2026-12-20T19:00:00Z is 2026-12-21T00:30:00+05:30 in Kolkata.
    expect(todayInKolkata(new Date("2026-12-20T19:00:00Z"))).toBe("2026-12-21");
    // 2026-12-20T18:00:00Z is 2026-12-20T23:30:00+05:30 in Kolkata.
    expect(todayInKolkata(new Date("2026-12-20T18:00:00Z"))).toBe("2026-12-20");
  });

  it("subtracts calendar days across month and year boundaries", () => {
    expect(subtractDaysIso("2027-01-02", 3)).toBe("2026-12-30");
    expect(subtractDaysIso("2026-12-20", 3)).toBe("2026-12-17");
  });
});

describe("hasSameVariantMultiset", () => {
  it("matches identical variant multisets regardless of line order or splits", () => {
    expect(
      hasSameVariantMultiset(
        [
          { variantId: 1, quantity: 2 },
          { variantId: 2, quantity: 1 },
        ],
        [
          { variantId: 2, quantity: 1 },
          { variantId: 1, quantity: 1 },
          { variantId: 1, quantity: 1 },
        ]
      )
    ).toBe(true);
  });

  it("does not match different quantities or custom items without variantId", () => {
    expect(
      hasSameVariantMultiset(
        [{ variantId: 1, quantity: 2 }],
        [{ variantId: 1, quantity: 3 }]
      )
    ).toBe(false);

    expect(
      hasSameVariantMultiset(
        [{ variantId: null, quantity: 1 }],
        [{ variantId: null, quantity: 1 }]
      )
    ).toBe(false);
  });
});

describe("findRepeatedOrderLines", () => {
  it("flags repeated menu variants by variantId and custom items by normalized name and eggless flag", () => {
    expect(
      findRepeatedOrderLines([
        { variantId: 10, nameSnapshot: "Nevries 1 dozen", isEggless: false },
        { variantId: 10, nameSnapshot: "Nevries 1 dozen", isEggless: false },
        { variantId: 10, nameSnapshot: "Nevries 1 dozen", isEggless: false },
        { variantId: 11, nameSnapshot: "Marzipan 250g", isEggless: false },
        { variantId: null, nameSnapshot: "Custom  Box", isEggless: true },
        { variantId: null, nameSnapshot: "custom box", isEggless: true },
        { variantId: null, nameSnapshot: "custom box", isEggless: false },
        { variantId: null, nameSnapshot: "custom box", isEggless: false },
      ])
    ).toEqual([
      { label: "Nevries 1 dozen", count: 3 },
      { label: "Custom  Box (Eggless)", count: 2 },
      { label: "custom box", count: 2 },
    ]);

    expect(
      findRepeatedOrderLines([
        { variantId: null, nameSnapshot: "Eggless sampler", isEggless: true },
        { variantId: null, nameSnapshot: "Eggless sampler", isEggless: true },
        { variantId: null, nameSnapshot: "Eggless sampler", isEggless: false },
        { variantId: null, nameSnapshot: "Eggless sampler", isEggless: false },
      ])
    ).toEqual([
      { label: "Eggless sampler (Eggless)", count: 2 },
      { label: "Eggless sampler (Regular)", count: 2 },
    ]);
  });

  it("ignores unique lines and blank custom line names", () => {
    expect(
      findRepeatedOrderLines([
        { variantId: 1, nameSnapshot: "Item A", isEggless: false },
        { variantId: 2, nameSnapshot: "Item B", isEggless: false },
        { variantId: null, nameSnapshot: "   ", isEggless: false },
        { variantId: null, nameSnapshot: "", isEggless: false },
      ])
    ).toEqual([]);
  });
});
