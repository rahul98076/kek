import type { StockUnit } from "../../shared/domain";
import { formatQuantity } from "../../shared/format";
import { subtractDaysIso, todayInKolkata } from "../../shared/order-logic";

export { formatQuantity, formatRupees } from "../../shared/format";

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

const weekdayDayMonthFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const weekdayDayMonthYearFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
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

const timeOnlyFormatter = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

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

export const formatTimeOnly = (epochMs: number): string =>
  timeOnlyFormatter.format(new Date(epochMs));

export const formatBatchDayHeading = (
  isoDate: string,
  todayIso: string = todayInKolkata()
): string => {
  const match = ISO_DATE_RE.exec(isoDate);

  if (match?.groups === undefined) {
    return isoDate;
  }

  const year = Number(match.groups.year);
  const currentYear = Number(todayIso.slice(0, 4));

  const date = new Date(
    Date.UTC(year, Number(match.groups.month) - 1, Number(match.groups.day))
  );

  const formattedDate = (
    year === currentYear
      ? weekdayDayMonthFormatter
      : weekdayDayMonthYearFormatter
  )
    .format(date)
    .replaceAll(",", "");

  if (isoDate === todayIso) {
    return `Today · ${formattedDate}`;
  }

  if (isoDate === subtractDaysIso(todayIso, 1)) {
    return `Yesterday · ${formattedDate}`;
  }

  return formattedDate;
};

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
