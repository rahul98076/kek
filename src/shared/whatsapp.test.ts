import { describe, expect, test } from "bun:test";

import { computeOrderMoney } from "./money";
import {
  buildWhatsAppSummary,
  buildWhatsAppUrl,
  toWhatsAppPhone,
} from "./whatsapp";
import type { WhatsAppOrderInput } from "./whatsapp";

const makeOrder = (
  overrides: Partial<WhatsAppOrderInput> = {}
): WhatsAppOrderInput => {
  const lines = overrides.lines ?? [
    {
      nameSnapshot: "Dark Fruit Rum Cake 1 kg",
      quantity: 2,
      unitPrice: 1550,
      isEggless: false,
      isCustomBox: false,
      components: [
        {
          stockItemName: "Dark Fruit Rum Cake 1 kg",
          stockItemUnit: "pc",
          quantityPerUnit: 1,
        },
      ],
    },
    {
      nameSnapshot: "Assorted Box Small",
      quantity: 1,
      unitPrice: 850,
      isEggless: false,
      isCustomBox: false,
      components: [
        {
          stockItemName: "Box Dark Fruit Cake",
          stockItemUnit: "g",
          quantityPerUnit: 150,
        },
        {
          stockItemName: "Marzipan",
          stockItemUnit: "g",
          quantityPerUnit: 50,
        },
        {
          stockItemName: "Nevries",
          stockItemUnit: "pc",
          quantityPerUnit: 2,
        },
      ],
    },
    {
      nameSnapshot: "Marzipan (Eggless) 1/4 kg",
      quantity: 1,
      unitPrice: 600,
      isEggless: true,
      isCustomBox: false,
      components: [
        {
          stockItemName: "Marzipan (Eggless)",
          stockItemUnit: "g",
          quantityPerUnit: 250,
        },
      ],
    },
  ];

  const money =
    overrides.money ??
    computeOrderMoney({
      lines,
      discount: null,
      deliveryFee: overrides.deliveryFee ?? null,
      deliveryFeeMode: overrides.deliveryFeeMode ?? null,
      payments: [{ amount: 2000 }],
    });

  return {
    orderNo: "XMAS26-042",
    dueOn: "2025-12-20",
    dueTime: null,
    dueSlot: "Evening",
    fulfilment: "pickup",
    deliveryFee: null,
    deliveryFeeMode: null,
    lines,
    money,
    ...overrides,
  };
};

describe("buildWhatsAppSummary", () => {
  test("matches DESIGN.md 8 shape with indented box contents", () => {
    const summary = buildWhatsAppSummary(makeOrder());

    expect(summary).toBe(
      [
        "Penny's Cakes — Order XMAS26-042",
        "Pickup: Sat 20 Dec, evening",
        "",
        "2 × Dark Fruit Rum Cake 1 kg — Rs. 3,100",
        "1 × Assorted Box Small — Rs. 850",
        "  • 150 g Box Dark Fruit Cake",
        "  • 50 g Marzipan",
        "  • 2 pc Nevries",
        "1 × Marzipan (Eggless) 1/4 kg — Rs. 600",
        "",
        "Total: Rs. 4,550",
        "Paid: Rs. 2,000",
        "Balance: Rs. 2,550",
        "",
        "Thank you!",
      ].join("\n")
    );
  });

  test("formats delivery, time + slot, discount, on-bill delivery fee, payment details, and custom header/footer", () => {
    const lines = [
      {
        nameSnapshot: "Custom Gift Hamper",
        quantity: 1,
        unitPrice: 120_000,
        isEggless: true,
        isCustomBox: true,
        components: [
          {
            stockItemName: "Marzipan (Eggless)",
            stockItemUnit: "g" as const,
            quantityPerUnit: 1250,
          },
        ],
      },
    ];

    const money = computeOrderMoney({
      lines,
      discount: 5000,
      deliveryFee: 250,
      deliveryFeeMode: "on_bill",
      payments: [{ amount: 50_000 }],
    });

    const summary = buildWhatsAppSummary(
      makeOrder({
        orderNo: "XMAS26-105",
        dueOn: "2026-12-24",
        dueTime: "17:30",
        dueSlot: "Evening",
        fulfilment: "delivery",
        deliveryFee: 250,
        deliveryFeeMode: "on_bill",
        lines,
        money,
      }),
      {
        businessName: "Penny's Kitchen",
        whatsappHeader: "Penny's Holiday Orders",
        paymentDetails: "UPI: pennycakes@upi",
        whatsappFooter: "Merry Christmas!",
      }
    );

    expect(summary).toBe(
      [
        "Penny's Holiday Orders — Order XMAS26-105",
        "Delivery: Thu 24 Dec, 5:30 PM, evening",
        "",
        "1 × Custom Gift Hamper (Eggless) — Rs. 1,20,000",
        "  • 1.25 kg Marzipan (Eggless)",
        "",
        "Discount: -Rs. 5,000",
        "Delivery: Rs. 250",
        "Total: Rs. 1,15,250",
        "Paid: Rs. 50,000",
        "Balance: Rs. 65,250",
        "",
        "UPI: pennycakes@upi",
        "",
        "Merry Christmas!",
      ].join("\n")
    );
  });

  test("notes delivery paid to rider without adding fee to total", () => {
    const lines = [
      {
        nameSnapshot: "Light Fruit Cake 1/2 kg",
        quantity: 1,
        unitPrice: 750,
        isEggless: false,
        isCustomBox: false,
        components: [
          {
            stockItemName: "Light Fruit Cake 1/2 kg",
            stockItemUnit: "pc" as const,
            quantityPerUnit: 1,
          },
        ],
      },
    ];

    const money = computeOrderMoney({
      lines,
      discount: null,
      deliveryFee: 120,
      deliveryFeeMode: "paid_to_rider",
      payments: [],
    });

    const summary = buildWhatsAppSummary(
      makeOrder({
        dueTime: "09:05",
        dueSlot: null,
        fulfilment: "delivery",
        deliveryFee: 120,
        deliveryFeeMode: "paid_to_rider",
        lines,
        money,
      }),
      { whatsappFooter: "" }
    );

    expect(summary).toContain("Delivery: Sat 20 Dec, 9:05 AM");
    expect(summary).toContain("Delivery: Rs. 120 (delivery paid to rider)");
    expect(summary).toContain("Total: Rs. 750");
    expect(summary).toContain("Paid: Rs. 0");
    expect(summary).toContain("Balance: Rs. 750");
    expect(summary).not.toContain("Thank you!");
  });

  test("shows Overpaid by Rs. X when paid exceeds total", () => {
    const lines = [
      {
        nameSnapshot: "Coconut Cake 1/2 kg",
        quantity: 1,
        unitPrice: 600,
        isEggless: false,
        isCustomBox: false,
        components: [],
      },
    ];

    const money = computeOrderMoney({
      lines,
      discount: null,
      deliveryFee: null,
      deliveryFeeMode: null,
      payments: [{ amount: 1000 }],
    });

    const summary = buildWhatsAppSummary(
      makeOrder({ dueSlot: null, lines, money })
    );

    expect(summary).toContain("Total: Rs. 600");
    expect(summary).toContain("Paid: Rs. 1,000");
    expect(summary).toContain("Overpaid by Rs. 400");
    expect(summary).not.toContain("Balance:");
  });

  test("preserves single-component menu box contents and marks eggless component substitutions", () => {
    const lines = [
      {
        nameSnapshot: "Assorted Box Small",
        quantity: 1,
        unitPrice: 850,
        isEggless: false,
        isCustomBox: false,
        isBox: true,
        components: [
          {
            stockItemName: "Box Dark Fruit Cake",
            stockItemUnit: "g" as const,
            stockItemIsEggless: true,
            quantityPerUnit: 300,
          },
        ],
      },
    ];

    const money = computeOrderMoney({
      lines,
      discount: null,
      deliveryFee: null,
      deliveryFeeMode: null,
      payments: [],
    });

    const summary = buildWhatsAppSummary(makeOrder({ lines, money }));

    expect(summary).toContain("  • 300 g Box Dark Fruit Cake (Eggless)");
  });
});

describe("buildWhatsAppUrl", () => {
  test("prefixes 10-digit Indian numbers with 91 and encodes text", () => {
    expect(toWhatsAppPhone("9876543210")).toBe("919876543210");
    expect(toWhatsAppPhone("+91 98765-43210")).toBe("919876543210");
    expect(toWhatsAppPhone("09876543210")).toBe("919876543210");
    expect(toWhatsAppPhone("12345")).toBeNull();
    expect(toWhatsAppPhone(null)).toBeNull();

    const url = buildWhatsAppUrl("9876543210", "Hello\nRs. 1,000");

    expect(url).toBe("https://wa.me/919876543210?text=Hello%0ARs.%201%2C000");
  });
});
