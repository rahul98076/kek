import type { DerivedOrderStatus, EgglessMode, OrderStatus } from "./domain";

const NON_DIGITS_RE = /\D/gu;
const PHONE_QUERY_RE = /^[\d\s+\-().]+$/u;
const MULTI_SPACE_RE = /\s+/gu;
const ISO_DATE_PARTS_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

const kolkataDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const kolkataDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/**
 * Derives display order status from DB status and line `packed_at` timestamps (DESIGN.md 5.1).
 */
export const deriveOrderStatus = (
  status: OrderStatus,
  lines: readonly { packedAt: Date | number | string | null }[]
): DerivedOrderStatus => {
  if (status === "completed") {
    return "completed";
  }

  if (status === "cancelled") {
    return "cancelled";
  }

  if (lines.length > 0 && lines.every((line) => line.packedAt !== null)) {
    return "packed";
  }

  return "confirmed";
};

/**
 * Normalizes a phone number: digits only, then the last 10 digits (DESIGN.md 5.5).
 * Returns null when no digits are present.
 */
export const normalizePhone = (
  raw: string | null | undefined
): string | null => {
  if (raw === null || raw === undefined) {
    return null;
  }

  const digits = raw.replaceAll(NON_DIGITS_RE, "");

  if (digits.length === 0) {
    return null;
  }

  return digits.length > 10 ? digits.slice(-10) : digits;
};

/**
 * Extracts normalized search digits from phone-like queries
 * (digits and standard phone formatting characters only).
 * Returns null for non-phone queries such as "1 kg" or "1/2".
 */
export const extractPhoneSearchDigits = (raw: string): string | null => {
  const trimmed = raw.trim();

  if (trimmed.length === 0 || !PHONE_QUERY_RE.test(trimmed)) {
    return null;
  }

  return normalizePhone(trimmed);
};

/**
 * Normalizes a customer name for matching: trim, lowercase, collapse spaces (DESIGN.md 5.5).
 */
export const normalizeName = (raw: string): string =>
  raw.trim().toLowerCase().replaceAll(MULTI_SPACE_RE, " ");

/**
 * Formats an order number as `<PREFIX>-<seq zero-padded to 3>` (e.g. `XMAS26-042`, `XMAS26-1000`).
 */
export const formatOrderNo = (prefix: string, seq: number): string =>
  `${prefix}-${String(seq).padStart(3, "0")}`;

/**
 * Returns today's YYYY-MM-DD date in the Asia/Kolkata time zone (DESIGN.md 4.2).
 */
export const todayInKolkata = (now: Date = new Date()): string => {
  const parts = kolkataDateFormatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";

  return `${year}-${month}-${day}`;
};

/**
 * Returns the current wall-clock date/time in Asia/Kolkata as `YYYY-MM-DDTHH:MM:SS`.
 */
export const nowInKolkataLocalDateTime = (now: Date = new Date()): string => {
  const parts = kolkataDateTimeFormatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const second = parts.find((part) => part.type === "second")?.value ?? "00";

  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
};

/**
 * Adds `days` calendar days to a YYYY-MM-DD date string (negative values subtract).
 */
export const addDaysIso = (isoDate: string, days: number): string => {
  const match = ISO_DATE_PARTS_RE.exec(isoDate);

  if (match?.groups === undefined) {
    return isoDate;
  }

  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);
  const date = new Date(Date.UTC(year, month - 1, day + days));

  const outYear = String(date.getUTCFullYear()).padStart(4, "0");
  const outMonth = String(date.getUTCMonth() + 1).padStart(2, "0");
  const outDay = String(date.getUTCDate()).padStart(2, "0");

  return `${outYear}-${outMonth}-${outDay}`;
};

/**
 * Subtracts `days` calendar days from a YYYY-MM-DD date string.
 */
export const subtractDaysIso = (isoDate: string, days: number): string =>
  addDaysIso(isoDate, -days);

export interface VariantQuantityLine {
  variantId: number | null;
  quantity: number;
}

const buildVariantMultiset = (
  lines: readonly VariantQuantityLine[]
): Map<number, number> | null => {
  if (lines.length === 0) {
    return null;
  }

  const counts = new Map<number, number>();

  for (const line of lines) {
    if (line.variantId === null) {
      return null;
    }

    counts.set(
      line.variantId,
      (counts.get(line.variantId) ?? 0) + line.quantity
    );
  }

  return counts;
};

/**
 * Returns true when both line lists contain only menu variants (at least one)
 * and have the exact same variant multiset + quantities (DESIGN.md 5.5).
 */
export const hasSameVariantMultiset = (
  linesA: readonly VariantQuantityLine[],
  linesB: readonly VariantQuantityLine[]
): boolean => {
  const mapA = buildVariantMultiset(linesA);
  const mapB = buildVariantMultiset(linesB);

  if (mapA === null || mapB === null || mapA.size !== mapB.size) {
    return false;
  }

  for (const [variantId, qty] of mapA) {
    if (mapB.get(variantId) !== qty) {
      return false;
    }
  }

  return true;
};

export const formatVariantSnapshotName = (
  productName: string,
  variantLabel: string,
  isEggless: boolean
): string =>
  isEggless
    ? `${productName} (Eggless) ${variantLabel}`
    : `${productName} ${variantLabel}`;

export interface RepeatedOrderLineInput {
  variantId: number | null;
  nameSnapshot: string;
  isEggless: boolean;
}

export interface RepeatedOrderLineGroup {
  label: string;
  count: number;
}

const getRepeatedLineKey = (line: RepeatedOrderLineInput): string | null => {
  if (line.variantId !== null) {
    return `variant:${line.variantId}`;
  }

  const normalized = normalizeName(line.nameSnapshot);

  if (normalized.length === 0) {
    return null;
  }

  return `custom:${normalized}:${line.isEggless ? "1" : "0"}`;
};

const EGGLESS_LABEL_RE = /\beggless\b/iu;

const formatRepeatedLineLabel = (line: RepeatedOrderLineInput): string => {
  const trimmed = line.nameSnapshot.trim();
  const baseLabel = trimmed.length > 0 ? trimmed : "Unnamed item";

  if (
    line.variantId === null &&
    line.isEggless &&
    !EGGLESS_LABEL_RE.test(baseLabel)
  ) {
    return `${baseLabel} (Eggless)`;
  }

  return baseLabel;
};

interface InternalRepeatedGroup {
  label: string;
  count: number;
  isEggless: boolean;
}

/**
 * Detects identical items appearing 2+ times on the same order
 * (same `variantId` when non-null, or same normalized `nameSnapshot` + `isEggless` when custom).
 */
export const findRepeatedOrderLines = (
  lines: readonly RepeatedOrderLineInput[]
): RepeatedOrderLineGroup[] => {
  const groups = new Map<string, InternalRepeatedGroup>();

  for (const line of lines) {
    const key = getRepeatedLineKey(line);

    if (key === null) {
      continue;
    }

    const existing = groups.get(key);

    if (existing === undefined) {
      groups.set(key, {
        label: formatRepeatedLineLabel(line),
        count: 1,
        isEggless: line.isEggless,
      });
    } else {
      existing.count += 1;
    }
  }

  const repeated = [...groups.values()].filter((group) => group.count >= 2);
  const labelCounts = new Map<string, number>();

  for (const group of repeated) {
    labelCounts.set(group.label, (labelCounts.get(group.label) ?? 0) + 1);
  }

  return repeated.map((group) => {
    const hasCollision = (labelCounts.get(group.label) ?? 0) > 1;
    const qualifier = group.isEggless ? " (Eggless)" : " (Regular)";

    return {
      label: hasCollision ? `${group.label}${qualifier}` : group.label,
      count: group.count,
    };
  });
};

export interface EgglessModeComponentInput {
  stockItemIsEggless?: boolean;
  stockItemHasEgglessCounterpart?: boolean;
}

export interface EgglessModeLineInput {
  isEggless: boolean;
  components: readonly EgglessModeComponentInput[];
}

/**
 * Classifies an order line as `"regular"`, `"eggless"`, or `"mixed"` using
 * both the line flag and component eggless counterpart metadata.
 */
export const classifyLineEgglessMode = (
  line: EgglessModeLineInput
): EgglessMode => {
  const hasEgglessComponent = line.components.some(
    (component) => component.stockItemIsEggless === true
  );

  const hasRegularEggComponent = line.components.some(
    (component) =>
      component.stockItemIsEggless !== true &&
      component.stockItemHasEgglessCounterpart === true
  );

  if (hasRegularEggComponent && (hasEgglessComponent || line.isEggless)) {
    return "mixed";
  }

  if (line.isEggless || hasEgglessComponent) {
    return "eggless";
  }

  return "regular";
};
