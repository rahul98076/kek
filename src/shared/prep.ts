import { STOCK_GROUPS } from "./domain";
import type { OrderStatus, StockGroup, StockUnit } from "./domain";
import { addDaysIso } from "./order-logic";
import { computeLineStockNeeds } from "./stock-logic";
import type { StockComponentQuantity } from "./stock-logic";

const DEFAULT_FALLBACK_DAYS = 14;

const GROUP_ORDER = new Map<StockGroup, number>(
  STOCK_GROUPS.map((group, index) => [group, index])
);

export interface PrepRange {
  from: string;
  to: string;
}

export interface PrepStockItemInput {
  id: number;
  name: string;
  unit: StockUnit;
  group: StockGroup;
  isEggless: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface PrepOrderLineInput {
  orderId: number;
  orderNo: string;
  customerName: string;
  orderStatus: OrderStatus;
  dueOn: string;
  isPacked: boolean;
  quantity: number;
  components: readonly StockComponentQuantity[];
}

export interface PrepContributor {
  orderId: number;
  orderNo: string;
  customerName: string;
  dueOn: string;
  quantity: number;
}

export interface PrepRow {
  stockItemId: number;
  name: string;
  unit: StockUnit;
  group: StockGroup;
  isEggless: boolean;
  isActive: boolean;
  sortOrder: number;
  overdue: number;
  byDate: Record<string, number>;
  needed: number;
  inStock: number;
  toMake: number;
  overdueContributors: PrepContributor[];
  contributorsByDate: Record<string, PrepContributor[]>;
}

export interface PrepTable {
  range: PrepRange;
  dates: string[];
  hasOverdue: boolean;
  rows: PrepRow[];
}

export interface DefaultPrepRangeInput {
  today: string;
  activeSeasonEndsOn: string | null;
  latestOpenOrderDueOn: string | null;
}

/**
 * Computes the default prep date range (DESIGN.md 7.2 / 7.4):
 * from `today` (Asia/Kolkata) to the later of the active season's end date
 * and the latest due date of any open order in that season.
 * Falls back to `today + 14 days` when neither exists, and never returns `to < from`.
 */
export const computeDefaultPrepRange = (
  input: DefaultPrepRangeInput
): PrepRange => {
  const { today, activeSeasonEndsOn, latestOpenOrderDueOn } = input;

  let candidateTo: string | null = null;

  if (activeSeasonEndsOn !== null && latestOpenOrderDueOn !== null) {
    candidateTo =
      activeSeasonEndsOn >= latestOpenOrderDueOn
        ? activeSeasonEndsOn
        : latestOpenOrderDueOn;
  } else {
    candidateTo = activeSeasonEndsOn ?? latestOpenOrderDueOn;
  }

  if (candidateTo === null) {
    return { from: today, to: addDaysIso(today, DEFAULT_FALLBACK_DAYS) };
  }

  return {
    from: today,
    to: candidateTo < today ? today : candidateTo,
  };
};

interface MutableCell {
  total: number;
  contributors: Map<number, PrepContributor>;
}

interface MutableItemDemand {
  overdue: MutableCell;
  byDate: Map<string, MutableCell>;
}

const createEmptyCell = (): MutableCell => ({
  total: 0,
  contributors: new Map<number, PrepContributor>(),
});

const addSafeInteger = (left: number, right: number): number => {
  const sum = left + right;

  if (!Number.isSafeInteger(sum)) {
    throw new RangeError(
      "Prep quantity exceeds the maximum safe integer limit"
    );
  }

  return sum;
};

const addToCell = (
  cell: MutableCell,
  line: PrepOrderLineInput,
  quantity: number
): void => {
  cell.total = addSafeInteger(cell.total, quantity);

  const existing = cell.contributors.get(line.orderId);

  if (existing === undefined) {
    cell.contributors.set(line.orderId, {
      orderId: line.orderId,
      orderNo: line.orderNo,
      customerName: line.customerName,
      dueOn: line.dueOn,
      quantity,
    });
  } else {
    existing.quantity = addSafeInteger(existing.quantity, quantity);
  }
};

const sortContributors = (
  contributors: Iterable<PrepContributor>
): PrepContributor[] =>
  [...contributors].toSorted((left, right) => {
    if (left.dueOn !== right.dueOn) {
      return left.dueOn < right.dueOn ? -1 : 1;
    }

    if (left.orderNo !== right.orderNo) {
      return left.orderNo < right.orderNo ? -1 : 1;
    }

    return left.orderId - right.orderId;
  });

const compareStockItems = (
  left: PrepStockItemInput,
  right: PrepStockItemInput
): number => {
  const leftGroup = GROUP_ORDER.get(left.group) ?? Number.MAX_SAFE_INTEGER;
  const rightGroup = GROUP_ORDER.get(right.group) ?? Number.MAX_SAFE_INTEGER;

  if (leftGroup !== rightGroup) {
    return leftGroup - rightGroup;
  }

  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder;
  }

  return left.id - right.id;
};

export interface ComputePrepTableInput {
  stockItems: readonly PrepStockItemInput[];
  onHandByStockItemId: ReadonlyMap<number, number>;
  lines: readonly PrepOrderLineInput[];
  range: PrepRange;
}

const accumulateDemand = (
  lines: readonly PrepOrderLineInput[],
  knownStockItemIds: ReadonlySet<number>,
  range: PrepRange
) => {
  const demandByItem = new Map<number, MutableItemDemand>();
  const activeDates = new Set<string>();

  const getDemand = (stockItemId: number): MutableItemDemand => {
    const existing = demandByItem.get(stockItemId);

    if (existing !== undefined) {
      return existing;
    }

    const created: MutableItemDemand = {
      overdue: createEmptyCell(),
      byDate: new Map<string, MutableCell>(),
    };

    demandByItem.set(stockItemId, created);

    return created;
  };

  for (const line of lines) {
    if (line.orderStatus !== "open" || line.isPacked || line.dueOn > range.to) {
      continue;
    }

    const needs = computeLineStockNeeds({
      quantity: line.quantity,
      components: line.components,
    });

    const isOverdue = line.dueOn < range.from;

    for (const need of needs) {
      if (need.quantity <= 0 || !knownStockItemIds.has(need.stockItemId)) {
        continue;
      }

      const demand = getDemand(need.stockItemId);

      if (isOverdue) {
        addToCell(demand.overdue, line, need.quantity);
        continue;
      }

      let dayCell = demand.byDate.get(line.dueOn);

      if (dayCell === undefined) {
        dayCell = createEmptyCell();
        demand.byDate.set(line.dueOn, dayCell);
      }

      addToCell(dayCell, line, need.quantity);
      activeDates.add(line.dueOn);
    }
  }

  return { demandByItem, activeDates };
};

const buildPrepRow = (
  item: PrepStockItemInput,
  demand: MutableItemDemand | undefined,
  dates: readonly string[],
  inStock: number
): PrepRow | null => {
  const overdue = demand?.overdue.total ?? 0;
  const byDate: Record<string, number> = {};
  const contributorsByDate: Record<string, PrepContributor[]> = {};
  let inRangeTotal = 0;

  if (demand !== undefined) {
    for (const date of dates) {
      const cell = demand.byDate.get(date);

      if (cell !== undefined && cell.total > 0) {
        byDate[date] = cell.total;
        contributorsByDate[date] = sortContributors(cell.contributors.values());
        inRangeTotal = addSafeInteger(inRangeTotal, cell.total);
      }
    }
  }

  const needed = addSafeInteger(overdue, inRangeTotal);

  if (!item.isActive && needed === 0 && inStock === 0) {
    return null;
  }

  const effectiveStock = Math.max(inStock, 0);
  const toMake = Math.max(0, needed - effectiveStock);

  return {
    stockItemId: item.id,
    name: item.name,
    unit: item.unit,
    group: item.group,
    isEggless: item.isEggless,
    isActive: item.isActive,
    sortOrder: item.sortOrder,
    overdue,
    byDate,
    needed,
    inStock,
    toMake,
    overdueContributors:
      demand === undefined
        ? []
        : sortContributors(demand.overdue.contributors.values()),
    contributorsByDate,
  };
};

/**
 * Computes the prep table (DESIGN.md 7.4):
 * - Counts unpacked lines on open orders due on or before `range.to`.
 * - Lines due before `range.from` go into the Overdue column and still count in Needed.
 * - `toMake = max(0, needed - max(inStock, 0))` (negative on-hand is treated as 0).
 * - Rows are ordered by stock group, then sortOrder, then id.
 */
export const computePrepTable = (input: ComputePrepTableInput): PrepTable => {
  const { stockItems, onHandByStockItemId, lines, range } = input;

  if (range.from > range.to) {
    throw new RangeError("Prep range start date must be on or before end date");
  }

  const knownStockItemIds = new Set(stockItems.map((item) => item.id));

  const { demandByItem, activeDates } = accumulateDemand(
    lines,
    knownStockItemIds,
    range
  );

  const dates = [...activeDates].toSorted();
  const sortedItems = [...stockItems].toSorted(compareStockItems);

  let hasOverdue = false;
  const rows: PrepRow[] = [];

  for (const item of sortedItems) {
    const row = buildPrepRow(
      item,
      demandByItem.get(item.id),
      dates,
      onHandByStockItemId.get(item.id) ?? 0
    );

    if (row === null) {
      continue;
    }

    if (row.overdue > 0) {
      hasOverdue = true;
    }

    rows.push(row);
  }

  return {
    range,
    dates,
    hasOverdue,
    rows,
  };
};
