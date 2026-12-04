import type { DerivedOrderStatus } from "./domain";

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
