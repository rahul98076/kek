import { PRODUCT_CATEGORIES } from "./domain";
import type {
  DerivedOrderStatus,
  EgglessMode,
  FulfilmentType,
  OrderStatus,
  ProductCategory,
  StockUnit,
} from "./domain";
import { formatQuantity } from "./format";
import { extractPhoneSearchDigits } from "./order-logic";
import { getPackLineIdentity } from "./prep";
import type { PackLineIdentity, PrepRange } from "./prep";

const NON_DIGITS_RE = /\D/gu;
const APPROX_PAREN_RE = /\s*\(approx\.[^)]*\)/giu;
const MULTI_SPACE_RE = /\s+/gu;

const PRODUCT_CATEGORY_ORDER = new Map<ProductCategory, number>(
  PRODUCT_CATEGORIES.map((category, index) => [category, index])
);

const EGGLESS_MODE_ORDER: Record<EgglessMode, number> = {
  regular: 0,
  mixed: 1,
  eggless: 2,
};

export interface PackingComponent {
  stockItemId: number;
  stockItemName: string;
  stockItemUnit: StockUnit;
  quantityPerUnit: number;
}

export interface PackingLine {
  id: number;
  variantId: number | null;
  nameSnapshot: string;
  quantity: number;
  isEggless: boolean;
  isCustomBox: boolean;
  isBox: boolean;
  egglessMode: EgglessMode;
  notes: string | null;
  packedAt: number | null;
  sortOrder: number;
  productName: string | null;
  productCategory: ProductCategory | null;
  productSortOrder: number | null;
  variantLabel: string | null;
  variantSortOrder: number | null;
  packKey: string;
  components: PackingComponent[];
  recipeComponents: PackingComponent[] | null;
}

export interface PackingOrder {
  id: number;
  orderNo: string;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  customerAltPhone: string | null;
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  fulfilment: FulfilmentType;
  status: OrderStatus;
  derivedStatus: DerivedOrderStatus;
  updatedAt: number;
  hasEggless: boolean;
  specialRequests: string | null;
  remarks: string | null;
  lines: PackingLine[];
}

export interface PackingFilters {
  notPackedYet: boolean;
  egglessOnly: boolean;
  boxesOnly: boolean;
  search: string;
  itemKey: string | null;
}

export interface PackingSummary {
  ordersToPack: number;
  itemsToPack: number;
  packedOrders: number;
}

export interface FilteredPackingOrdersResult {
  orders: PackingOrder[];
  summary: PackingSummary;
}

export interface PackingGridColumn {
  key: string;
  packKey: string;
  productName: string;
  sizeLabel: string;
  shortLabel: string;
  category: ProductCategory;
  egglessMode: EgglessMode;
  isCustomBox: boolean;
  toPackTotal: number;
}

export interface PackingGridCategoryGroup {
  category: ProductCategory;
  columns: PackingGridColumn[];
}

export interface PackingGridCell {
  totalQuantity: number;
  packedQuantity: number;
  unpackedQuantity: number;
  allPacked: boolean;
  lineIds: number[];
}

export interface PackingGridRow {
  order: PackingOrder;
  isOverdue: boolean;
  packedLineCount: number;
  totalLineCount: number;
  cells: Record<string, PackingGridCell>;
}

export interface PackingGridData {
  columns: PackingGridColumn[];
  categoryGroups: PackingGridCategoryGroup[];
  rows: PackingGridRow[];
}

/**
 * Returns the canonical pack size key matching `computePrepPacks` (`PrepPackSizeRow.key`).
 */
export const getPackingLineKey = (
  line: Pick<
    PackingLine,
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
): string => {
  const identity = getPackLineIdentity(line);

  return `${identity.productKey}::${identity.sizeLabel}`;
};

const replaceFractions = (text: string): string =>
  text.replaceAll("1/2", "½").replaceAll("1/4", "¼").replaceAll("3/4", "¾");

/**
 * Formats a compact column header for the Packing grid (e.g. `Marzipan ½ kg`).
 */
export const formatShortPackingHeader = (
  productName: string,
  sizeLabel: string,
  egglessMode: EgglessMode
): string => {
  const cleanName = replaceFractions(productName.trim());

  const cleanSize = replaceFractions(
    sizeLabel.replaceAll(APPROX_PAREN_RE, "").replaceAll(MULTI_SPACE_RE, " ")
  ).trim();

  let modeSuffix = "";

  if (egglessMode === "eggless") {
    modeSuffix = " (Eggless)";
  } else if (egglessMode === "mixed") {
    modeSuffix = " (Mixed)";
  }

  if (
    cleanSize.length === 0 ||
    cleanSize === "Standard" ||
    cleanSize === "Custom"
  ) {
    return `${cleanName}${modeSuffix}`;
  }

  return `${cleanName}${modeSuffix} ${cleanSize}`;
};

const aggregateComponentsByStockId = (
  components: readonly PackingComponent[]
): Map<number, PackingComponent> => {
  const map = new Map<number, PackingComponent>();

  for (const component of components) {
    const existing = map.get(component.stockItemId);

    if (existing === undefined) {
      map.set(component.stockItemId, { ...component });
    } else {
      existing.quantityPerUnit += component.quantityPerUnit;
    }
  }

  return map;
};

/**
 * Formats a short muted contents/changes line for custom boxes or edited assorted boxes.
 * Returns null for non-boxes and for unedited standard menu boxes.
 */
export const formatBoxContentsDiff = (
  line: Pick<
    PackingLine,
    "variantId" | "isCustomBox" | "isBox" | "components" | "recipeComponents"
  >
): string | null => {
  if (!line.isBox && !line.isCustomBox) {
    return null;
  }

  if (line.isCustomBox || line.variantId === null) {
    if (line.components.length === 0) {
      return null;
    }

    return line.components
      .map(
        (component) =>
          `${component.stockItemName} ${formatQuantity(component.quantityPerUnit, component.stockItemUnit)}`
      )
      .join(" · ");
  }

  if (line.recipeComponents === null) {
    return null;
  }

  const actualMap = aggregateComponentsByStockId(line.components);
  const recipeMap = aggregateComponentsByStockId(line.recipeComponents);
  const parts: string[] = [];

  for (const [stockItemId, actual] of actualMap) {
    const recipe = recipeMap.get(stockItemId);

    if (recipe === undefined) {
      parts.push(
        `+ ${actual.stockItemName} ${formatQuantity(actual.quantityPerUnit, actual.stockItemUnit)}`
      );
      continue;
    }

    if (recipe.quantityPerUnit !== actual.quantityPerUnit) {
      parts.push(
        `${actual.stockItemName} ${formatQuantity(actual.quantityPerUnit, actual.stockItemUnit)} (std ${formatQuantity(recipe.quantityPerUnit, recipe.stockItemUnit)})`
      );
    }
  }

  for (const [stockItemId, recipe] of recipeMap) {
    if (!actualMap.has(stockItemId)) {
      parts.push(`no ${recipe.stockItemName}`);
    }
  }

  return parts.length === 0 ? null : parts.join(" · ");
};

const matchesText = (value: string | null, query: string): boolean =>
  value !== null && value.toLowerCase().includes(query);

const matchesPhoneDigits = (value: string | null, digits: string): boolean =>
  value !== null && value.replaceAll(NON_DIGITS_RE, "").includes(digits);

const matchesPackingSearch = (
  order: PackingOrder,
  rawSearch: string
): boolean => {
  const query = rawSearch.trim().toLowerCase();

  if (query.length === 0) {
    return true;
  }

  if (
    order.orderNo.toLowerCase().includes(query) ||
    order.customerName.toLowerCase().includes(query) ||
    matchesText(order.customerPhone, query) ||
    matchesText(order.customerAltPhone, query) ||
    matchesText(order.remarks, query) ||
    matchesText(order.specialRequests, query)
  ) {
    return true;
  }

  if (
    order.lines.some((line) => line.nameSnapshot.toLowerCase().includes(query))
  ) {
    return true;
  }

  const digits = extractPhoneSearchDigits(rawSearch);

  return (
    digits !== null &&
    (matchesPhoneDigits(order.customerPhone, digits) ||
      matchesPhoneDigits(order.customerAltPhone, digits))
  );
};

const hasUnpackedLines = (order: PackingOrder): boolean =>
  order.lines.some((line) => line.packedAt === null);

const isOrderFullyPacked = (order: PackingOrder): boolean =>
  order.lines.length > 0 && order.lines.every((line) => line.packedAt !== null);

const isOrderDoneForFilter = (
  order: PackingOrder,
  itemKey: string | null
): boolean => {
  if (itemKey === null) {
    return isOrderFullyPacked(order);
  }

  const matchingLines = order.lines.filter((line) => line.packKey === itemKey);

  return (
    matchingLines.length > 0 &&
    matchingLines.every((line) => line.packedAt !== null)
  );
};

const comparePackingOrders = (
  left: PackingOrder,
  right: PackingOrder
): number => {
  if (left.dueOn !== right.dueOn) {
    return left.dueOn < right.dueOn ? -1 : 1;
  }

  if (left.orderNo !== right.orderNo) {
    return left.orderNo < right.orderNo ? -1 : 1;
  }

  return left.id - right.id;
};

/**
 * Filters and sorts open orders for the Packing screen.
 * - Excludes completed and cancelled orders, and orders due after `range.to`.
 * - Always includes overdue open orders (`dueOn < range.from`) that still have unpacked lines.
 * - Computes summary counts before applying `notPackedYet`, so `packedOrders` tracks completed packs in scope.
 */
export const filterAndSortPackingOrders = (
  orders: readonly PackingOrder[],
  range: PrepRange,
  filters: PackingFilters
): FilteredPackingOrdersResult => {
  const matched: PackingOrder[] = [];

  for (const order of orders) {
    if (order.status !== "open" || order.dueOn > range.to) {
      continue;
    }

    const isOverdue = order.dueOn < range.from;

    if (isOverdue && !hasUnpackedLines(order)) {
      continue;
    }

    if (filters.egglessOnly && !order.hasEggless) {
      continue;
    }

    if (
      filters.boxesOnly &&
      !order.lines.some((line) => line.isBox || line.isCustomBox)
    ) {
      continue;
    }

    if (
      filters.itemKey !== null &&
      !order.lines.some((line) => line.packKey === filters.itemKey)
    ) {
      continue;
    }

    if (!matchesPackingSearch(order, filters.search)) {
      continue;
    }

    matched.push(order);
  }

  let ordersToPack = 0;
  let itemsToPack = 0;
  let packedOrders = 0;

  for (const order of matched) {
    if (isOrderDoneForFilter(order, filters.itemKey)) {
      packedOrders += 1;
      continue;
    }

    ordersToPack += 1;

    for (const line of order.lines) {
      if (
        line.packedAt === null &&
        (filters.itemKey === null || line.packKey === filters.itemKey)
      ) {
        itemsToPack += line.quantity;
      }
    }
  }

  const visible = filters.notPackedYet
    ? matched.filter((order) => !isOrderDoneForFilter(order, filters.itemKey))
    : matched;

  return {
    orders: visible.toSorted(comparePackingOrders),
    summary: {
      ordersToPack,
      itemsToPack,
      packedOrders,
    },
  };
};

interface MutableGridColumn {
  key: string;
  packKey: string;
  egglessMode: EgglessMode;
  identity: PackLineIdentity;
  toPackTotal: number;
}

const compareGridColumns = (
  left: MutableGridColumn,
  right: MutableGridColumn
): number => {
  const leftCat =
    PRODUCT_CATEGORY_ORDER.get(left.identity.category) ??
    Number.MAX_SAFE_INTEGER;

  const rightCat =
    PRODUCT_CATEGORY_ORDER.get(right.identity.category) ??
    Number.MAX_SAFE_INTEGER;

  if (leftCat !== rightCat) {
    return leftCat - rightCat;
  }

  if (left.identity.productSortOrder !== right.identity.productSortOrder) {
    return left.identity.productSortOrder - right.identity.productSortOrder;
  }

  const nameCompare = left.identity.productName.localeCompare(
    right.identity.productName
  );

  if (nameCompare !== 0) {
    return nameCompare;
  }

  const egglessCompare =
    EGGLESS_MODE_ORDER[left.egglessMode] -
    EGGLESS_MODE_ORDER[right.egglessMode];

  if (egglessCompare !== 0) {
    return egglessCompare;
  }

  if (left.identity.variantSortOrder !== right.identity.variantSortOrder) {
    return left.identity.variantSortOrder - right.identity.variantSortOrder;
  }

  return left.identity.sizeLabel.localeCompare(right.identity.sizeLabel);
};

/**
 * Builds the Packing grid matrix (orders × menu item+size columns) grouped by
 * product category in menu order. Regular, mixed, and eggless boxes appear as
 * separate columns whose `toPackTotal` values sum to `computePrepPacks` totals
 * for the same `packKey`.
 */
export const buildPackingGrid = (
  orders: readonly PackingOrder[],
  range: PrepRange
): PackingGridData => {
  const columnsByKey = new Map<string, MutableGridColumn>();
  const rows: PackingGridRow[] = [];

  for (const order of orders) {
    const cells: Record<string, PackingGridCell> = {};
    let packedLineCount = 0;

    for (const line of order.lines) {
      const isPacked = line.packedAt !== null;

      if (isPacked) {
        packedLineCount += 1;
      }

      const identity = getPackLineIdentity(line);
      const packKey = `${identity.productKey}::${identity.sizeLabel}`;

      const key =
        identity.category === "box"
          ? `${packKey}::${line.egglessMode}`
          : packKey;

      let column = columnsByKey.get(key);

      if (column === undefined) {
        column = {
          key,
          packKey,
          egglessMode: line.egglessMode,
          identity,
          toPackTotal: 0,
        };
        columnsByKey.set(key, column);
      } else {
        if (identity.productSortOrder < column.identity.productSortOrder) {
          column.identity.productSortOrder = identity.productSortOrder;
        }

        if (identity.variantSortOrder < column.identity.variantSortOrder) {
          column.identity.variantSortOrder = identity.variantSortOrder;
        }
      }

      if (!isPacked) {
        column.toPackTotal += line.quantity;
      }

      const existingCell = cells[key];

      if (existingCell === undefined) {
        cells[key] = {
          totalQuantity: line.quantity,
          packedQuantity: isPacked ? line.quantity : 0,
          unpackedQuantity: isPacked ? 0 : line.quantity,
          allPacked: isPacked,
          lineIds: [line.id],
        };
      } else {
        existingCell.totalQuantity += line.quantity;

        if (isPacked) {
          existingCell.packedQuantity += line.quantity;
        } else {
          existingCell.unpackedQuantity += line.quantity;
          existingCell.allPacked = false;
        }

        existingCell.lineIds.push(line.id);
      }
    }

    rows.push({
      order,
      isOverdue: order.dueOn < range.from,
      packedLineCount,
      totalLineCount: order.lines.length,
      cells,
    });
  }

  const columns: PackingGridColumn[] = [...columnsByKey.values()]
    .toSorted(compareGridColumns)
    .map((column) => ({
      key: column.key,
      packKey: column.packKey,
      productName: column.identity.productName,
      sizeLabel: column.identity.sizeLabel,
      shortLabel: formatShortPackingHeader(
        column.identity.productName,
        column.identity.sizeLabel,
        column.egglessMode
      ),
      category: column.identity.category,
      egglessMode: column.egglessMode,
      isCustomBox: column.identity.isCustomBox,
      toPackTotal: column.toPackTotal,
    }));

  const categoryGroups: PackingGridCategoryGroup[] = PRODUCT_CATEGORIES.map(
    (category) => ({
      category,
      columns: columns.filter((column) => column.category === category),
    })
  ).filter((group) => group.columns.length > 0);

  return {
    columns,
    categoryGroups,
    rows,
  };
};
