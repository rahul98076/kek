import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { computeReports } from "../../shared/reports";
import type { ReportData } from "../../shared/reports";
import type { Db } from "../db/client";
import { orders, seasons } from "../db/schema";
import { hydrateOrdersByIds } from "./orders";
import type { HydratedOrderSummary } from "./orders";

const HYDRATE_BATCH_SIZE = 100;

export interface ReportSeasonOption {
  id: number;
  name: string;
  orderPrefix: string;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
}

export interface ReportsSummaryData extends ReportData {
  filter: {
    seasonId: number | "all";
    dueFrom: string | null;
    dueTo: string | null;
  };
  activeSeasonId: number | null;
  seasons: ReportSeasonOption[];
}

export type ReportsSummaryResult =
  | { ok: true; data: ReportsSummaryData }
  | { ok: false; status: 400 | 404; error: string };

export interface ReportsQueryOptions {
  seasonId?: number | "all";
  dueFrom?: string;
  dueTo?: string;
}

export const getReportsSummary = (
  db: Db,
  options: ReportsQueryOptions
): ReportsSummaryResult =>
  db.transaction(
    (tx): ReportsSummaryResult => {
      if (
        options.dueFrom !== undefined &&
        options.dueTo !== undefined &&
        options.dueFrom > options.dueTo
      ) {
        return {
          ok: false,
          status: 400,
          error: "From date must be on or before to date",
        };
      }

      const seasonRows = tx
        .select({
          id: seasons.id,
          name: seasons.name,
          orderPrefix: seasons.orderPrefix,
          startsOn: seasons.startsOn,
          endsOn: seasons.endsOn,
          isActive: seasons.isActive,
        })
        .from(seasons)
        .orderBy(desc(seasons.isActive), desc(seasons.id))
        .all();

      const activeSeason = seasonRows.find((s) => s.isActive) ?? null;
      const activeSeasonId = activeSeason?.id ?? null;

      let resolvedSeasonId: number | "all";

      if (options.seasonId === "all") {
        resolvedSeasonId = "all";
      } else if (options.seasonId === undefined) {
        resolvedSeasonId = activeSeasonId ?? "all";
      } else {
        const exists = seasonRows.some((s) => s.id === options.seasonId);

        if (!exists) {
          return {
            ok: false,
            status: 404,
            error: "Season not found",
          };
        }

        resolvedSeasonId = options.seasonId;
      }

      const conditions: SQL[] = [];

      if (resolvedSeasonId !== "all") {
        conditions.push(eq(orders.seasonId, resolvedSeasonId));
      }

      if (options.dueFrom !== undefined) {
        conditions.push(gte(orders.dueOn, options.dueFrom));
      }

      if (options.dueTo !== undefined) {
        conditions.push(lte(orders.dueOn, options.dueTo));
      }

      const orderRows =
        conditions.length === 0
          ? tx
              .select()
              .from(orders)
              .orderBy(asc(orders.dueOn), asc(orders.orderNo))
              .all()
          : tx
              .select()
              .from(orders)
              .where(and(...conditions))
              .orderBy(asc(orders.dueOn), asc(orders.orderNo))
              .all();

      const hydrated: HydratedOrderSummary[] = [];

      for (
        let offset = 0;
        offset < orderRows.length;
        offset += HYDRATE_BATCH_SIZE
      ) {
        const batch = orderRows.slice(offset, offset + HYDRATE_BATCH_SIZE);
        hydrated.push(...hydrateOrdersByIds(tx, batch));
      }

      const report = computeReports(hydrated);

      return {
        ok: true,
        data: {
          filter: {
            seasonId: resolvedSeasonId,
            dueFrom: options.dueFrom ?? null,
            dueTo: options.dueTo ?? null,
          },
          activeSeasonId,
          seasons: seasonRows,
          ...report,
        },
      };
    },
    { behavior: "deferred" }
  );
