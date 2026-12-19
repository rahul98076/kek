import { and, asc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";

import {
  classifyLineEgglessMode,
  deriveOrderStatus,
  todayInKolkata,
} from "../../shared/order-logic";
import { getPackingLineKey } from "../../shared/packing";
import type {
  PackingComponent,
  PackingLine,
  PackingOrder,
} from "../../shared/packing";
import { computeDefaultPrepRange } from "../../shared/prep";
import type { PrepRange } from "../../shared/prep";
import type { Db } from "../db/client";
import {
  customers,
  orderLineComponents,
  orderLines,
  orders,
  products,
  seasons,
  stockItems,
  variantComponents,
  variants,
} from "../db/schema";
import type { PrepActiveSeasonSummary } from "./prep";

export interface PackingSummaryData {
  range: PrepRange;
  defaultRange: PrepRange;
  today: string;
  activeSeason: PrepActiveSeasonSummary | null;
  orders: PackingOrder[];
}

export type PackingSummaryResult =
  | { ok: true; data: PackingSummaryData }
  | { ok: false; status: 400; error: string };

export interface PackingSummaryOptions {
  from?: string;
  to?: string;
}

type ReadTx = Pick<Db, "select">;

const loadVariantRecipes = (
  tx: ReadTx,
  variantIds: readonly number[]
): Map<number, PackingComponent[]> => {
  const recipeByVariant = new Map<number, PackingComponent[]>();

  if (variantIds.length === 0) {
    return recipeByVariant;
  }

  const rows = tx
    .select({
      variantId: variantComponents.variantId,
      stockItemId: variantComponents.stockItemId,
      quantityPerUnit: variantComponents.quantity,
      stockItemName: stockItems.name,
      stockItemUnit: stockItems.unit,
    })
    .from(variantComponents)
    .innerJoin(stockItems, eq(variantComponents.stockItemId, stockItems.id))
    .where(inArray(variantComponents.variantId, [...variantIds]))
    .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
    .all();

  for (const row of rows) {
    const list = recipeByVariant.get(row.variantId) ?? [];
    list.push({
      stockItemId: row.stockItemId,
      stockItemName: row.stockItemName,
      stockItemUnit: row.stockItemUnit,
      quantityPerUnit: row.quantityPerUnit,
    });
    recipeByVariant.set(row.variantId, list);
  }

  return recipeByVariant;
};

interface RawLineComponent {
  stockItemId: number;
  stockItemName: string;
  stockItemUnit: "g" | "pc";
  stockItemIsEggless: boolean;
  quantityPerUnit: number;
}

const loadLineComponentsAndCounterparts = (
  tx: ReadTx,
  orderIds: readonly number[]
) => {
  const componentRows = tx
    .select({
      orderLineId: orderLineComponents.orderLineId,
      stockItemId: orderLineComponents.stockItemId,
      quantityPerUnit: orderLineComponents.quantityPerUnit,
      stockItemName: stockItems.name,
      stockItemUnit: stockItems.unit,
      stockItemIsEggless: stockItems.isEggless,
    })
    .from(orderLineComponents)
    .innerJoin(orderLines, eq(orderLineComponents.orderLineId, orderLines.id))
    .innerJoin(stockItems, eq(orderLineComponents.stockItemId, stockItems.id))
    .where(inArray(orderLines.orderId, [...orderIds]))
    .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
    .all();

  const counterpartLinks =
    componentRows.length === 0
      ? []
      : tx
          .select({
            id: stockItems.id,
            egglessCounterpartId: stockItems.egglessCounterpartId,
          })
          .from(stockItems)
          .where(isNotNull(stockItems.egglessCounterpartId))
          .all();

  const stockIdsWithCounterpart = new Set<number>();

  for (const link of counterpartLinks) {
    stockIdsWithCounterpart.add(link.id);

    if (link.egglessCounterpartId !== null) {
      stockIdsWithCounterpart.add(link.egglessCounterpartId);
    }
  }

  const componentsByLine = new Map<number, RawLineComponent[]>();

  for (const row of componentRows) {
    const list = componentsByLine.get(row.orderLineId) ?? [];
    list.push({
      stockItemId: row.stockItemId,
      stockItemName: row.stockItemName,
      stockItemUnit: row.stockItemUnit,
      stockItemIsEggless: row.stockItemIsEggless,
      quantityPerUnit: row.quantityPerUnit,
    });
    componentsByLine.set(row.orderLineId, list);
  }

  return { componentsByLine, stockIdsWithCounterpart };
};

interface RawOrderLineRow {
  id: number;
  orderId: number;
  variantId: number | null;
  nameSnapshot: string;
  quantity: number;
  isEggless: boolean;
  isCustomBox: boolean;
  notes: string | null;
  packedAt: Date | null;
  sortOrder: number;
  productName: string | null;
  productCategory: PackingLine["productCategory"];
  productSortOrder: number | null;
  variantLabel: string | null;
  variantSortOrder: number | null;
}

const buildPackingLinesByOrder = (
  tx: ReadTx,
  lineRows: readonly RawOrderLineRow[],
  componentsByLine: ReadonlyMap<number, RawLineComponent[]>,
  stockIdsWithCounterpart: ReadonlySet<number>
) => {
  const boxVariantIdSet = new Set<number>();

  for (const line of lineRows) {
    const lineComponents = componentsByLine.get(line.id) ?? [];

    const isBox =
      line.isCustomBox ||
      line.productCategory === "box" ||
      lineComponents.length > 1;

    if (isBox && line.variantId !== null) {
      boxVariantIdSet.add(line.variantId);
    }
  }

  const recipeByVariant = loadVariantRecipes(tx, [...boxVariantIdSet]);
  const linesByOrder = new Map<number, PackingLine[]>();
  const orderHasEgglessComponent = new Set<number>();

  for (const line of lineRows) {
    const rawComponents = componentsByLine.get(line.id) ?? [];

    if (rawComponents.some((component) => component.stockItemIsEggless)) {
      orderHasEgglessComponent.add(line.orderId);
    }

    const egglessMode = classifyLineEgglessMode({
      isEggless: line.isEggless,
      components: rawComponents.map((component) => ({
        stockItemIsEggless: component.stockItemIsEggless,
        stockItemHasEgglessCounterpart: stockIdsWithCounterpart.has(
          component.stockItemId
        ),
      })),
    });

    const isBox =
      line.isCustomBox ||
      line.productCategory === "box" ||
      rawComponents.length > 1;

    const components: PackingComponent[] = rawComponents.map((component) => ({
      stockItemId: component.stockItemId,
      stockItemName: component.stockItemName,
      stockItemUnit: component.stockItemUnit,
      quantityPerUnit: component.quantityPerUnit,
    }));

    const lineWithoutKey: Omit<PackingLine, "packKey"> = {
      id: line.id,
      variantId: line.variantId,
      nameSnapshot: line.nameSnapshot,
      quantity: line.quantity,
      isEggless: line.isEggless,
      isCustomBox: line.isCustomBox,
      isBox,
      egglessMode,
      notes: line.notes,
      packedAt: line.packedAt === null ? null : line.packedAt.getTime(),
      sortOrder: line.sortOrder,
      productName: line.productName,
      productCategory: line.productCategory,
      productSortOrder: line.productSortOrder,
      variantLabel: line.variantLabel,
      variantSortOrder: line.variantSortOrder,
      components,
      recipeComponents:
        isBox && line.variantId !== null
          ? (recipeByVariant.get(line.variantId) ?? null)
          : null,
    };

    const list = linesByOrder.get(line.orderId) ?? [];
    list.push({
      ...lineWithoutKey,
      packKey: getPackingLineKey(lineWithoutKey),
    });
    linesByOrder.set(line.orderId, list);
  }

  return { linesByOrder, orderHasEgglessComponent };
};

const loadPackingOrdersInScope = (
  tx: ReadTx,
  range: PrepRange
): PackingOrder[] => {
  const orderRows = tx
    .select({
      id: orders.id,
      orderNo: orders.orderNo,
      customerId: orders.customerId,
      customerName: customers.name,
      customerPhone: customers.phone,
      customerAltPhone: customers.altPhone,
      dueOn: orders.dueOn,
      dueTime: orders.dueTime,
      dueSlot: orders.dueSlot,
      fulfilment: orders.fulfilment,
      status: orders.status,
      updatedAt: orders.updatedAt,
      specialRequests: orders.specialRequests,
      remarks: orders.remarks,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(and(eq(orders.status, "open"), lte(orders.dueOn, range.to)))
    .orderBy(asc(orders.dueOn), asc(orders.orderNo), asc(orders.id))
    .all();

  if (orderRows.length === 0) {
    return [];
  }

  const orderIds = orderRows.map((row) => row.id);

  const lineRows = tx
    .select({
      id: orderLines.id,
      orderId: orderLines.orderId,
      variantId: orderLines.variantId,
      nameSnapshot: orderLines.nameSnapshot,
      quantity: orderLines.quantity,
      isEggless: orderLines.isEggless,
      isCustomBox: orderLines.isCustomBox,
      notes: orderLines.notes,
      packedAt: orderLines.packedAt,
      sortOrder: orderLines.sortOrder,
      productName: products.name,
      productCategory: products.category,
      productSortOrder: products.sortOrder,
      variantLabel: variants.label,
      variantSortOrder: variants.sortOrder,
    })
    .from(orderLines)
    .leftJoin(variants, eq(orderLines.variantId, variants.id))
    .leftJoin(products, eq(variants.productId, products.id))
    .where(inArray(orderLines.orderId, orderIds))
    .orderBy(asc(orderLines.sortOrder), asc(orderLines.id))
    .all();

  const { componentsByLine, stockIdsWithCounterpart } =
    lineRows.length === 0
      ? {
          componentsByLine: new Map<number, RawLineComponent[]>(),
          stockIdsWithCounterpart: new Set<number>(),
        }
      : loadLineComponentsAndCounterparts(tx, orderIds);

  const { linesByOrder, orderHasEgglessComponent } = buildPackingLinesByOrder(
    tx,
    lineRows,
    componentsByLine,
    stockIdsWithCounterpart
  );

  const result: PackingOrder[] = [];

  for (const order of orderRows) {
    const orderLineList = linesByOrder.get(order.id) ?? [];
    const hasUnpacked = orderLineList.some((line) => line.packedAt === null);

    if (order.dueOn < range.from && !hasUnpacked) {
      continue;
    }

    result.push({
      id: order.id,
      orderNo: order.orderNo,
      customerId: order.customerId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerAltPhone: order.customerAltPhone,
      dueOn: order.dueOn,
      dueTime: order.dueTime,
      dueSlot: order.dueSlot,
      fulfilment: order.fulfilment,
      status: order.status,
      derivedStatus: deriveOrderStatus(order.status, orderLineList),
      updatedAt: order.updatedAt.getTime(),
      hasEggless:
        orderLineList.some((line) => line.isEggless) ||
        orderHasEgglessComponent.has(order.id),
      specialRequests: order.specialRequests,
      remarks: order.remarks,
      lines: orderLineList,
    });
  }

  return result;
};

export const getPackingSummary = (
  db: Db,
  options: PackingSummaryOptions
): PackingSummaryResult =>
  db.transaction(
    (tx): PackingSummaryResult => {
      const today = todayInKolkata();

      const activeSeason =
        tx
          .select({
            id: seasons.id,
            name: seasons.name,
            startsOn: seasons.startsOn,
            endsOn: seasons.endsOn,
          })
          .from(seasons)
          .where(eq(seasons.isActive, true))
          .limit(1)
          .get() ?? null;

      let latestOpenOrderDueOn: string | null = null;

      if (activeSeason !== null) {
        const latestRow = tx
          .select({
            maxDueOn: sql<string | null>`MAX(${orders.dueOn})`,
          })
          .from(orders)
          .where(
            and(eq(orders.seasonId, activeSeason.id), eq(orders.status, "open"))
          )
          .get();

        latestOpenOrderDueOn = latestRow?.maxDueOn ?? null;
      }

      const defaultRange = computeDefaultPrepRange({
        today,
        activeSeasonEndsOn: activeSeason?.endsOn ?? null,
        latestOpenOrderDueOn,
      });

      const range: PrepRange = {
        from: options.from ?? defaultRange.from,
        to: options.to ?? defaultRange.to,
      };

      if (range.from > range.to) {
        return {
          ok: false,
          status: 400,
          error: "From date must be on or before to date",
        };
      }

      const packingOrders = loadPackingOrdersInScope(tx, range);

      return {
        ok: true,
        data: {
          range,
          defaultRange,
          today,
          activeSeason,
          orders: packingOrders,
        },
      };
    },
    { behavior: "deferred" }
  );
