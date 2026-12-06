import type { StockGroup, StockUnit } from "./domain";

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

const formatUnitWeightLabel = (grams: number): string => {
  if (grams === 250) {
    return "1/4 kg";
  }

  if (grams === 500) {
    return "1/2 kg";
  }

  if (grams === 1000) {
    return "1 kg";
  }

  return formatQuantity(grams, "g");
};

const getSingleComponentGrams = (component: {
  quantityPerUnit: number;
  unit: StockUnit;
  group?: StockGroup;
}): number | null => {
  if (component.unit === "g") {
    return component.quantityPerUnit;
  }

  if (component.unit === "pc" && component.quantityPerUnit === 1) {
    if (component.group === "cake_half") {
      return 500;
    }

    if (component.group === "cake_full") {
      return 1000;
    }
  }

  return null;
};

/**
 * Formats a total weight summary for multi-unit weight-based lines
 * (e.g. `8 × 1/2 kg = 4 kg`), or returns null when not applicable.
 */
export const formatLineWeightSummary = (line: {
  quantity: number;
  isBox?: boolean;
  isCustomBox?: boolean;
  components: readonly {
    quantityPerUnit: number;
    unit: StockUnit;
    group?: StockGroup;
  }[];
}): string | null => {
  if (
    line.quantity <= 1 ||
    line.isBox === true ||
    line.isCustomBox === true ||
    line.components.length !== 1
  ) {
    return null;
  }

  const [component] = line.components;

  if (component === undefined) {
    return null;
  }

  const gramsPerUnit = getSingleComponentGrams(component);

  if (gramsPerUnit === null || gramsPerUnit <= 0) {
    return null;
  }

  const totalGrams = line.quantity * gramsPerUnit;

  return `${inrFormatter.format(line.quantity)} × ${formatUnitWeightLabel(gramsPerUnit)} = ${formatQuantity(totalGrams, "g")}`;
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
