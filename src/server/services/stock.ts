import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import type {
  MovementReason,
  StockGroup,
  StockUnit,
} from "../../shared/domain";
import {
  computeLineStockNeeds,
  summarizeStockHistory,
} from "../../shared/stock-logic";
import type {
  StockComponentQuantity,
  StockHistoryEntry,
  StockHistorySummary,
} from "../../shared/stock-logic";
import type { Db } from "../db/client";
import { orderLines, orders, stockItems, stockMovements } from "../db/schema";

type ReadDb = Pick<Db, "select">;

type WriteDb = Pick<Db, "select" | "insert" | "update" | "delete">;

export interface StockOnHandItem {
  id: number;
  name: string;
  unit: StockUnit;
  group: StockGroup;
  isEggless: boolean;
  isActive: boolean;
  sortOrder: number;
  onHand: number;
}

export interface NegativeStockWarning {
  stockItemId: number;
  stockItemName: string;
  unit: StockUnit;
  onHand: number;
}

export interface StockMovementRecord {
  id: number;
  stockItemId: number;
  stockItemName: string;
  stockItemUnit: StockUnit;
  stockItemIsEggless: boolean;
  delta: number;
  reason: MovementReason;
  orderLineId: number | null;
  orderId: number | null;
  orderNo: string | null;
  lineName: string | null;
  note: string | null;
  createdAt: number;
}

export const getStockOnHandMap = (
  db: ReadDb,
  stockItemIds?: readonly number[]
): Map<number, number> => {
  const result = new Map<number, number>();

  if (stockItemIds !== undefined && stockItemIds.length === 0) {
    return result;
  }

  const baseQuery = db
    .select({
      stockItemId: stockMovements.stockItemId,
      onHand: sql<number>`COALESCE(SUM(${stockMovements.delta}), 0)`,
    })
    .from(stockMovements);

  const rows = (
    stockItemIds === undefined
      ? baseQuery
      : baseQuery.where(inArray(stockMovements.stockItemId, [...stockItemIds]))
  )
    .groupBy(stockMovements.stockItemId)
    .all();

  for (const row of rows) {
    result.set(row.stockItemId, row.onHand);
  }

  return result;
};

export const getSingleStockItemOnHand = (
  db: ReadDb,
  stockItemId: number
): number => {
  const row = db
    .select({
      onHand: sql<number>`COALESCE(SUM(${stockMovements.delta}), 0)`,
    })
    .from(stockMovements)
    .where(eq(stockMovements.stockItemId, stockItemId))
    .get();

  return row === undefined ? 0 : row.onHand;
};

export const listStockOnHand = (
  db: ReadDb,
  includeAllInactive = false
): StockOnHandItem[] => {
  const items = db
    .select({
      id: stockItems.id,
      name: stockItems.name,
      unit: stockItems.unit,
      group: stockItems.group,
      isEggless: stockItems.isEggless,
      isActive: stockItems.isActive,
      sortOrder: stockItems.sortOrder,
    })
    .from(stockItems)
    .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
    .all();

  const onHandMap = getStockOnHandMap(db);
  const visible: StockOnHandItem[] = [];

  for (const item of items) {
    const onHand = onHandMap.get(item.id) ?? 0;

    if (includeAllInactive || item.isActive || onHand !== 0) {
      visible.push({ ...item, onHand });
    }
  }

  return visible;
};

export const findNegativeStockWarnings = (
  db: ReadDb,
  stockItemIds: readonly number[]
): NegativeStockWarning[] => {
  const uniqueIds = [...new Set(stockItemIds)];

  if (uniqueIds.length === 0) {
    return [];
  }

  const onHandMap = getStockOnHandMap(db, uniqueIds);
  const negativeIds = uniqueIds.filter((id) => (onHandMap.get(id) ?? 0) < 0);

  if (negativeIds.length === 0) {
    return [];
  }

  const itemRows = db
    .select({
      id: stockItems.id,
      name: stockItems.name,
      unit: stockItems.unit,
    })
    .from(stockItems)
    .where(inArray(stockItems.id, negativeIds))
    .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
    .all();

  return itemRows.map((item) => ({
    stockItemId: item.id,
    stockItemName: item.name,
    unit: item.unit,
    onHand: onHandMap.get(item.id) ?? 0,
  }));
};

export const writeLineStockMovements = (
  tx: WriteDb,
  options: {
    lineId: number | null;
    quantity: number;
    components: readonly StockComponentQuantity[];
    direction: "out" | "in";
    reason: MovementReason;
    note: string;
    createdAt: Date;
  }
): number[] => {
  const needs = computeLineStockNeeds({
    quantity: options.quantity,
    components: options.components,
  });

  const affectedIds: number[] = [];

  for (const need of needs) {
    if (need.quantity <= 0) {
      continue;
    }

    const delta = options.direction === "out" ? -need.quantity : need.quantity;

    tx.insert(stockMovements)
      .values({
        stockItemId: need.stockItemId,
        delta,
        reason: options.reason,
        orderLineId: options.lineId,
        note: options.note,
        createdAt: options.createdAt,
      })
      .run();

    affectedIds.push(need.stockItemId);
  }

  return affectedIds;
};

export interface MovementListFilters {
  stockItemId?: number;
  reason?: MovementReason;
  fromDate?: Date;
  toDate?: Date;
  limit: number;
  offset: number;
}

export interface StockMovementsPage {
  movements: StockMovementRecord[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export const listStockMovements = (
  db: ReadDb,
  filters: MovementListFilters
): StockMovementsPage => {
  const conditions: SQL[] = [];

  if (filters.stockItemId !== undefined) {
    conditions.push(eq(stockMovements.stockItemId, filters.stockItemId));
  }

  if (filters.reason !== undefined) {
    conditions.push(eq(stockMovements.reason, filters.reason));
  }

  if (filters.fromDate !== undefined) {
    conditions.push(gte(stockMovements.createdAt, filters.fromDate));
  }

  if (filters.toDate !== undefined) {
    conditions.push(lte(stockMovements.createdAt, filters.toDate));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const countBase = db
    .select({ total: sql<number>`COUNT(*)` })
    .from(stockMovements);

  const countRow = (
    whereClause === undefined ? countBase : countBase.where(whereClause)
  ).get();

  const total = countRow === undefined ? 0 : countRow.total;

  const selectBase = db
    .select({
      id: stockMovements.id,
      stockItemId: stockMovements.stockItemId,
      stockItemName: stockItems.name,
      stockItemUnit: stockItems.unit,
      stockItemIsEggless: stockItems.isEggless,
      delta: stockMovements.delta,
      reason: stockMovements.reason,
      orderLineId: stockMovements.orderLineId,
      orderId: orders.id,
      orderNo: orders.orderNo,
      lineName: orderLines.nameSnapshot,
      note: stockMovements.note,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(stockItems, eq(stockMovements.stockItemId, stockItems.id))
    .leftJoin(orderLines, eq(stockMovements.orderLineId, orderLines.id))
    .leftJoin(orders, eq(orderLines.orderId, orders.id));

  const rows = (
    whereClause === undefined ? selectBase : selectBase.where(whereClause)
  )
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(filters.limit)
    .offset(filters.offset)
    .all();

  const movements: StockMovementRecord[] = rows.map((row) => ({
    ...row,
    orderId: row.orderId ?? null,
    orderNo: row.orderNo ?? null,
    lineName: row.lineName ?? null,
    createdAt: row.createdAt.getTime(),
  }));

  return {
    movements,
    total,
    limit: filters.limit,
    offset: filters.offset,
    hasMore: filters.offset + movements.length < total,
  };
};

const DEFAULT_ITEM_HISTORY_LIMIT = 500;

export type StockItemHistoryEntry = StockHistoryEntry<StockMovementRecord>;

export interface StockItemHistoryResult {
  item: StockOnHandItem;
  summary: StockHistorySummary;
  entries: StockItemHistoryEntry[];
  totalCount: number;
}

export const getStockItemHistory = (
  db: Db,
  stockItemId: number,
  maxEntries: number = DEFAULT_ITEM_HISTORY_LIMIT
): StockItemHistoryResult | null =>
  db.transaction(
    (tx) => {
      const itemRow = tx
        .select({
          id: stockItems.id,
          name: stockItems.name,
          unit: stockItems.unit,
          group: stockItems.group,
          isEggless: stockItems.isEggless,
          isActive: stockItems.isActive,
          sortOrder: stockItems.sortOrder,
        })
        .from(stockItems)
        .where(eq(stockItems.id, stockItemId))
        .get();

      if (itemRow === undefined) {
        return null;
      }

      const rows = tx
        .select({
          id: stockMovements.id,
          stockItemId: stockMovements.stockItemId,
          stockItemName: stockItems.name,
          stockItemUnit: stockItems.unit,
          stockItemIsEggless: stockItems.isEggless,
          delta: stockMovements.delta,
          reason: stockMovements.reason,
          orderLineId: stockMovements.orderLineId,
          orderId: orders.id,
          orderNo: orders.orderNo,
          lineName: orderLines.nameSnapshot,
          note: stockMovements.note,
          createdAt: stockMovements.createdAt,
        })
        .from(stockMovements)
        .innerJoin(stockItems, eq(stockMovements.stockItemId, stockItems.id))
        .leftJoin(orderLines, eq(stockMovements.orderLineId, orderLines.id))
        .leftJoin(orders, eq(orderLines.orderId, orders.id))
        .where(eq(stockMovements.stockItemId, stockItemId))
        .orderBy(asc(stockMovements.createdAt), asc(stockMovements.id))
        .all();

      const chronological: StockMovementRecord[] = rows.map((row) => ({
        ...row,
        orderId: row.orderId ?? null,
        orderNo: row.orderNo ?? null,
        lineName: row.lineName ?? null,
        createdAt: row.createdAt.getTime(),
      }));

      const summarized = summarizeStockHistory(chronological);

      return {
        item: {
          ...itemRow,
          onHand: summarized.summary.onHand,
        },
        summary: summarized.summary,
        entries: summarized.entries.slice(0, maxEntries),
        totalCount: chronological.length,
      };
    },
    { behavior: "deferred" }
  );
