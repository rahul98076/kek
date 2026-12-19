import { PRODUCT_CATEGORIES, STOCK_GROUPS } from "./domain";
import type {
  EgglessMode,
  OrderStatus,
  ProductCategory,
  StockGroup,
  StockUnit,
} from "./domain";
import { isValidIsoDate } from "./menu";
import { addDaysIso } from "./order-logic";
import { computeLineStockNeeds } from "./stock-logic";
import type { StockComponentQuantity } from "./stock-logic";

const DEFAULT_FALLBACK_DAYS = 14;
const MENU_BOX_EGGLESS_RE = /\s*\(eggless\)/giu;
const MULTI_SPACE_RE = /\s+/gu;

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
  lineId: number;
  lineName: string;
  orderId: number;
  orderNo: string;
  customerName: string;
  orderStatus: OrderStatus;
  dueOn: string;
  isPacked: boolean;
  isBox: boolean;
  quantity: number;
  components: readonly StockComponentQuantity[];
}

export interface PrepContributorLine {
  lineId: number;
  lineName: string;
  lineQuantity: number;
  quantity: number;
  isBox: boolean;
}

export interface PrepContributor {
  orderId: number;
  orderNo: string;
  customerName: string;
  dueOn: string;
  quantity: number;
  directQuantity: number;
  boxQuantity: number;
  lines: PrepContributorLine[];
}

export interface PrepSourceSummary {
  directQuantity: number;
  boxQuantity: number;
}

export interface PrepRunningTotals {
  overdue: number;
  byDate: Record<string, number>;
}

export interface PrepDayOverviewItem {
  stockItemId: number;
  name: string;
  unit: StockUnit;
  isEggless: boolean;
  quantity: number;
  directQuantity: number;
  boxQuantity: number;
  lines: PrepContributorLine[];
}

export interface PrepDayOverviewBox {
  key: string;
  name: string;
  isCustomBox: boolean;
  quantity: number;
  regularQuantity: number;
  egglessQuantity: number;
  mixedQuantity: number;
}

export interface PrepDayOverviewOrder {
  orderId: number;
  orderNo: string;
  customerName: string;
  dueOn: string;
  items: PrepDayOverviewItem[];
  boxes: PrepDayOverviewBox[];
}

export interface PrepBoxLineInput {
  lineId: number;
  variantId: number | null;
  nameSnapshot: string;
  isCustomBox: boolean;
  isBox: boolean;
  orderId: number;
  orderNo: string;
  customerName: string;
  orderStatus: OrderStatus;
  dueOn: string;
  isPacked: boolean;
  quantity: number;
  egglessMode: EgglessMode;
  inSeasonScope: boolean;
}

export interface PrepBoxContributor {
  orderId: number;
  orderNo: string;
  customerName: string;
  dueOn: string;
  quantity: number;
  regularQuantity: number;
  egglessQuantity: number;
  mixedQuantity: number;
}

export interface PrepBoxRow {
  key: string;
  name: string;
  isCustomBox: boolean;
  overdue: number;
  byDate: Record<string, number>;
  toPack: number;
  regularToPack: number;
  egglessToPack: number;
  mixedToPack: number;
  orderCount: number;
  overdueContributors: PrepBoxContributor[];
  contributorsByDate: Record<string, PrepBoxContributor[]>;
  seasonTotal: number;
  seasonOrderCount: number;
  seasonPackedOrCompleted: number;
}

export interface PrepBoxSummary {
  totalOrdersToPack: number;
  totalBoxesToPack: number;
  totalSeasonOrders: number;
  totalSeasonBoxes: number;
}

export interface PrepBoxesResult {
  boxes: PrepBoxRow[];
  boxSummary: PrepBoxSummary;
  dates: string[];
  hasOverdue: boolean;
}

export type PrepDayOverviewScope =
  | { kind: "overdue" }
  | { kind: "date"; date: string };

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

export const parseIsoDateRangeParams = (
  fromRaw: string | null,
  toRaw: string | null
): PrepRange | null => {
  if (fromRaw === null || toRaw === null) {
    return null;
  }

  const from = fromRaw.trim();
  const to = toRaw.trim();

  if (!isValidIsoDate(from) || !isValidIsoDate(to) || from > to) {
    return null;
  }

  return { from, to };
};

export const computeWholeSeasonRange = (input: {
  activeSeason: { startsOn: string | null; endsOn: string | null } | null;
  defaultRange: PrepRange;
}): PrepRange | null => {
  if (input.activeSeason === null) {
    return null;
  }

  const from = input.activeSeason.startsOn ?? input.defaultRange.from;
  const seasonEnd = input.activeSeason.endsOn;

  const to =
    seasonEnd !== null && seasonEnd > input.defaultRange.to
      ? seasonEnd
      : input.defaultRange.to;

  return { from, to: to < from ? from : to };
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

  const lineEntry: PrepContributorLine = {
    lineId: line.lineId,
    lineName: line.lineName,
    lineQuantity: line.quantity,
    quantity,
    isBox: line.isBox,
  };

  const directDelta = line.isBox ? 0 : quantity;
  const boxDelta = line.isBox ? quantity : 0;

  const existing = cell.contributors.get(line.orderId);

  if (existing === undefined) {
    cell.contributors.set(line.orderId, {
      orderId: line.orderId,
      orderNo: line.orderNo,
      customerName: line.customerName,
      dueOn: line.dueOn,
      quantity,
      directQuantity: directDelta,
      boxQuantity: boxDelta,
      lines: [lineEntry],
    });
  } else {
    existing.quantity = addSafeInteger(existing.quantity, quantity);
    existing.directQuantity = addSafeInteger(
      existing.directQuantity,
      directDelta
    );
    existing.boxQuantity = addSafeInteger(existing.boxQuantity, boxDelta);
    existing.lines.push(lineEntry);
  }
};

const sortByDueOnThenOrder = <
  T extends { dueOn: string; orderNo: string; orderId: number },
>(
  entries: Iterable<T>
): T[] =>
  [...entries].toSorted((left, right) => {
    if (left.dueOn !== right.dueOn) {
      return left.dueOn < right.dueOn ? -1 : 1;
    }

    if (left.orderNo !== right.orderNo) {
      return left.orderNo < right.orderNo ? -1 : 1;
    }

    return left.orderId - right.orderId;
  });

const sortContributors = (
  contributors: Iterable<PrepContributor>
): PrepContributor[] => sortByDueOnThenOrder(contributors);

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

export const summarizeContributorSources = (
  contributors: readonly PrepContributor[]
): PrepSourceSummary => {
  let directQuantity = 0;
  let boxQuantity = 0;

  for (const contributor of contributors) {
    directQuantity = addSafeInteger(directQuantity, contributor.directQuantity);
    boxQuantity = addSafeInteger(boxQuantity, contributor.boxQuantity);
  }

  return { directQuantity, boxQuantity };
};

export const computePrepRunningTotals = (
  row: Pick<PrepRow, "overdue" | "byDate">,
  dates: readonly string[]
): PrepRunningTotals => {
  const byDate: Record<string, number> = {};
  let running = row.overdue;

  for (const date of dates) {
    running = addSafeInteger(running, row.byDate[date] ?? 0);
    byDate[date] = running;
  }

  return {
    overdue: row.overdue,
    byDate,
  };
};

export const collectContributorsUpToDate = <TContributor>(
  row: {
    overdueContributors: readonly TContributor[];
    contributorsByDate: Readonly<Record<string, readonly TContributor[]>>;
  },
  dates: readonly string[],
  targetDate: string
): TContributor[] => {
  const combined: TContributor[] = [...row.overdueContributors];

  for (const date of dates) {
    if (date > targetDate) {
      break;
    }

    const entries = row.contributorsByDate[date];

    if (entries !== undefined) {
      combined.push(...entries);
    }
  }

  return combined;
};

interface MutableBoxCell {
  total: number;
  contributors: Map<number, PrepBoxContributor>;
}

interface MutableBoxGroup {
  key: string;
  name: string;
  isCustomBox: boolean;
  overdue: MutableBoxCell;
  byDate: Map<string, MutableBoxCell>;
  regularToPack: number;
  egglessToPack: number;
  mixedToPack: number;
  orderIdsToPack: Set<number>;
  seasonTotal: number;
  seasonOrderIds: Set<number>;
  seasonPackedOrCompleted: number;
}

const createEmptyBoxCell = (): MutableBoxCell => ({
  total: 0,
  contributors: new Map<number, PrepBoxContributor>(),
});

interface BoxGroupIdentity {
  key: string;
  name: string;
  isCustomBox: boolean;
}

const getBoxGroupIdentity = (
  line: Pick<PrepBoxLineInput, "variantId" | "nameSnapshot" | "isCustomBox">
): BoxGroupIdentity => {
  const trimmed = line.nameSnapshot.trim();

  if (line.isCustomBox && line.variantId === null) {
    const name = trimmed.length > 0 ? trimmed : "Custom Box";

    return {
      key: `custom:${name}`,
      name,
      isCustomBox: true,
    };
  }

  const normalizedMenuName = trimmed
    .replaceAll(MENU_BOX_EGGLESS_RE, "")
    .replaceAll(MULTI_SPACE_RE, " ")
    .trim();

  const name =
    normalizedMenuName.length > 0 ? normalizedMenuName : "Assorted Box";

  return {
    key: `box:${name}`,
    name,
    isCustomBox: false,
  };
};

const addBoxToCell = (cell: MutableBoxCell, line: PrepBoxLineInput): void => {
  cell.total = addSafeInteger(cell.total, line.quantity);

  const regularDelta = line.egglessMode === "regular" ? line.quantity : 0;
  const egglessDelta = line.egglessMode === "eggless" ? line.quantity : 0;
  const mixedDelta = line.egglessMode === "mixed" ? line.quantity : 0;

  const existing = cell.contributors.get(line.orderId);

  if (existing === undefined) {
    cell.contributors.set(line.orderId, {
      orderId: line.orderId,
      orderNo: line.orderNo,
      customerName: line.customerName,
      dueOn: line.dueOn,
      quantity: line.quantity,
      regularQuantity: regularDelta,
      egglessQuantity: egglessDelta,
      mixedQuantity: mixedDelta,
    });
  } else {
    existing.quantity = addSafeInteger(existing.quantity, line.quantity);
    existing.regularQuantity = addSafeInteger(
      existing.regularQuantity,
      regularDelta
    );
    existing.egglessQuantity = addSafeInteger(
      existing.egglessQuantity,
      egglessDelta
    );
    existing.mixedQuantity = addSafeInteger(existing.mixedQuantity, mixedDelta);
  }
};

const compareBoxRows = (left: PrepBoxRow, right: PrepBoxRow): number => {
  if (left.isCustomBox !== right.isCustomBox) {
    return left.isCustomBox ? 1 : -1;
  }

  return left.name.localeCompare(right.name);
};

export interface ComputePrepBoxesInput {
  lines: readonly PrepBoxLineInput[];
  range: PrepRange;
}

const accumulateBoxDemand = (
  lines: readonly PrepBoxLineInput[],
  range: PrepRange
) => {
  const groups = new Map<string, MutableBoxGroup>();
  const activeDates = new Set<string>();
  const totalOrderIdsToPack = new Set<number>();
  const totalSeasonOrderIds = new Set<number>();
  let totalBoxesToPack = 0;
  let totalSeasonBoxes = 0;

  const getGroup = (line: PrepBoxLineInput): MutableBoxGroup => {
    const identity = getBoxGroupIdentity(line);
    const existing = groups.get(identity.key);

    if (existing !== undefined) {
      return existing;
    }

    const created: MutableBoxGroup = {
      key: identity.key,
      name: identity.name,
      isCustomBox: identity.isCustomBox,
      overdue: createEmptyBoxCell(),
      byDate: new Map<string, MutableBoxCell>(),
      regularToPack: 0,
      egglessToPack: 0,
      mixedToPack: 0,
      orderIdsToPack: new Set<number>(),
      seasonTotal: 0,
      seasonOrderIds: new Set<number>(),
      seasonPackedOrCompleted: 0,
    };

    groups.set(identity.key, created);

    return created;
  };

  for (const line of lines) {
    if (!line.isBox || line.orderStatus === "cancelled" || line.quantity <= 0) {
      continue;
    }

    const isOpenUnpackedInRange =
      line.orderStatus === "open" && !line.isPacked && line.dueOn <= range.to;

    if (!isOpenUnpackedInRange && !line.inSeasonScope) {
      continue;
    }

    const group = getGroup(line);

    if (line.inSeasonScope) {
      group.seasonTotal = addSafeInteger(group.seasonTotal, line.quantity);
      group.seasonOrderIds.add(line.orderId);
      totalSeasonOrderIds.add(line.orderId);
      totalSeasonBoxes = addSafeInteger(totalSeasonBoxes, line.quantity);

      if (line.orderStatus === "completed" || line.isPacked) {
        group.seasonPackedOrCompleted = addSafeInteger(
          group.seasonPackedOrCompleted,
          line.quantity
        );
      }
    }

    if (!isOpenUnpackedInRange) {
      continue;
    }

    group.orderIdsToPack.add(line.orderId);
    totalOrderIdsToPack.add(line.orderId);
    totalBoxesToPack = addSafeInteger(totalBoxesToPack, line.quantity);

    if (line.egglessMode === "eggless") {
      group.egglessToPack = addSafeInteger(group.egglessToPack, line.quantity);
    } else if (line.egglessMode === "mixed") {
      group.mixedToPack = addSafeInteger(group.mixedToPack, line.quantity);
    } else {
      group.regularToPack = addSafeInteger(group.regularToPack, line.quantity);
    }

    if (line.dueOn < range.from) {
      addBoxToCell(group.overdue, line);
      continue;
    }

    let dayCell = group.byDate.get(line.dueOn);

    if (dayCell === undefined) {
      dayCell = createEmptyBoxCell();
      group.byDate.set(line.dueOn, dayCell);
    }

    addBoxToCell(dayCell, line);
    activeDates.add(line.dueOn);
  }

  return {
    groups,
    activeDates,
    boxSummary: {
      totalOrdersToPack: totalOrderIdsToPack.size,
      totalBoxesToPack,
      totalSeasonOrders: totalSeasonOrderIds.size,
      totalSeasonBoxes,
    },
  };
};

/**
 * Computes box-packing counts (Assorted and Custom boxes only) across the
 * selected prep date range and the full active season scope.
 */
export const computePrepBoxes = (
  input: ComputePrepBoxesInput
): PrepBoxesResult => {
  const { lines, range } = input;

  if (range.from > range.to) {
    throw new RangeError("Prep range start date must be on or before end date");
  }

  const { groups, activeDates, boxSummary } = accumulateBoxDemand(lines, range);
  const dates = [...activeDates].toSorted();

  let hasOverdue = false;
  const boxes: PrepBoxRow[] = [];

  for (const group of groups.values()) {
    const overdue = group.overdue.total;
    const byDate: Record<string, number> = {};
    const contributorsByDate: Record<string, PrepBoxContributor[]> = {};
    let inRangeTotal = 0;

    for (const date of dates) {
      const cell = group.byDate.get(date);

      if (cell !== undefined && cell.total > 0) {
        byDate[date] = cell.total;
        contributorsByDate[date] = sortByDueOnThenOrder(
          cell.contributors.values()
        );
        inRangeTotal = addSafeInteger(inRangeTotal, cell.total);
      }
    }

    const toPack = addSafeInteger(overdue, inRangeTotal);

    if (toPack === 0 && group.seasonTotal === 0) {
      continue;
    }

    if (overdue > 0) {
      hasOverdue = true;
    }

    boxes.push({
      key: group.key,
      name: group.name,
      isCustomBox: group.isCustomBox,
      overdue,
      byDate,
      toPack,
      regularToPack: group.regularToPack,
      egglessToPack: group.egglessToPack,
      mixedToPack: group.mixedToPack,
      orderCount: group.orderIdsToPack.size,
      overdueContributors: sortByDueOnThenOrder(
        group.overdue.contributors.values()
      ),
      contributorsByDate,
      seasonTotal: group.seasonTotal,
      seasonOrderCount: group.seasonOrderIds.size,
      seasonPackedOrCompleted: group.seasonPackedOrCompleted,
    });
  }

  boxes.sort(compareBoxRows);

  return {
    boxes,
    boxSummary,
    dates,
    hasOverdue,
  };
};

export const collectDayOverviewOrders = (
  rows: readonly PrepRow[],
  scope: PrepDayOverviewScope,
  boxRows: readonly PrepBoxRow[] = []
): PrepDayOverviewOrder[] => {
  const byOrderId = new Map<number, PrepDayOverviewOrder>();

  const getOrCreateOrder = (contributor: {
    orderId: number;
    orderNo: string;
    customerName: string;
    dueOn: string;
  }): PrepDayOverviewOrder => {
    let orderEntry = byOrderId.get(contributor.orderId);

    if (orderEntry === undefined) {
      orderEntry = {
        orderId: contributor.orderId,
        orderNo: contributor.orderNo,
        customerName: contributor.customerName,
        dueOn: contributor.dueOn,
        items: [],
        boxes: [],
      };
      byOrderId.set(contributor.orderId, orderEntry);
    }

    return orderEntry;
  };

  for (const row of rows) {
    const contributors =
      scope.kind === "overdue"
        ? row.overdueContributors
        : (row.contributorsByDate[scope.date] ?? []);

    for (const contributor of contributors) {
      const orderEntry = getOrCreateOrder(contributor);

      orderEntry.items.push({
        stockItemId: row.stockItemId,
        name: row.name,
        unit: row.unit,
        isEggless: row.isEggless,
        quantity: contributor.quantity,
        directQuantity: contributor.directQuantity,
        boxQuantity: contributor.boxQuantity,
        lines: contributor.lines,
      });
    }
  }

  for (const boxRow of boxRows) {
    const contributors =
      scope.kind === "overdue"
        ? boxRow.overdueContributors
        : (boxRow.contributorsByDate[scope.date] ?? []);

    for (const contributor of contributors) {
      const orderEntry = getOrCreateOrder(contributor);

      orderEntry.boxes.push({
        key: boxRow.key,
        name: boxRow.name,
        isCustomBox: boxRow.isCustomBox,
        quantity: contributor.quantity,
        regularQuantity: contributor.regularQuantity,
        egglessQuantity: contributor.egglessQuantity,
        mixedQuantity: contributor.mixedQuantity,
      });
    }
  }

  return sortByDueOnThenOrder(byOrderId.values());
};

export const PREP_CONTAINER_BUCKETS = [
  "sweets_chocolates",
  "box",
  "cake",
  "baked",
  "drink",
  "other",
] as const;

export type PrepContainerBucket = (typeof PREP_CONTAINER_BUCKETS)[number];

const PREP_CONTAINER_BUCKET_LABELS: Record<PrepContainerBucket, string> = {
  sweets_chocolates: "Sweets & chocolates",
  box: "Assorted & custom boxes",
  cake: "Cakes",
  baked: "Baked treats",
  drink: "Drinks",
  other: "Other",
};

const PRODUCT_CATEGORY_ORDER = new Map<ProductCategory, number>(
  PRODUCT_CATEGORIES.map((category, index) => [category, index])
);

const CONTAINER_BUCKET_ORDER = new Map<PrepContainerBucket, number>(
  PREP_CONTAINER_BUCKETS.map((bucket, index) => [bucket, index])
);

const EGGLESS_MODE_ORDER: Record<EgglessMode, number> = {
  regular: 0,
  mixed: 1,
  eggless: 2,
};

export interface PrepPackLineInput {
  orderId: number;
  orderNo: string;
  customerName: string;
  orderStatus: OrderStatus;
  seasonId: number;
  dueOn: string;
  isPacked: boolean;
  quantity: number;
  variantId: number | null;
  productName: string | null;
  productCategory: ProductCategory | null;
  productSortOrder: number | null;
  variantLabel: string | null;
  variantSortOrder: number | null;
  nameSnapshot: string;
  isCustomBox: boolean;
  egglessMode: EgglessMode;
}

export interface PrepPackContributor {
  orderId: number;
  orderNo: string;
  customerName: string;
  dueOn: string;
  quantity: number;
  regularQuantity: number;
  egglessQuantity: number;
  mixedQuantity: number;
}

export interface PrepPackSizeRow {
  key: string;
  sizeLabel: string;
  toPack: number;
  overdue: number;
  orderCount: number;
  regularToPack: number;
  egglessToPack: number;
  mixedToPack: number;
  seasonTotal: number;
  seasonOrderCount: number;
  contributors: PrepPackContributor[];
}

export interface PrepPackProductRow {
  key: string;
  productName: string;
  category: ProductCategory;
  isCustomBox: boolean;
  egglessMode: EgglessMode;
  totalToPack: number;
  totalSeason: number;
  sizes: PrepPackSizeRow[];
}

export interface PrepContainerTotal {
  bucket: PrepContainerBucket;
  bucketLabel: string;
  sizeLabel: string;
  toPack: number;
  seasonTotal: number;
}

export interface PrepPacksResult {
  packGroups: PrepPackProductRow[];
  containerTotals: PrepContainerTotal[];
}

export interface PrepUnlinkedLine {
  lineId: number;
  orderId: number;
  orderNo: string;
  customerName: string;
  dueOn: string;
  nameSnapshot: string;
  quantity: number;
}

export interface PrepUnlinkedLineInput {
  lineId: number;
  orderId: number;
  orderNo: string;
  customerName: string;
  orderStatus: OrderStatus;
  dueOn: string;
  isPacked: boolean;
  nameSnapshot: string;
  quantity: number;
  componentCount: number;
}

/**
 * Collects open, unpacked order lines due on or before `range.to` (including
 * overdue lines due before `range.from`) that have zero linked stock components.
 */
export const collectUnlinkedPrepLines = (
  lines: readonly PrepUnlinkedLineInput[],
  range: PrepRange
): PrepUnlinkedLine[] => {
  if (range.from > range.to) {
    throw new RangeError("Prep range start date must be on or before end date");
  }

  const unlinked: PrepUnlinkedLine[] = [];

  for (const line of lines) {
    if (
      line.orderStatus !== "open" ||
      line.isPacked ||
      line.dueOn > range.to ||
      line.componentCount > 0 ||
      line.quantity <= 0
    ) {
      continue;
    }

    unlinked.push({
      lineId: line.lineId,
      orderId: line.orderId,
      orderNo: line.orderNo,
      customerName: line.customerName,
      dueOn: line.dueOn,
      nameSnapshot: line.nameSnapshot,
      quantity: line.quantity,
    });
  }

  return unlinked.toSorted((left, right) => {
    if (left.dueOn !== right.dueOn) {
      return left.dueOn < right.dueOn ? -1 : 1;
    }

    if (left.orderNo !== right.orderNo) {
      return left.orderNo < right.orderNo ? -1 : 1;
    }

    if (left.orderId !== right.orderId) {
      return left.orderId - right.orderId;
    }

    return left.lineId - right.lineId;
  });
};

export interface PackLineIdentity {
  productKey: string;
  productName: string;
  category: ProductCategory;
  isCustomBox: boolean;
  rowEgglessMode: EgglessMode;
  productSortOrder: number;
  sizeLabel: string;
  variantSortOrder: number;
}

interface MutablePackSize {
  key: string;
  sizeLabel: string;
  variantSortOrder: number;
  toPack: number;
  overdue: number;
  regularToPack: number;
  egglessToPack: number;
  mixedToPack: number;
  orderIdsToPack: Set<number>;
  seasonTotal: number;
  seasonOrderIds: Set<number>;
  contributors: Map<string, PrepPackContributor>;
}

interface MutablePackProduct {
  key: string;
  productName: string;
  category: ProductCategory;
  isCustomBox: boolean;
  egglessMode: EgglessMode;
  productSortOrder: number;
  sizes: Map<string, MutablePackSize>;
}

interface MutableContainerTotal {
  bucket: PrepContainerBucket;
  sizeLabel: string;
  minSortOrder: number;
  toPack: number;
  seasonTotal: number;
}

const mapCategoryToContainerBucket = (
  category: ProductCategory
): PrepContainerBucket => {
  if (category === "sweet" || category === "chocolate") {
    return "sweets_chocolates";
  }

  return category;
};

const resolveNonEmptyLabel = (
  primary: string | null,
  fallback: string,
  defaultLabel: string
): string => {
  if (primary !== null && primary.trim().length > 0) {
    return primary.trim();
  }

  if (fallback.length > 0) {
    return fallback;
  }

  return defaultLabel;
};

const normalizeMenuBoxProductName = (raw: string): string => {
  const normalized = raw
    .replaceAll(MENU_BOX_EGGLESS_RE, "")
    .replaceAll(MULTI_SPACE_RE, " ")
    .trim();

  return normalized.length > 0 ? normalized : "Assorted Box";
};

export const getPackLineIdentity = (
  line: Pick<
    PrepPackLineInput,
    | "variantId"
    | "productName"
    | "productCategory"
    | "productSortOrder"
    | "variantLabel"
    | "variantSortOrder"
    | "nameSnapshot"
    | "isCustomBox"
    | "egglessMode"
  >
): PackLineIdentity => {
  const snapshotTrimmed = line.nameSnapshot.trim();
  const isBoxProduct = line.productCategory === "box" || line.isCustomBox;

  if (isBoxProduct) {
    if (line.isCustomBox && line.variantId === null) {
      const productName =
        snapshotTrimmed.length > 0 ? snapshotTrimmed : "Custom Box";

      return {
        productKey: `box:custom:${productName}`,
        productName,
        category: "box",
        isCustomBox: true,
        rowEgglessMode: "regular",
        productSortOrder: Number.MAX_SAFE_INTEGER,
        sizeLabel: "Custom",
        variantSortOrder: Number.MAX_SAFE_INTEGER,
      };
    }

    const rawProductName =
      line.productName !== null && line.productName.trim().length > 0
        ? line.productName
        : snapshotTrimmed;

    const productName = normalizeMenuBoxProductName(rawProductName);

    const sizeLabel =
      line.variantLabel !== null && line.variantLabel.trim().length > 0
        ? line.variantLabel.trim()
        : "Standard";

    return {
      productKey: `box:menu:${productName}`,
      productName,
      category: "box",
      isCustomBox: false,
      rowEgglessMode: "regular",
      productSortOrder: line.productSortOrder ?? Number.MAX_SAFE_INTEGER,
      sizeLabel,
      variantSortOrder: line.variantSortOrder ?? Number.MAX_SAFE_INTEGER,
    };
  }

  if (line.variantId === null) {
    const productName =
      snapshotTrimmed.length > 0 ? snapshotTrimmed : "Custom item";

    return {
      productKey: `other:${productName}:${line.egglessMode}`,
      productName,
      category: "other",
      isCustomBox: false,
      rowEgglessMode: line.egglessMode,
      productSortOrder: Number.MAX_SAFE_INTEGER,
      sizeLabel: "Custom",
      variantSortOrder: Number.MAX_SAFE_INTEGER,
    };
  }

  const category = line.productCategory ?? "other";

  const productName = resolveNonEmptyLabel(
    line.productName,
    snapshotTrimmed,
    "Item"
  );

  const sizeLabel = resolveNonEmptyLabel(line.variantLabel, "", "Standard");

  return {
    productKey: `${category}:${productName}:${line.egglessMode}`,
    productName,
    category,
    isCustomBox: false,
    rowEgglessMode: line.egglessMode,
    productSortOrder: line.productSortOrder ?? Number.MAX_SAFE_INTEGER,
    sizeLabel,
    variantSortOrder: line.variantSortOrder ?? Number.MAX_SAFE_INTEGER,
  };
};

const addPackContributor = (
  contributors: Map<string, PrepPackContributor>,
  line: PrepPackLineInput
): void => {
  const key = `${line.orderId}::${line.dueOn}`;
  const regularDelta = line.egglessMode === "regular" ? line.quantity : 0;
  const egglessDelta = line.egglessMode === "eggless" ? line.quantity : 0;
  const mixedDelta = line.egglessMode === "mixed" ? line.quantity : 0;
  const existing = contributors.get(key);

  if (existing === undefined) {
    contributors.set(key, {
      orderId: line.orderId,
      orderNo: line.orderNo,
      customerName: line.customerName,
      dueOn: line.dueOn,
      quantity: line.quantity,
      regularQuantity: regularDelta,
      egglessQuantity: egglessDelta,
      mixedQuantity: mixedDelta,
    });

    return;
  }

  existing.quantity = addSafeInteger(existing.quantity, line.quantity);
  existing.regularQuantity = addSafeInteger(
    existing.regularQuantity,
    regularDelta
  );
  existing.egglessQuantity = addSafeInteger(
    existing.egglessQuantity,
    egglessDelta
  );
  existing.mixedQuantity = addSafeInteger(existing.mixedQuantity, mixedDelta);
};

const compareMutablePackProducts = (
  left: MutablePackProduct,
  right: MutablePackProduct
): number => {
  const leftCat =
    PRODUCT_CATEGORY_ORDER.get(left.category) ?? Number.MAX_SAFE_INTEGER;

  const rightCat =
    PRODUCT_CATEGORY_ORDER.get(right.category) ?? Number.MAX_SAFE_INTEGER;

  if (leftCat !== rightCat) {
    return leftCat - rightCat;
  }

  if (left.productSortOrder !== right.productSortOrder) {
    return left.productSortOrder - right.productSortOrder;
  }

  const nameCompare = left.productName.localeCompare(right.productName);

  if (nameCompare !== 0) {
    return nameCompare;
  }

  return (
    EGGLESS_MODE_ORDER[left.egglessMode] - EGGLESS_MODE_ORDER[right.egglessMode]
  );
};

const compareMutablePackSizes = (
  left: MutablePackSize,
  right: MutablePackSize
): number => {
  if (left.variantSortOrder !== right.variantSortOrder) {
    return left.variantSortOrder - right.variantSortOrder;
  }

  return left.sizeLabel.localeCompare(right.sizeLabel);
};

const compareMutableContainerTotals = (
  left: MutableContainerTotal,
  right: MutableContainerTotal
): number => {
  const leftBucket =
    CONTAINER_BUCKET_ORDER.get(left.bucket) ?? Number.MAX_SAFE_INTEGER;

  const rightBucket =
    CONTAINER_BUCKET_ORDER.get(right.bucket) ?? Number.MAX_SAFE_INTEGER;

  if (leftBucket !== rightBucket) {
    return leftBucket - rightBucket;
  }

  if (left.minSortOrder !== right.minSortOrder) {
    return left.minSortOrder - right.minSortOrder;
  }

  return left.sizeLabel.localeCompare(right.sizeLabel);
};

/**
 * Computes per-product, per-size pack counts and aggregate container totals
 * for the Prep "By pack" view.
 */
export const computePrepPacks = (
  lines: readonly PrepPackLineInput[],
  range: PrepRange,
  activeSeasonId: number | null
): PrepPacksResult => {
  if (range.from > range.to) {
    throw new RangeError("Prep range start date must be on or before end date");
  }

  const productsByKey = new Map<string, MutablePackProduct>();
  const containersByKey = new Map<string, MutableContainerTotal>();

  const getOrCreateProduct = (
    identity: PackLineIdentity
  ): MutablePackProduct => {
    const existing = productsByKey.get(identity.productKey);

    if (existing !== undefined) {
      if (identity.productSortOrder < existing.productSortOrder) {
        existing.productSortOrder = identity.productSortOrder;
      }

      return existing;
    }

    const created: MutablePackProduct = {
      key: identity.productKey,
      productName: identity.productName,
      category: identity.category,
      isCustomBox: identity.isCustomBox,
      egglessMode: identity.rowEgglessMode,
      productSortOrder: identity.productSortOrder,
      sizes: new Map<string, MutablePackSize>(),
    };

    productsByKey.set(identity.productKey, created);

    return created;
  };

  const getOrCreateSize = (
    product: MutablePackProduct,
    identity: PackLineIdentity
  ): MutablePackSize => {
    const sizeKey = `${product.key}::${identity.sizeLabel}`;
    const existing = product.sizes.get(sizeKey);

    if (existing !== undefined) {
      if (identity.variantSortOrder < existing.variantSortOrder) {
        existing.variantSortOrder = identity.variantSortOrder;
      }

      return existing;
    }

    const created: MutablePackSize = {
      key: sizeKey,
      sizeLabel: identity.sizeLabel,
      variantSortOrder: identity.variantSortOrder,
      toPack: 0,
      overdue: 0,
      regularToPack: 0,
      egglessToPack: 0,
      mixedToPack: 0,
      orderIdsToPack: new Set<number>(),
      seasonTotal: 0,
      seasonOrderIds: new Set<number>(),
      contributors: new Map<string, PrepPackContributor>(),
    };

    product.sizes.set(sizeKey, created);

    return created;
  };

  const getOrCreateContainer = (
    bucket: PrepContainerBucket,
    sizeLabel: string,
    sortOrder: number
  ): MutableContainerTotal => {
    const key = `${bucket}::${sizeLabel}`;
    const existing = containersByKey.get(key);

    if (existing !== undefined) {
      if (sortOrder < existing.minSortOrder) {
        existing.minSortOrder = sortOrder;
      }

      return existing;
    }

    const created: MutableContainerTotal = {
      bucket,
      sizeLabel,
      minSortOrder: sortOrder,
      toPack: 0,
      seasonTotal: 0,
    };

    containersByKey.set(key, created);

    return created;
  };

  for (const line of lines) {
    if (line.orderStatus === "cancelled" || line.quantity <= 0) {
      continue;
    }

    const inSeasonScope =
      activeSeasonId === null || line.seasonId === activeSeasonId;

    const isOpenUnpackedInRange =
      line.orderStatus === "open" && !line.isPacked && line.dueOn <= range.to;

    if (!isOpenUnpackedInRange && !inSeasonScope) {
      continue;
    }

    const identity = getPackLineIdentity(line);
    const product = getOrCreateProduct(identity);
    const size = getOrCreateSize(product, identity);
    const bucket = mapCategoryToContainerBucket(identity.category);

    const container = getOrCreateContainer(
      bucket,
      identity.sizeLabel,
      identity.variantSortOrder
    );

    if (inSeasonScope) {
      size.seasonTotal = addSafeInteger(size.seasonTotal, line.quantity);
      size.seasonOrderIds.add(line.orderId);
      container.seasonTotal = addSafeInteger(
        container.seasonTotal,
        line.quantity
      );
    }

    if (!isOpenUnpackedInRange) {
      continue;
    }

    size.toPack = addSafeInteger(size.toPack, line.quantity);
    size.orderIdsToPack.add(line.orderId);
    container.toPack = addSafeInteger(container.toPack, line.quantity);

    if (line.dueOn < range.from) {
      size.overdue = addSafeInteger(size.overdue, line.quantity);
    }

    if (line.egglessMode === "eggless") {
      size.egglessToPack = addSafeInteger(size.egglessToPack, line.quantity);
    } else if (line.egglessMode === "mixed") {
      size.mixedToPack = addSafeInteger(size.mixedToPack, line.quantity);
    } else {
      size.regularToPack = addSafeInteger(size.regularToPack, line.quantity);
    }

    addPackContributor(size.contributors, line);
  }

  const sortedProducts = [...productsByKey.values()].toSorted(
    compareMutablePackProducts
  );

  const packGroups: PrepPackProductRow[] = [];

  for (const product of sortedProducts) {
    const sortedSizes = [...product.sizes.values()].toSorted(
      compareMutablePackSizes
    );

    const sizes: PrepPackSizeRow[] = [];
    let totalToPack = 0;
    let totalSeason = 0;

    for (const size of sortedSizes) {
      if (size.toPack === 0 && size.seasonTotal === 0) {
        continue;
      }

      totalToPack = addSafeInteger(totalToPack, size.toPack);
      totalSeason = addSafeInteger(totalSeason, size.seasonTotal);

      sizes.push({
        key: size.key,
        sizeLabel: size.sizeLabel,
        toPack: size.toPack,
        overdue: size.overdue,
        orderCount: size.orderIdsToPack.size,
        regularToPack: size.regularToPack,
        egglessToPack: size.egglessToPack,
        mixedToPack: size.mixedToPack,
        seasonTotal: size.seasonTotal,
        seasonOrderCount: size.seasonOrderIds.size,
        contributors: sortByDueOnThenOrder(size.contributors.values()),
      });
    }

    if (sizes.length === 0) {
      continue;
    }

    packGroups.push({
      key: product.key,
      productName: product.productName,
      category: product.category,
      isCustomBox: product.isCustomBox,
      egglessMode: product.egglessMode,
      totalToPack,
      totalSeason,
      sizes,
    });
  }

  const containerTotals: PrepContainerTotal[] = [...containersByKey.values()]
    .filter((entry) => entry.toPack > 0 || entry.seasonTotal > 0)
    .toSorted(compareMutableContainerTotals)
    .map((entry) => ({
      bucket: entry.bucket,
      bucketLabel: PREP_CONTAINER_BUCKET_LABELS[entry.bucket],
      sizeLabel: entry.sizeLabel,
      toPack: entry.toPack,
      seasonTotal: entry.seasonTotal,
    }));

  return {
    packGroups,
    containerTotals,
  };
};
