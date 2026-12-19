import { and, asc, eq, isNull, lte, ne, or, sql } from "drizzle-orm";

import {
  classifyLineEgglessMode,
  todayInKolkata,
} from "../../shared/order-logic";
import {
  collectUnlinkedPrepLines,
  computeDefaultPrepRange,
  computePrepBoxes,
  computePrepPacks,
  computePrepTable,
} from "../../shared/prep";
import type {
  PrepBoxLineInput,
  PrepBoxRow,
  PrepBoxSummary,
  PrepContainerTotal,
  PrepOrderLineInput,
  PrepPackLineInput,
  PrepPackProductRow,
  PrepRange,
  PrepRow,
  PrepUnlinkedLine,
  PrepUnlinkedLineInput,
} from "../../shared/prep";
import type { Db } from "../db/client";
import {
  customers,
  orderLineComponents,
  orderLines,
  orders,
  products,
  seasons,
  stockItems,
  variants,
} from "../db/schema";
import { getStockOnHandMap } from "./stock";

export interface PrepActiveSeasonSummary {
  id: number;
  name: string;
  startsOn: string | null;
  endsOn: string | null;
}

export interface PrepSummaryData {
  range: PrepRange;
  defaultRange: PrepRange;
  today: string;
  activeSeason: PrepActiveSeasonSummary | null;
  dates: string[];
  hasOverdue: boolean;
  rows: PrepRow[];
  boxes: PrepBoxRow[];
  boxSummary: PrepBoxSummary;
  packs: PrepPackProductRow[];
  containerTotals: PrepContainerTotal[];
  unlinkedLines: PrepUnlinkedLine[];
}

export type PrepSummaryResult =
  | { ok: true; data: PrepSummaryData }
  | { ok: false; status: 400; error: string };

export interface PrepSummaryOptions {
  from?: string;
  to?: string;
}

type ReadTx = Pick<Db, "select">;

interface PrepScopeLinesResult {
  boxLines: PrepBoxLineInput[];
  packLines: PrepPackLineInput[];
  unlinkedCandidates: PrepUnlinkedLineInput[];
}

const loadPrepScopeLines = (
  tx: ReadTx,
  input: {
    activeSeasonId: number | null;
    range: PrepRange;
    stockItemIsEgglessById: ReadonlyMap<number, boolean>;
    stockIdsWithCounterpart: ReadonlySet<number>;
  }
): PrepScopeLinesResult => {
  const {
    activeSeasonId,
    range,
    stockItemIsEgglessById,
    stockIdsWithCounterpart,
  } = input;

  const scopeCondition =
    activeSeasonId === null
      ? ne(orders.status, "cancelled")
      : or(
          and(
            eq(orders.seasonId, activeSeasonId),
            ne(orders.status, "cancelled")
          ),
          and(
            eq(orders.status, "open"),
            lte(orders.dueOn, range.to),
            isNull(orderLines.packedAt)
          )
        );

  const scopeComponentRows = tx
    .select({
      lineId: orderLines.id,
      variantId: orderLines.variantId,
      nameSnapshot: orderLines.nameSnapshot,
      isEggless: orderLines.isEggless,
      isCustomBox: orderLines.isCustomBox,
      packedAt: orderLines.packedAt,
      quantity: orderLines.quantity,
      productName: products.name,
      productCategory: products.category,
      productSortOrder: products.sortOrder,
      variantLabel: variants.label,
      variantSortOrder: variants.sortOrder,
      orderId: orders.id,
      orderNo: orders.orderNo,
      seasonId: orders.seasonId,
      customerName: customers.name,
      orderStatus: orders.status,
      dueOn: orders.dueOn,
      stockItemId: orderLineComponents.stockItemId,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orderLines.orderId, orders.id))
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .leftJoin(variants, eq(orderLines.variantId, variants.id))
    .leftJoin(products, eq(variants.productId, products.id))
    .leftJoin(
      orderLineComponents,
      eq(orderLineComponents.orderLineId, orderLines.id)
    )
    .where(scopeCondition)
    .orderBy(asc(orderLines.sortOrder), asc(orderLines.id))
    .all();

  const scopeLinesById = new Map<
    number,
    {
      lineId: number;
      variantId: number | null;
      nameSnapshot: string;
      isEggless: boolean;
      isCustomBox: boolean;
      isPacked: boolean;
      quantity: number;
      productName: string | null;
      productCategory: (typeof scopeComponentRows)[number]["productCategory"];
      productSortOrder: number | null;
      variantLabel: string | null;
      variantSortOrder: number | null;
      orderId: number;
      orderNo: string;
      seasonId: number;
      customerName: string;
      orderStatus: (typeof scopeComponentRows)[number]["orderStatus"];
      dueOn: string;
      componentStockItemIds: number[];
    }
  >();

  for (const row of scopeComponentRows) {
    let entry = scopeLinesById.get(row.lineId);

    if (entry === undefined) {
      entry = {
        lineId: row.lineId,
        variantId: row.variantId,
        nameSnapshot: row.nameSnapshot,
        isEggless: row.isEggless,
        isCustomBox: row.isCustomBox,
        isPacked: row.packedAt !== null,
        quantity: row.quantity,
        productName: row.productName,
        productCategory: row.productCategory,
        productSortOrder: row.productSortOrder,
        variantLabel: row.variantLabel,
        variantSortOrder: row.variantSortOrder,
        orderId: row.orderId,
        orderNo: row.orderNo,
        seasonId: row.seasonId,
        customerName: row.customerName,
        orderStatus: row.orderStatus,
        dueOn: row.dueOn,
        componentStockItemIds: [],
      };
      scopeLinesById.set(row.lineId, entry);
    }

    if (row.stockItemId !== null) {
      entry.componentStockItemIds.push(row.stockItemId);
    }
  }

  const boxLines: PrepBoxLineInput[] = [];
  const packLines: PrepPackLineInput[] = [];
  const unlinkedCandidates: PrepUnlinkedLineInput[] = [];

  for (const entry of scopeLinesById.values()) {
    unlinkedCandidates.push({
      lineId: entry.lineId,
      orderId: entry.orderId,
      orderNo: entry.orderNo,
      customerName: entry.customerName,
      orderStatus: entry.orderStatus,
      dueOn: entry.dueOn,
      isPacked: entry.isPacked,
      nameSnapshot: entry.nameSnapshot,
      quantity: entry.quantity,
      componentCount: entry.componentStockItemIds.length,
    });

    const egglessMode = classifyLineEgglessMode({
      isEggless: entry.isEggless,
      components: entry.componentStockItemIds.map((stockItemId) => ({
        stockItemIsEggless: stockItemIsEgglessById.get(stockItemId) === true,
        stockItemHasEgglessCounterpart:
          stockIdsWithCounterpart.has(stockItemId),
      })),
    });

    packLines.push({
      orderId: entry.orderId,
      orderNo: entry.orderNo,
      customerName: entry.customerName,
      orderStatus: entry.orderStatus,
      seasonId: entry.seasonId,
      dueOn: entry.dueOn,
      isPacked: entry.isPacked,
      quantity: entry.quantity,
      variantId: entry.variantId,
      productName: entry.productName,
      productCategory: entry.productCategory,
      productSortOrder: entry.productSortOrder,
      variantLabel: entry.variantLabel,
      variantSortOrder: entry.variantSortOrder,
      nameSnapshot: entry.nameSnapshot,
      isCustomBox: entry.isCustomBox,
      egglessMode,
    });

    const isBox =
      entry.isCustomBox ||
      entry.productCategory === "box" ||
      entry.componentStockItemIds.length > 1;

    if (!isBox) {
      continue;
    }

    boxLines.push({
      lineId: entry.lineId,
      variantId: entry.variantId,
      nameSnapshot: entry.nameSnapshot,
      isCustomBox: entry.isCustomBox,
      isBox: true,
      orderId: entry.orderId,
      orderNo: entry.orderNo,
      customerName: entry.customerName,
      orderStatus: entry.orderStatus,
      dueOn: entry.dueOn,
      isPacked: entry.isPacked,
      quantity: entry.quantity,
      egglessMode,
      inSeasonScope:
        activeSeasonId === null || entry.seasonId === activeSeasonId,
    });
  }

  return { boxLines, packLines, unlinkedCandidates };
};

export const getPrepSummary = (
  db: Db,
  options: PrepSummaryOptions
): PrepSummaryResult =>
  db.transaction(
    (tx): PrepSummaryResult => {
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

      const itemRows = tx
        .select({
          id: stockItems.id,
          name: stockItems.name,
          unit: stockItems.unit,
          group: stockItems.group,
          isEggless: stockItems.isEggless,
          isActive: stockItems.isActive,
          sortOrder: stockItems.sortOrder,
          egglessCounterpartId: stockItems.egglessCounterpartId,
        })
        .from(stockItems)
        .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
        .all();

      const stockItemIsEgglessById = new Map<number, boolean>();
      const stockIdsWithCounterpart = new Set<number>();

      for (const item of itemRows) {
        stockItemIsEgglessById.set(item.id, item.isEggless);

        if (item.egglessCounterpartId !== null) {
          stockIdsWithCounterpart.add(item.id);
          stockIdsWithCounterpart.add(item.egglessCounterpartId);
        }
      }

      const onHandByStockItemId = getStockOnHandMap(tx);

      const componentRows = tx
        .select({
          lineId: orderLines.id,
          lineName: orderLines.nameSnapshot,
          isCustomBox: orderLines.isCustomBox,
          productCategory: products.category,
          orderId: orders.id,
          orderNo: orders.orderNo,
          customerName: customers.name,
          orderStatus: orders.status,
          dueOn: orders.dueOn,
          quantity: orderLines.quantity,
          stockItemId: orderLineComponents.stockItemId,
          quantityPerUnit: orderLineComponents.quantityPerUnit,
        })
        .from(orderLines)
        .innerJoin(orders, eq(orderLines.orderId, orders.id))
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .innerJoin(
          orderLineComponents,
          eq(orderLineComponents.orderLineId, orderLines.id)
        )
        .leftJoin(variants, eq(orderLines.variantId, variants.id))
        .leftJoin(products, eq(variants.productId, products.id))
        .where(
          and(
            eq(orders.status, "open"),
            lte(orders.dueOn, range.to),
            isNull(orderLines.packedAt)
          )
        )
        .orderBy(asc(orderLines.sortOrder), asc(orderLines.id))
        .all();

      const linesById = new Map<
        number,
        {
          lineId: number;
          lineName: string;
          isCustomBox: boolean;
          productCategory: (typeof componentRows)[number]["productCategory"];
          orderId: number;
          orderNo: string;
          customerName: string;
          orderStatus: (typeof componentRows)[number]["orderStatus"];
          dueOn: string;
          isPacked: boolean;
          quantity: number;
          components: { stockItemId: number; quantityPerUnit: number }[];
        }
      >();

      for (const row of componentRows) {
        let entry = linesById.get(row.lineId);

        if (entry === undefined) {
          entry = {
            lineId: row.lineId,
            lineName: row.lineName,
            isCustomBox: row.isCustomBox,
            productCategory: row.productCategory,
            orderId: row.orderId,
            orderNo: row.orderNo,
            customerName: row.customerName,
            orderStatus: row.orderStatus,
            dueOn: row.dueOn,
            isPacked: false,
            quantity: row.quantity,
            components: [],
          };
          linesById.set(row.lineId, entry);
        }

        entry.components.push({
          stockItemId: row.stockItemId,
          quantityPerUnit: row.quantityPerUnit,
        });
      }

      const lines: PrepOrderLineInput[] = [...linesById.values()].map(
        (entry) => ({
          lineId: entry.lineId,
          lineName: entry.lineName,
          orderId: entry.orderId,
          orderNo: entry.orderNo,
          customerName: entry.customerName,
          orderStatus: entry.orderStatus,
          dueOn: entry.dueOn,
          isPacked: entry.isPacked,
          isBox:
            entry.isCustomBox ||
            entry.productCategory === "box" ||
            entry.components.length > 1,
          quantity: entry.quantity,
          components: entry.components,
        })
      );

      const table = computePrepTable({
        stockItems: itemRows,
        onHandByStockItemId,
        lines,
        range,
      });

      const { boxLines, packLines, unlinkedCandidates } = loadPrepScopeLines(
        tx,
        {
          activeSeasonId: activeSeason?.id ?? null,
          range,
          stockItemIsEgglessById,
          stockIdsWithCounterpart,
        }
      );

      const boxResult = computePrepBoxes({
        lines: boxLines,
        range,
      });

      const packsResult = computePrepPacks(
        packLines,
        range,
        activeSeason?.id ?? null
      );

      const unlinkedLines = collectUnlinkedPrepLines(unlinkedCandidates, range);

      const mergedDates = [
        ...new Set([...table.dates, ...boxResult.dates]),
      ].toSorted();

      return {
        ok: true,
        data: {
          range: table.range,
          defaultRange,
          today,
          activeSeason,
          dates: mergedDates,
          hasOverdue: table.hasOverdue || boxResult.hasOverdue,
          rows: table.rows,
          boxes: boxResult.boxes,
          boxSummary: boxResult.boxSummary,
          packs: packsResult.packGroups,
          containerTotals: packsResult.containerTotals,
          unlinkedLines,
        },
      };
    },
    { behavior: "deferred" }
  );
