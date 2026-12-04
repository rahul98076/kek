import type { StockUnit } from "./domain";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

const kgFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const TIME_24H_RE = /^(?<hour>[01]\d|2[0-3]):(?<minute>[0-5]\d)$/u;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats integer rupees using Indian digit grouping (e.g. `Rs. 1,25,000`).
 */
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

/**
 * Formats `YYYY-MM-DD` as `Sat 20 Dec` (DESIGN.md 8) using UTC calendar math.
 */
export const formatWeekdayShortDate = (isoDate: string): string => {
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

  const weekday = WEEKDAYS[date.getUTCDay()] ?? "";
  const day = date.getUTCDate();
  const month = MONTHS[date.getUTCMonth()] ?? "";

  return `${weekday} ${day} ${month}`;
};

/**
 * Formats 24-hour `HH:MM` as 12-hour time (e.g. `17:30` -> `5:30 PM`, `09:00` -> `9:00 AM`).
 */
export const formatTime12h = (time24: string): string => {
  const match = TIME_24H_RE.exec(time24.trim());

  if (match?.groups === undefined) {
    return time24;
  }

  const hour24 = Number(match.groups.hour);
  const minute = match.groups.minute ?? "00";
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  return `${hour12}:${minute} ${period}`;
};
