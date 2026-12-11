import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";

import { todayInKolkata } from "../../shared/order-logic";
import { computeDefaultPrepRange, computePrepTable } from "../../shared/prep";
import type { PrepOrderLineInput, PrepRange, PrepRow } from "../../shared/prep";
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
}

export type PrepSummaryResult =
  | { ok: true; data: PrepSummaryData }
  | { ok: false; status: 400; error: string };

export interface PrepSummaryOptions {
  from?: string;
  to?: string;
}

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
        })
        .from(stockItems)
        .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
        .all();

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

      return {
        ok: true,
        data: {
          range: table.range,
          defaultRange,
          today,
          activeSeason,
          dates: table.dates,
          hasOverdue: table.hasOverdue,
          rows: table.rows,
        },
      };
    },
    { behavior: "deferred" }
  );
