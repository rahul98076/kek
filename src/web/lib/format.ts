import type { StockUnit } from "../../shared/domain";
import { todayInKolkata } from "../../shared/order-logic";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

const kgFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const shortDateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const dayMonthFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

export const formatRupees = (amount: number): string =>
  amount < 0
    ? `-Rs. ${inrFormatter.format(Math.abs(amount))}`
    : `Rs. ${inrFormatter.format(amount)}`;

/**
 * Formats weights and counts for display (DESIGN.md 6.1):
 * grams of 1000 or more (by magnitude) show as kg with up to 2 decimals.
 */
export const formatQuantity = (quantity: number, unit: StockUnit): string => {
  if (unit === "g" && Math.abs(quantity) >= 1000) {
    return `${kgFormatter.format(quantity / 1000)} kg`;
  }

  return `${inrFormatter.format(quantity)} ${unit}`;
};

export const formatSignedQuantity = (
  delta: number,
  unit: StockUnit
): string => {
  const formatted = formatQuantity(Math.abs(delta), unit);

  if (delta > 0) {
    return `+${formatted}`;
  }

  if (delta < 0) {
    return `-${formatted}`;
  }

  return formatted;
};

export const formatTimestamp = (epochMs: number): string =>
  dateTimeFormatter.format(new Date(epochMs));

export const formatComponent = (
  quantity: number,
  unit: StockUnit,
  name: string
): string => `${formatQuantity(quantity, unit)} ${name}`;

export const formatShortDate = (isoDate: string): string => {
  const match = ISO_DATE_RE.exec(isoDate);

  if (match?.groups === undefined) {
    return isoDate;
  }

  const date = new Date(
    Date.UTC(
      Number(match.groups.year),
      Number(match.groups.month) - 1,
      Number(match.groups.day)
    )
  );

  return shortDateFormatter.format(date);
};

export const formatCompactDate = (isoDate: string): string => {
  const match = ISO_DATE_RE.exec(isoDate);

  if (match?.groups === undefined) {
    return isoDate;
  }

  const year = Number(match.groups.year);
  const currentYear = Number(todayInKolkata().slice(0, 4));

  const date = new Date(
    Date.UTC(year, Number(match.groups.month) - 1, Number(match.groups.day))
  );

  return year === currentYear
    ? dayMonthFormatter.format(date)
    : shortDateFormatter.format(date);
};

export const formatDueSchedule = (
  dueOn: string,
  dueTime: string | null,
  dueSlot: string | null
): string => {
  const parts = [formatShortDate(dueOn)];

  if (dueTime !== null && dueTime.length > 0) {
    parts.push(dueTime);
  }

  if (dueSlot !== null && dueSlot.length > 0) {
    parts.push(dueSlot);
  }

  return parts.join(" · ");
};

export const formatDateRange = (
  startsOn: string | null,
  endsOn: string | null
): string => {
  if (startsOn !== null && endsOn !== null) {
    return `${startsOn} to ${endsOn}`;
  }

  if (startsOn !== null) {
    return `From ${startsOn}`;
  }

  if (endsOn !== null) {
    return `Until ${endsOn}`;
  }

  return "No dates set";
};

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};
