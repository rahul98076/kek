import { formatRupees, formatWeekdayShortDate } from "../../../shared/format";
import { addDaysIso } from "../../../shared/order-logic";

const ISO_DATE_PARTS_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DUE_SLOT_RANK = new Map<string, number>([
  ["morning", 1],
  ["afternoon", 2],
  ["evening", 3],
  ["night", 4],
]);

export interface CalendarMonth {
  year: number;
  month: number;
}

export interface MonthGridCell {
  date: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export interface MonthGrid {
  year: number;
  month: number;
  cells: MonthGridCell[];
  rangeFrom: string;
  rangeTo: string;
}

export interface SortableCalendarOrder {
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  orderNo: string;
}

export interface SummarizableCalendarOrder {
  status: "open" | "completed" | "cancelled";
  derivedStatus: "confirmed" | "packed" | "completed" | "cancelled";
  money: {
    balance: number;
  };
}

export interface DayOrderSummary {
  activeCount: number;
  cancelledCount: number;
  packedCount: number;
  balanceDue: number;
}

export interface CalendarDateGroup<T> {
  date: string;
  orders: T[];
}

const formatUtcIsoDate = (date: Date): string => {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

export const parseIsoMonth = (isoDate: string): CalendarMonth | null => {
  const match = ISO_DATE_PARTS_RE.exec(isoDate);

  if (match?.groups === undefined) {
    return null;
  }

  const year = Number(match.groups.year);
  const month = Number(match.groups.month);

  if (month < 1 || month > 12) {
    return null;
  }

  return { year, month };
};

export const formatMonthStartIso = (month: CalendarMonth): string =>
  `${String(month.year).padStart(4, "0")}-${String(month.month).padStart(2, "0")}-01`;

export const shiftCalendarMonth = (
  current: CalendarMonth,
  deltaMonths: number
): CalendarMonth => {
  const shifted = new Date(
    Date.UTC(current.year, current.month - 1 + deltaMonths, 1)
  );

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
  };
};

export const formatMonthTitle = (year: number, month: number): string => {
  const monthName = MONTH_NAMES[month - 1] ?? "";

  return `${monthName} ${year}`;
};

/**
 * Builds a Mon–Sun calendar grid (35 or 42 cells) for the given year and 1-based month
 * using UTC calendar math so results never drift across browser time zones.
 */
export const buildMonthGrid = (year: number, month: number): MonthGrid => {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const firstWeekdayMon0 = (firstOfMonth.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalSlots = firstWeekdayMon0 + daysInMonth;
  const cellCount = totalSlots <= 35 ? 35 : 42;
  const cells: MonthGridCell[] = [];

  for (let index = 0; index < cellCount; index += 1) {
    const dayOffset = index - firstWeekdayMon0;
    const cellDate = new Date(Date.UTC(year, month - 1, 1 + dayOffset));

    cells.push({
      date: formatUtcIsoDate(cellDate),
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth:
        cellDate.getUTCFullYear() === year &&
        cellDate.getUTCMonth() === month - 1,
    });
  }

  return {
    year,
    month,
    cells,
    rangeFrom: cells[0]?.date ?? "",
    rangeTo: cells.at(-1)?.date ?? "",
  };
};

export const compareCalendarOrders = (
  left: SortableCalendarOrder,
  right: SortableCalendarOrder
): number => {
  if (left.dueOn !== right.dueOn) {
    return left.dueOn.localeCompare(right.dueOn);
  }

  const leftTimeTrimmed = left.dueTime?.trim() ?? "";
  const rightTimeTrimmed = right.dueTime?.trim() ?? "";
  const leftTime = leftTimeTrimmed.length > 0 ? leftTimeTrimmed : "99:99";
  const rightTime = rightTimeTrimmed.length > 0 ? rightTimeTrimmed : "99:99";

  if (leftTime !== rightTime) {
    return leftTime.localeCompare(rightTime);
  }

  const leftSlot = left.dueSlot?.trim().toLowerCase() ?? "";
  const rightSlot = right.dueSlot?.trim().toLowerCase() ?? "";

  const leftRank =
    leftSlot.length === 0 ? 9 : (DUE_SLOT_RANK.get(leftSlot) ?? 5);

  const rightRank =
    rightSlot.length === 0 ? 9 : (DUE_SLOT_RANK.get(rightSlot) ?? 5);

  if (leftRank !== rightRank) {
    return leftRank - rightRank;
  }

  return left.orderNo.localeCompare(right.orderNo);
};

export const sortDayOrders = <T extends SortableCalendarOrder>(
  orders: readonly T[]
): T[] => [...orders].toSorted(compareCalendarOrders);

export const groupOrdersByDate = <T extends SortableCalendarOrder>(
  orders: readonly T[]
): CalendarDateGroup<T>[] => {
  const byDate = new Map<string, T[]>();

  for (const order of orders) {
    const existing = byDate.get(order.dueOn);

    if (existing === undefined) {
      byDate.set(order.dueOn, [order]);
    } else {
      existing.push(order);
    }
  }

  return [...byDate.entries()]
    .toSorted(([leftDate], [rightDate]) => leftDate.localeCompare(rightDate))
    .map(([date, dayOrders]) => ({
      date,
      orders: sortDayOrders(dayOrders),
    }));
};

export const summarizeDayOrders = (
  orders: readonly SummarizableCalendarOrder[]
): DayOrderSummary => {
  let activeCount = 0;
  let cancelledCount = 0;
  let packedCount = 0;
  let balanceDue = 0;

  for (const order of orders) {
    if (order.status === "cancelled" || order.derivedStatus === "cancelled") {
      cancelledCount += 1;
      continue;
    }

    activeCount += 1;

    if (order.derivedStatus === "packed") {
      packedCount += 1;
    }

    if (order.money.balance > 0) {
      balanceDue += order.money.balance;
    }
  }

  return {
    activeCount,
    cancelledCount,
    packedCount,
    balanceDue,
  };
};

export const formatDaySummaryLine = (
  isoDate: string,
  summary: DayOrderSummary
): string => {
  const parts: string[] = [formatWeekdayShortDate(isoDate)];

  if (summary.activeCount > 0) {
    parts.push(
      summary.activeCount === 1 ? "1 order" : `${summary.activeCount} orders`
    );

    if (summary.packedCount > 0) {
      parts.push(`${summary.packedCount} packed`);
    }

    parts.push(
      summary.balanceDue > 0
        ? `${formatRupees(summary.balanceDue)} due`
        : "All paid"
    );
  }

  if (summary.cancelledCount > 0) {
    parts.push(`${summary.cancelledCount} cancelled`);
  }

  return parts.join(" · ");
};

export const formatRelativeDayLabel = (
  isoDate: string,
  todayIso: string
): string => {
  const formatted = formatWeekdayShortDate(isoDate);

  if (isoDate === todayIso) {
    return `Today · ${formatted}`;
  }

  if (isoDate === addDaysIso(todayIso, 1)) {
    return `Tomorrow · ${formatted}`;
  }

  return formatted;
};

export const formatCompactOrderItems = (
  lines: readonly { quantity: number; nameSnapshot: string }[],
  maxItems = 3
): string => {
  if (lines.length === 0) {
    return "";
  }

  const visible = lines
    .slice(0, maxItems)
    .map((line) => `${line.quantity} × ${line.nameSnapshot}`)
    .join(", ");

  const remaining = lines.length - maxItems;

  return remaining > 0 ? `${visible}, +${remaining} more` : visible;
};
