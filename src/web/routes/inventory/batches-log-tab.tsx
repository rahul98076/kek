import { useQuery } from "@tanstack/react-query";
import { HistoryIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { EgglessBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, readApiError, stockQueryKeys } from "@/lib/api";
import type { StockItem, StockMovementFilters } from "@/lib/api";
import {
  formatBatchDayHeading,
  formatSignedQuantity,
  formatTimeOnly,
} from "@/lib/format";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import { todayInKolkata } from "../../../shared/order-logic";
import { groupMovementsByKolkataDay } from "../../../shared/stock-logic";

const BATCHES_PAGE_SIZE = 200;

interface BatchesFilterState {
  stockItemId: string;
  from: string;
  to: string;
  offset: number;
}

const INITIAL_BATCH_FILTERS: BatchesFilterState = {
  stockItemId: "",
  from: "",
  to: "",
  offset: 0,
};

const hasActiveBatchFilters = (filters: BatchesFilterState): boolean =>
  filters.stockItemId.length > 0 ||
  filters.from.length > 0 ||
  filters.to.length > 0;

interface BatchDayCountLabelProps {
  date: string;
  stockItemId: string;
  pageCount: number;
  maySpanPage: boolean;
}

const BatchDayCountLabel = ({
  date,
  stockItemId,
  pageCount,
  maySpanPage,
}: BatchDayCountLabelProps) => {
  const dayCountQuery = useQuery({
    queryKey: stockQueryKeys.movements({
      stockItemId,
      reason: "batch",
      from: date,
      to: date,
      limit: 1,
      offset: 0,
    }),
    queryFn: async () => {
      const res = await api.api.stock.movements.$get({
        query: {
          stockItemId,
          reason: "batch",
          from: date,
          to: date,
          limit: "1",
          offset: "0",
        },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load day count"));
      }

      const result = await res.json();

      return result.total;
    },
    enabled: maySpanPage,
  });

  if (!maySpanPage) {
    return (
      <span className="text-muted-foreground text-xs">
        {pageCount} {pageCount === 1 ? "batch" : "batches"}
      </span>
    );
  }

  if (dayCountQuery.isSuccess) {
    const dayTotal = dayCountQuery.data;

    return (
      <span className="text-muted-foreground text-xs">
        {dayTotal} {dayTotal === 1 ? "batch" : "batches"}
      </span>
    );
  }

  return (
    <span className="text-muted-foreground text-xs">
      {pageCount} {pageCount === 1 ? "batch" : "batches"} on page
    </span>
  );
};

interface BatchesLogTabProps {
  items: readonly Pick<StockItem, "id" | "name" | "isActive">[];
  canLogBatch: boolean;
  onLogBatch: () => void;
  onSelectItem: (stockItemId: number) => void;
}

export const BatchesLogTab = ({
  items,
  canLogBatch,
  onLogBatch,
  onSelectItem,
}: BatchesLogTabProps) => {
  const [filters, setFilters] = useState<BatchesFilterState>(
    INITIAL_BATCH_FILTERS
  );

  const queryFilters: StockMovementFilters = useMemo(
    () => ({
      stockItemId: filters.stockItemId,
      reason: "batch",
      from: filters.from,
      to: filters.to,
      limit: BATCHES_PAGE_SIZE,
      offset: filters.offset,
    }),
    [filters]
  );

  const batchesQuery = useQuery({
    queryKey: stockQueryKeys.movements(queryFilters),
    queryFn: async () => {
      const res = await api.api.stock.movements.$get({
        query: {
          stockItemId: queryFilters.stockItemId,
          reason: queryFilters.reason,
          from: queryFilters.from,
          to: queryFilters.to,
          limit: String(queryFilters.limit),
          offset: String(queryFilters.offset),
        },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load batches"));
      }

      return await res.json();
    },
  });

  const { data } = batchesQuery;
  const total = data?.total ?? 0;
  const hasMore = data?.hasMore ?? false;
  const todayIso = todayInKolkata();

  const groupedDays = useMemo(
    () => groupMovementsByKolkataDay(data?.movements ?? []),
    [data?.movements]
  );

  const visibleCount = data?.movements.length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Batches made, grouped by day. Tap any batch to view item history.
        </p>
        <Button
          type="button"
          size="sm"
          disabled={!canLogBatch}
          onClick={onLogBatch}
        >
          <PlusIcon className="size-4" />
          Log batch
        </Button>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="batch-filter-item" className="text-xs">
              Stock item
            </Label>
            <NativeSelect
              id="batch-filter-item"
              value={filters.stockItemId}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  stockItemId: event.target.value,
                  offset: 0,
                }));
              }}
            >
              <option value="">All items</option>
              {items.map((item) => (
                <option key={item.id} value={String(item.id)}>
                  {item.isActive ? item.name : `${item.name} (inactive)`}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="batch-filter-from" className="text-xs">
              From date
            </Label>
            <Input
              id="batch-filter-from"
              type="date"
              value={filters.from}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  from: event.target.value,
                  offset: 0,
                }));
              }}
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor="batch-filter-to" className="text-xs">
                To date
              </Label>
              <Input
                id="batch-filter-to"
                type="date"
                value={filters.to}
                onChange={(event) => {
                  setFilters((prev) => ({
                    ...prev,
                    to: event.target.value,
                    offset: 0,
                  }));
                }}
              />
            </div>
            {hasActiveBatchFilters(filters) ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFilters(INITIAL_BATCH_FILTERS);
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {batchesQuery.isError ? (
        <ErrorBanner
          message={
            batchesQuery.error instanceof Error
              ? batchesQuery.error.message
              : "Could not load batches"
          }
        />
      ) : null}

      {batchesQuery.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading batches...</p>
      ) : null}

      {batchesQuery.isSuccess && visibleCount === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-muted-foreground text-sm">
              {hasActiveBatchFilters(filters)
                ? "No batches match the current filters."
                : "No batches logged yet."}
            </p>
            <Button
              type="button"
              size="sm"
              disabled={!canLogBatch}
              onClick={onLogBatch}
            >
              <PlusIcon className="size-4" />
              Log batch
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {total > BATCHES_PAGE_SIZE ? (
        <div className="text-muted-foreground flex items-center justify-between text-xs">
          <span>
            Showing {filters.offset + 1}–{filters.offset + visibleCount} of{" "}
            {total} batches
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={filters.offset === 0}
              onClick={() => {
                setFilters((prev) => ({
                  ...prev,
                  offset: Math.max(0, prev.offset - BATCHES_PAGE_SIZE),
                }));
              }}
            >
              Newer
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!hasMore}
              onClick={() => {
                setFilters((prev) => ({
                  ...prev,
                  offset: prev.offset + BATCHES_PAGE_SIZE,
                }));
              }}
            >
              Older
            </Button>
          </div>
        </div>
      ) : null}

      {groupedDays.length > 0 ? (
        <div className="space-y-4">
          {groupedDays.map((group, groupIndex) => {
            const isFirstGroup = groupIndex === 0;
            const isLastGroup = groupIndex === groupedDays.length - 1;

            const maySpanPage =
              (isFirstGroup && filters.offset > 0) || (isLastGroup && hasMore);

            return (
              <Card key={group.date}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">
                      {formatBatchDayHeading(group.date, todayIso)}
                    </CardTitle>
                    <BatchDayCountLabel
                      date={group.date}
                      stockItemId={filters.stockItemId}
                      pageCount={group.items.length}
                      maySpanPage={maySpanPage}
                    />
                  </div>
                </CardHeader>
                <CardContent className="divide-border divide-y">
                  {group.items.map((batch) => (
                    <button
                      key={batch.id}
                      type="button"
                      onClick={() => {
                        onSelectItem(batch.stockItemId);
                      }}
                      className="hover:bg-muted/40 focus-visible:ring-ring -mx-2 flex w-[calc(100%+1rem)] cursor-pointer flex-col gap-1 rounded-md px-2 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="font-medium">
                            {batch.stockItemName}
                          </span>
                          {batch.stockItemIsEggless ? <EgglessBadge /> : null}
                          <HistoryIcon className="text-muted-foreground/70 size-3.5 shrink-0" />
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                            {formatSignedQuantity(
                              batch.delta,
                              batch.stockItemUnit
                            )}
                          </div>
                          <div className="text-muted-foreground text-xs">
                            {formatTimeOnly(batch.createdAt)}
                          </div>
                        </div>
                      </div>
                      {batch.note === null ||
                      batch.note.trim().length === 0 ? null : (
                        <p className="text-muted-foreground text-xs break-words">
                          {batch.note}
                        </p>
                      )}
                    </button>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
