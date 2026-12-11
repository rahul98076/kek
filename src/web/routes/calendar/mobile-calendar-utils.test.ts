import { describe, expect, it } from "bun:test";

import {
  buildMonthGrid,
  formatCompactOrderItems,
  formatDaySummaryLine,
  formatMonthStartIso,
  formatMonthTitle,
  formatRelativeDayLabel,
  groupOrdersByDate,
  parseIsoMonth,
  shiftCalendarMonth,
  sortDayOrders,
  summarizeDayOrders,
} from "./mobile-calendar-utils";

describe("buildMonthGrid", () => {
  it("builds a 35-day Mon-Sun grid for December 2026 including leading and trailing days", () => {
    const grid = buildMonthGrid(2026, 12);

    // 2026-12-01 is Tuesday -> Mon 30 Nov is the first cell.
    expect(grid.cells).toHaveLength(35);
    expect(grid.rangeFrom).toBe("2026-11-30");
    expect(grid.rangeTo).toBe("2027-01-03");
    expect(grid.cells[0]).toEqual({
      date: "2026-11-30",
      dayNumber: 30,
      inCurrentMonth: false,
    });
    expect(grid.cells[1]).toEqual({
      date: "2026-12-01",
      dayNumber: 1,
      inCurrentMonth: true,
    });
    expect(grid.cells.at(-1)).toEqual({
      date: "2027-01-03",
      dayNumber: 3,
      inCurrentMonth: false,
    });
  });

  it("expands to 42 days when a month spans 6 Mon-Sun weeks", () => {
    // August 2026 starts on Saturday (offset 5) + 31 days = 36 slots -> 42 cells.
    const grid = buildMonthGrid(2026, 8);

    expect(grid.cells).toHaveLength(42);
    expect(grid.rangeFrom).toBe("2026-07-27");
    expect(grid.rangeTo).toBe("2026-09-06");
  });

  it("handles leap year February 2024 cleanly", () => {
    const grid = buildMonthGrid(2024, 2);

    expect(grid.cells).toHaveLength(35);
    expect(grid.cells.some((cell) => cell.date === "2024-02-29")).toBe(true);
    expect(grid.cells.filter((cell) => cell.inCurrentMonth).length).toBe(29);
  });

  it("rolls across year boundaries when shifting months", () => {
    expect(shiftCalendarMonth({ year: 2026, month: 12 }, 1)).toEqual({
      year: 2027,
      month: 1,
    });
    expect(shiftCalendarMonth({ year: 2026, month: 1 }, -1)).toEqual({
      year: 2025,
      month: 12,
    });
    expect(parseIsoMonth("2026-12-22")).toEqual({ year: 2026, month: 12 });
    expect(parseIsoMonth("not-a-date")).toBeNull();
    expect(parseIsoMonth("2026-13-01")).toBeNull();
    expect(formatMonthStartIso({ year: 2027, month: 1 })).toBe("2027-01-01");
    expect(formatMonthTitle(2026, 12)).toBe("December 2026");
  });
});

describe("sortDayOrders and groupOrdersByDate", () => {
  it("sorts timed orders chronologically before untimed slot orders, then by slot rank and orderNo", () => {
    const sorted = sortDayOrders([
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: null,
        orderNo: "DEMO-009",
      },
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "Night",
        orderNo: "DEMO-004",
      },
      {
        dueOn: "2026-12-22",
        dueTime: "17:30",
        dueSlot: "Evening",
        orderNo: "DEMO-003",
      },
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "Morning",
        orderNo: "DEMO-002",
      },
      {
        dueOn: "2026-12-22",
        dueTime: "09:00",
        dueSlot: "Morning",
        orderNo: "DEMO-005",
      },
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "Afternoon",
        orderNo: "DEMO-006",
      },
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "Evening",
        orderNo: "DEMO-001",
      },
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "Morning",
        orderNo: "DEMO-001A",
      },
    ]);

    expect(sorted.map((order) => order.orderNo)).toEqual([
      "DEMO-005",
      "DEMO-003",
      "DEMO-001A",
      "DEMO-002",
      "DEMO-006",
      "DEMO-001",
      "DEMO-004",
      "DEMO-009",
    ]);
  });

  it("falls through to orderNo when custom slots share the same rank", () => {
    const sorted = sortDayOrders([
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "After lunch",
        orderNo: "DEMO-002",
      },
      {
        dueOn: "2026-12-22",
        dueTime: null,
        dueSlot: "Late afternoon",
        orderNo: "DEMO-001",
      },
    ]);

    expect(sorted.map((order) => order.orderNo)).toEqual([
      "DEMO-001",
      "DEMO-002",
    ]);
  });

  it("groups orders chronologically by date and sorts within each date", () => {
    const groups = groupOrdersByDate([
      {
        dueOn: "2026-12-24",
        dueTime: null,
        dueSlot: "Evening",
        orderNo: "DEMO-010",
      },
      {
        dueOn: "2026-12-22",
        dueTime: "18:00",
        dueSlot: "Evening",
        orderNo: "DEMO-002",
      },
      {
        dueOn: "2026-12-22",
        dueTime: "10:00",
        dueSlot: "Morning",
        orderNo: "DEMO-001",
      },
    ]);

    expect(groups.map((group) => group.date)).toEqual([
      "2026-12-22",
      "2026-12-24",
    ]);
    expect(groups[0]?.orders.map((order) => order.orderNo)).toEqual([
      "DEMO-001",
      "DEMO-002",
    ]);
  });
});

describe("summarizeDayOrders and formatting helpers", () => {
  it("excludes cancelled orders from active totals, packed count, and balance due", () => {
    const summary = summarizeDayOrders([
      { status: "open", derivedStatus: "confirmed", money: { balance: 1200 } },
      { status: "open", derivedStatus: "packed", money: { balance: 400 } },
      {
        status: "completed",
        derivedStatus: "completed",
        money: { balance: 0 },
      },
      {
        status: "cancelled",
        derivedStatus: "cancelled",
        money: { balance: 9999 },
      },
    ]);

    expect(summary).toEqual({
      activeCount: 3,
      cancelledCount: 1,
      packedCount: 1,
      balanceDue: 1600,
    });
    expect(formatDaySummaryLine("2026-12-22", summary)).toBe(
      "Tue 22 Dec · 3 orders · 1 packed · Rs. 1,600 due · 1 cancelled"
    );
  });

  it("shows All paid and omits packed count when zero", () => {
    const summary = summarizeDayOrders([
      { status: "open", derivedStatus: "confirmed", money: { balance: 0 } },
    ]);

    expect(formatDaySummaryLine("2026-12-22", summary)).toBe(
      "Tue 22 Dec · 1 order · All paid"
    );
  });

  it("formats Today, Tomorrow, and regular dates cleanly", () => {
    expect(formatRelativeDayLabel("2026-12-11", "2026-12-11")).toBe(
      "Today · Fri 11 Dec"
    );
    expect(formatRelativeDayLabel("2026-12-12", "2026-12-11")).toBe(
      "Tomorrow · Sat 12 Dec"
    );
    expect(formatRelativeDayLabel("2026-12-14", "2026-12-11")).toBe(
      "Mon 14 Dec"
    );
  });

  it("truncates long item lists with +N more", () => {
    expect(
      formatCompactOrderItems(
        [
          { quantity: 2, nameSnapshot: "Sample Cake A" },
          { quantity: 1, nameSnapshot: "Sample Box B" },
          { quantity: 3, nameSnapshot: "Sample Sweet C" },
          { quantity: 1, nameSnapshot: "Sample Treat D" },
        ],
        2
      )
    ).toBe("2 × Sample Cake A, 1 × Sample Box B, +2 more");
  });
});
