import type { DerivedOrderStatus, MovementReason, StockUnit } from "./domain";
import { todayInKolkata } from "./order-logic";

export type WeightInputUnit = "g" | "kg";

const INTEGER_INPUT_RE = /^(?<sign>[+-])?(?<digits>\d+)$/u;

const DECIMAL_KG_INPUT_RE =
  /^(?<sign>[+-])?(?:(?<whole>\d+)(?:\.(?<frac>\d*))?|\.(?<leadFrac>\d+))$/u;

export interface StockComponentQuantity {
  stockItemId: number;
  quantityPerUnit: number;
}

export interface StockNeed {
  stockItemId: number;
  quantity: number;
}

export interface LineStockFootprint {
  variantId: number | null;
  quantity: number;
  isEggless?: boolean;
  components: readonly StockComponentQuantity[];
}

export interface PackedLineSnapshot extends LineStockFootprint {
  id: number;
  nameSnapshot: string;
  packedAt: Date | number | string | null;
}

export interface NextLineCandidate extends LineStockFootprint {
  id?: number;
}

export interface PackedLineUnpackNotice {
  id: number;
  nameSnapshot: string;
  quantity: number;
  reason: "removed" | "changed";
}

export type OrderAction =
  | "pack_line"
  | "unpack_line"
  | "pack_all"
  | "edit_line"
  | "add_line"
  | "remove_line"
  | "complete"
  | "reopen"
  | "cancel"
  | "restore";

export interface OrderEditLocks {
  lockItems: boolean;
  lockPrices: boolean;
  lockOrderDetails: boolean;
  lockNotes: boolean;
  lockPayments: boolean;
}

/**
 * Computes total stock needed for an order line: quantity × each component's quantityPerUnit (integers).
 */
export const computeLineStockNeeds = (line: {
  quantity: number;
  components: readonly StockComponentQuantity[];
}): StockNeed[] => {
  const totals = new Map<number, number>();
  const order: number[] = [];

  for (const component of line.components) {
    const needed = line.quantity * component.quantityPerUnit;

    if (!Number.isSafeInteger(needed)) {
      throw new RangeError("Stock need exceeds the maximum safe integer limit");
    }

    const nextTotal = (totals.get(component.stockItemId) ?? 0) + needed;

    if (!Number.isSafeInteger(nextTotal)) {
      throw new RangeError("Stock need exceeds the maximum safe integer limit");
    }

    if (!totals.has(component.stockItemId)) {
      order.push(component.stockItemId);
    }

    totals.set(component.stockItemId, nextTotal);
  }

  return order.map((stockItemId) => ({
    stockItemId,
    quantity: totals.get(stockItemId) ?? 0,
  }));
};

/**
 * Computes on-hand quantity per stock item as the sum of movement deltas.
 */
export const computeStockOnHand = (
  movements: readonly { stockItemId: number; delta: number }[]
): Map<number, number> => {
  const totals = new Map<number, number>();

  for (const movement of movements) {
    totals.set(
      movement.stockItemId,
      (totals.get(movement.stockItemId) ?? 0) + movement.delta
    );
  }

  return totals;
};

const areComponentFootprintsEqual = (
  left: readonly StockComponentQuantity[],
  right: readonly StockComponentQuantity[]
): boolean => {
  if (left.length !== right.length) {
    return false;
  }

  const leftMap = new Map<number, number>();

  for (const item of left) {
    leftMap.set(
      item.stockItemId,
      (leftMap.get(item.stockItemId) ?? 0) + item.quantityPerUnit
    );
  }

  const rightMap = new Map<number, number>();

  for (const item of right) {
    rightMap.set(
      item.stockItemId,
      (rightMap.get(item.stockItemId) ?? 0) + item.quantityPerUnit
    );
  }

  if (leftMap.size !== rightMap.size) {
    return false;
  }

  for (const [stockItemId, qty] of leftMap) {
    if (rightMap.get(stockItemId) !== qty) {
      return false;
    }
  }

  return true;
};

/**
 * Returns true when an edit changes a line's physical/stock footprint
 * (variant, quantity, eggless flag, or components). Price-only or note-only edits return false.
 */
export const hasLineStockFootprintChanged = (
  existing: LineStockFootprint,
  next: LineStockFootprint
): boolean =>
  existing.variantId !== next.variantId ||
  existing.quantity !== next.quantity ||
  (existing.isEggless ?? false) !== (next.isEggless ?? false) ||
  !areComponentFootprintsEqual(existing.components, next.components);

/**
 * Lists packed lines on an open order that will be unpacked by an edit
 * because they were removed or their stock footprint changed (DESIGN.md 5.1, 5.3).
 */
export const findPackedLinesToUnpack = (
  existingLines: readonly PackedLineSnapshot[],
  nextLines: readonly NextLineCandidate[]
): PackedLineUnpackNotice[] => {
  const nextById = new Map<number, NextLineCandidate>();

  for (const line of nextLines) {
    if (line.id !== undefined && !nextById.has(line.id)) {
      nextById.set(line.id, line);
    }
  }

  const notices: PackedLineUnpackNotice[] = [];

  for (const existing of existingLines) {
    if (existing.packedAt === null) {
      continue;
    }

    const next = nextById.get(existing.id);

    if (next === undefined) {
      notices.push({
        id: existing.id,
        nameSnapshot: existing.nameSnapshot,
        quantity: existing.quantity,
        reason: "removed",
      });
      continue;
    }

    if (hasLineStockFootprintChanged(existing, next)) {
      notices.push({
        id: existing.id,
        nameSnapshot: existing.nameSnapshot,
        quantity: existing.quantity,
        reason: "changed",
      });
    }
  }

  return notices;
};

const ALLOWED_ACTIONS_BY_STATUS: Record<
  DerivedOrderStatus,
  ReadonlySet<OrderAction>
> = {
  confirmed: new Set<OrderAction>([
    "pack_line",
    "unpack_line",
    "pack_all",
    "edit_line",
    "add_line",
    "remove_line",
    "complete",
    "cancel",
  ]),
  packed: new Set<OrderAction>([
    "pack_line",
    "unpack_line",
    "pack_all",
    "edit_line",
    "add_line",
    "remove_line",
    "complete",
    "cancel",
  ]),
  completed: new Set<OrderAction>(["reopen", "cancel"]),
  cancelled: new Set<OrderAction>(["restore"]),
};

/**
 * Checks whether an order action is allowed from the given derived status (DESIGN.md 5.1).
 */
export const canPerformOrderAction = (
  status: DerivedOrderStatus,
  action: OrderAction
): boolean => ALLOWED_ACTIONS_BY_STATUS[status].has(action);

/**
 * Returns field edit locks for a given derived order status (DESIGN.md 5.1).
 */
export const getOrderEditLocks = (
  status: DerivedOrderStatus
): OrderEditLocks => {
  if (status === "cancelled") {
    return {
      lockItems: true,
      lockPrices: true,
      lockOrderDetails: true,
      lockNotes: false,
      lockPayments: false,
    };
  }

  if (status === "completed") {
    return {
      lockItems: true,
      lockPrices: false,
      lockOrderDetails: false,
      lockNotes: false,
      lockPayments: false,
    };
  }

  return {
    lockItems: false,
    lockPrices: false,
    lockOrderDetails: false,
    lockNotes: false,
    lockPayments: false,
  };
};

export type ParsedStockQuantity =
  | { ok: true; value: number }
  | { ok: false; error: string };

const parseKgStringToGrams = (
  trimmed: string,
  allowNegative: boolean
): ParsedStockQuantity => {
  const match = DECIMAL_KG_INPUT_RE.exec(trimmed);

  if (match?.groups === undefined) {
    return {
      ok: false,
      error: allowNegative
        ? "Enter a valid weight in kg (e.g. -0.5 or 3.4)"
        : "Enter a valid weight in kg (e.g. 3.4 or 0.9)",
    };
  }

  const sign = match.groups.sign === "-" ? -1 : 1;

  if (sign < 0 && !allowNegative) {
    return { ok: false, error: "Weight must be greater than 0" };
  }

  const wholePart = match.groups.whole ?? "0";
  const fracPart = match.groups.frac ?? match.groups.leadFrac ?? "";

  if (fracPart.length > 3) {
    return {
      ok: false,
      error: "Use up to 3 decimal places for kg (1 g precision)",
    };
  }

  const whole = Number(wholePart);
  const paddedFrac = Number(fracPart.padEnd(3, "0"));
  const magnitude = whole * 1000 + paddedFrac;

  if (!Number.isSafeInteger(magnitude) || magnitude < 1) {
    return {
      ok: false,
      error: allowNegative
        ? "Adjustment cannot be zero"
        : "Weight must be at least 1 g (0.001 kg)",
    };
  }

  return { ok: true, value: sign * magnitude };
};

/**
 * Parses a user-entered stock quantity into the stored integer base unit (`g` or `pc`).
 * Accepts decimal kg (up to 3 decimal places) using exact integer math when `itemUnit === "g"` and `weightUnit === "kg"`.
 */
export const parseStockQuantityInput = (
  raw: string,
  itemUnit: StockUnit,
  weightUnit: WeightInputUnit,
  options?: { allowNegative?: boolean }
): ParsedStockQuantity => {
  const allowNegative = options?.allowNegative === true;
  const trimmed = raw.trim();

  if (trimmed.length === 0) {
    return { ok: false, error: "Enter a quantity" };
  }

  if (itemUnit === "g" && weightUnit === "kg") {
    return parseKgStringToGrams(trimmed, allowNegative);
  }

  const match = INTEGER_INPUT_RE.exec(trimmed);

  if (match?.groups === undefined) {
    return {
      ok: false,
      error: allowNegative
        ? "Enter a non-zero whole number"
        : "Enter a whole number of at least 1",
    };
  }

  const sign = match.groups.sign === "-" ? -1 : 1;

  if (sign < 0 && !allowNegative) {
    return { ok: false, error: "Enter a whole number of at least 1" };
  }

  const magnitude = Number(match.groups.digits);

  if (!Number.isSafeInteger(magnitude) || magnitude < 1) {
    return {
      ok: false,
      error: allowNegative
        ? "Adjustment cannot be zero"
        : "Enter a whole number of at least 1",
    };
  }

  return { ok: true, value: sign * magnitude };
};

export interface StockHistorySummary {
  onHand: number;
  madeTotal: number;
  packedNet: number;
  adjustedNet: number;
}

export type StockHistoryEntry<T> = T & {
  balanceAfter: number;
};

export interface SummarizedStockHistory<T> {
  summary: StockHistorySummary;
  entries: StockHistoryEntry<T>[];
}

/**
 * Computes per-item running balances and totals from chronological movements
 * (ascending by createdAt, id). Returns entries newest-first with exact `balanceAfter`.
 * Invariant: `madeTotal - packedNet + adjustedNet === onHand`.
 */
export const summarizeStockHistory = <
  T extends { delta: number; reason: MovementReason },
>(
  movements: readonly T[]
): SummarizedStockHistory<T> => {
  let runningBalance = 0;
  let madeTotal = 0;
  let packedDeltaSum = 0;
  let adjustedNet = 0;

  const entries: StockHistoryEntry<T>[] = [];

  for (const movement of movements) {
    runningBalance += movement.delta;

    switch (movement.reason) {
      case "batch": {
        madeTotal += movement.delta;
        break;
      }

      case "pack":
      case "unpack":
      case "restock_cancel": {
        packedDeltaSum += movement.delta;
        break;
      }

      case "adjust":
      case "convert": {
        adjustedNet += movement.delta;
        break;
      }

      default: {
        break;
      }
    }

    entries.push({
      ...movement,
      balanceAfter: runningBalance,
    });
  }

  entries.reverse();

  const packedNet = packedDeltaSum === 0 ? 0 : -packedDeltaSum;

  return {
    summary: {
      onHand: runningBalance,
      madeTotal,
      packedNet,
      adjustedNet,
    },
    entries,
  };
};

/**
 * Converts an epoch millisecond timestamp to its calendar date (`YYYY-MM-DD`)
 * in the `Asia/Kolkata` timezone.
 */
export const toKolkataIsoDate = (epochMs: number): string =>
  todayInKolkata(new Date(epochMs));

export interface KolkataDayGroup<T> {
  date: string;
  items: T[];
}

/**
 * Groups timestamped items by `Asia/Kolkata` calendar date (`YYYY-MM-DD`),
 * sorted newest day first while preserving item order within each day.
 */
export const groupMovementsByKolkataDay = <T extends { createdAt: number }>(
  movements: readonly T[]
): KolkataDayGroup<T>[] => {
  const byDate = new Map<string, T[]>();

  for (const movement of movements) {
    const date = toKolkataIsoDate(movement.createdAt);
    const existing = byDate.get(date);

    if (existing === undefined) {
      byDate.set(date, [movement]);
    } else {
      existing.push(movement);
    }
  }

  return [...byDate.entries()]
    .toSorted(([leftDate], [rightDate]) => rightDate.localeCompare(leftDate))
    .map(([date, items]) => ({ date, items }));
};
