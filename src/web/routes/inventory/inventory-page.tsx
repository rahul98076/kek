import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  ArrowLeftRightIcon,
  HistoryIcon,
  PlusIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, menuQueryKeys, readApiError, stockQueryKeys } from "@/lib/api";
import type {
  StockItem,
  StockMovementFilters,
  StockMovementItem,
  StockOnHandItem,
} from "@/lib/api";
import {
  formatQuantity,
  formatSignedQuantity,
  formatTimestamp,
} from "@/lib/format";
import { MOVEMENT_REASON_LABELS, STOCK_GROUP_LABELS } from "@/lib/labels";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import { MOVEMENT_REASONS, STOCK_GROUPS } from "../../../shared/domain";
import { isLargeGramOnHand } from "../../../shared/stock-logic";
import { BatchesLogTab } from "./batches-log-tab";
import {
  AdjustStockDialog,
  ConvertStockDialog,
  LogBatchDialog,
} from "./stock-action-dialogs";
import {
  NEGATIVE_STOCK_HINT,
  REASON_BADGE_CLASS,
  StockItemHistoryDialog,
} from "./stock-item-history-dialog";

const MOVEMENTS_PAGE_SIZE = 50;

const INITIAL_MOVEMENT_FILTERS: StockMovementFilters = {
  stockItemId: "",
  reason: "",
  from: "",
  to: "",
  limit: MOVEMENTS_PAGE_SIZE,
  offset: 0,
};

const buildMovementQueryParams = (filters: StockMovementFilters) => ({
  stockItemId: filters.stockItemId,
  reason: filters.reason,
  from: filters.from,
  to: filters.to,
  limit: String(filters.limit),
  offset: String(filters.offset),
});

const hasActiveMovementFilters = (filters: StockMovementFilters): boolean =>
  filters.stockItemId.length > 0 ||
  filters.reason.length > 0 ||
  filters.from.length > 0 ||
  filters.to.length > 0;

type StockActionTarget = StockOnHandItem | "open" | null;

const mergeDialogItems = (
  items: readonly StockOnHandItem[],
  target: StockActionTarget
): readonly StockOnHandItem[] => {
  if (target === null || target === "open") {
    return items;
  }

  return items.some((item) => item.id === target.id)
    ? items
    : [...items, target];
};

interface OnHandTabContentProps {
  items: readonly StockOnHandItem[];
  search: string;
  onChangeSearch: (value: string) => void;
  onLogBatch: (item: StockOnHandItem) => void;
  onAdjust: (item: StockOnHandItem) => void;
  onViewHistory: (itemId: number) => void;
}

const OnHandTabContent = ({
  items,
  search,
  onChangeSearch,
  onLogBatch,
  onAdjust,
  onViewHistory,
}: OnHandTabContentProps) => {
  const query = search.trim().toLowerCase();

  const filteredItems = useMemo(
    () =>
      query.length === 0
        ? items
        : items.filter((item) => item.name.toLowerCase().includes(query)),
    [items, query]
  );

  const grouped = useMemo(
    () =>
      STOCK_GROUPS.map((group) => ({
        group,
        items: filteredItems.filter((item) => item.group === group),
      })).filter((section) => section.items.length > 0),
    [filteredItems]
  );

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-4" />
        <Input
          aria-label="Search stock items"
          value={search}
          onChange={(event) => {
            onChangeSearch(event.target.value);
          }}
          placeholder="Search stock items..."
          className="pl-8"
        />
      </div>

      {grouped.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-muted-foreground text-sm">
              No stock items match your search.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map((section) => (
            <Card key={section.group}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {STOCK_GROUP_LABELS[section.group]}
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-border divide-y">
                {section.items.map((item) => {
                  const isNegative = item.onHand < 0;
                  const isVeryLarge = isLargeGramOnHand(item.unit, item.onHand);

                  let qtyClass = "text-foreground font-semibold";

                  if (isNegative) {
                    qtyClass = "text-destructive font-semibold";
                  } else if (item.onHand === 0) {
                    qtyClass = "text-muted-foreground";
                  }

                  return (
                    <div
                      key={item.id}
                      className={
                        isNegative
                          ? "-mx-3 flex flex-col gap-2 rounded-md bg-red-50/70 px-3 py-3 md:flex-row md:items-center md:justify-between md:py-2.5 dark:bg-red-950/30"
                          : "flex flex-col gap-2 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between md:py-2.5"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onViewHistory(item.id);
                        }}
                        className="group focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded-sm text-left focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <div className="flex w-full min-w-0 items-start justify-between gap-2 md:items-center">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="font-medium group-hover:underline">
                              {item.name}
                            </span>
                            {item.isEggless ? <EgglessBadge /> : null}
                            {item.isActive ? null : (
                              <Badge variant="outline">Inactive</Badge>
                            )}
                            {isNegative ? (
                              <Badge
                                variant="outline"
                                className="border-red-300 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/60 dark:text-red-200"
                              >
                                Negative
                              </Badge>
                            ) : null}
                            {isVeryLarge ? (
                              <Badge
                                variant="outline"
                                className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                              >
                                Check: very large
                              </Badge>
                            ) : null}
                            <HistoryIcon className="text-muted-foreground/60 group-hover:text-foreground size-3.5 shrink-0 transition-colors" />
                          </div>
                          <span
                            className={`shrink-0 text-right font-mono text-sm tabular-nums md:hidden ${qtyClass}`}
                          >
                            {formatQuantity(item.onHand, item.unit)}
                          </span>
                        </div>
                        {isNegative ? (
                          <p className="text-destructive text-xs">
                            {NEGATIVE_STOCK_HINT}
                          </p>
                        ) : null}
                      </button>

                      <div className="flex items-center justify-between gap-2 md:justify-end">
                        <span
                          className={`hidden min-w-[5.5rem] text-right font-mono text-sm tabular-nums md:inline ${qtyClass}`}
                        >
                          {formatQuantity(item.onHand, item.unit)}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              onLogBatch(item);
                            }}
                          >
                            <PlusIcon className="size-3.5" />
                            Batch
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              onAdjust(item);
                            }}
                          >
                            Adjust
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="View movement history"
                            aria-label={`History for ${item.name}`}
                            onClick={() => {
                              onViewHistory(item.id);
                            }}
                          >
                            <HistoryIcon className="size-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

interface MovementsListProps {
  movements: readonly StockMovementItem[];
}

const MovementsList = ({ movements }: MovementsListProps) => (
  <>
    <div className="border-border hidden overflow-x-auto rounded-lg border md:block">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-muted/50 border-border border-b text-xs">
          <tr>
            <th className="px-3 py-2.5 font-medium whitespace-nowrap">Time</th>
            <th className="px-3 py-2.5 font-medium whitespace-nowrap">Item</th>
            <th className="px-3 py-2.5 font-medium whitespace-nowrap">
              Reason
            </th>
            <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
              Change
            </th>
            <th className="px-3 py-2.5 font-medium whitespace-nowrap">Order</th>
            <th className="px-3 py-2.5 font-medium">Note</th>
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {movements.map((movement) => (
            <tr key={movement.id} className="hover:bg-muted/30">
              <td className="text-muted-foreground px-3 py-2.5 text-xs whitespace-nowrap">
                {formatTimestamp(movement.createdAt)}
              </td>
              <td className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{movement.stockItemName}</span>
                  {movement.stockItemIsEggless ? <EgglessBadge /> : null}
                </div>
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                <Badge
                  variant="outline"
                  className={REASON_BADGE_CLASS[movement.reason]}
                >
                  {MOVEMENT_REASON_LABELS[movement.reason]}
                </Badge>
              </td>
              <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums">
                <span
                  className={
                    movement.delta > 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-destructive"
                  }
                >
                  {formatSignedQuantity(movement.delta, movement.stockItemUnit)}
                </span>
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {movement.orderId !== null && movement.orderNo !== null ? (
                  <Link
                    to={`/orders/${movement.orderId}`}
                    className="text-primary font-mono text-xs font-semibold hover:underline"
                  >
                    {movement.orderNo}
                  </Link>
                ) : (
                  <span className="text-muted-foreground text-xs">—</span>
                )}
              </td>
              <td className="text-muted-foreground px-3 py-2.5 text-xs">
                {movement.note ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <div className="space-y-2.5 md:hidden">
      {movements.map((movement) => (
        <Card key={movement.id}>
          <CardContent className="space-y-2 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{movement.stockItemName}</span>
                  {movement.stockItemIsEggless ? <EgglessBadge /> : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className={REASON_BADGE_CLASS[movement.reason]}
                  >
                    {MOVEMENT_REASON_LABELS[movement.reason]}
                  </Badge>
                  {movement.orderId !== null && movement.orderNo !== null ? (
                    <Link
                      to={`/orders/${movement.orderId}`}
                      className="text-primary font-mono text-xs font-semibold hover:underline"
                    >
                      {movement.orderNo}
                    </Link>
                  ) : null}
                </div>
              </div>
              <div className="text-right">
                <div
                  className={`font-mono text-sm font-semibold tabular-nums ${
                    movement.delta > 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-destructive"
                  }`}
                >
                  {formatSignedQuantity(movement.delta, movement.stockItemUnit)}
                </div>
                <div className="text-muted-foreground text-xs">
                  {formatTimestamp(movement.createdAt)}
                </div>
              </div>
            </div>
            {movement.note === null ? null : (
              <p className="text-muted-foreground text-xs">{movement.note}</p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  </>
);

interface MovementsTabContentProps {
  items: readonly Pick<StockItem, "id" | "name" | "isActive">[];
  filters: StockMovementFilters;
  onChangeFilters: (next: StockMovementFilters) => void;
}

const MovementsTabContent = ({
  items,
  filters,
  onChangeFilters,
}: MovementsTabContentProps) => {
  const movementsQuery = useQuery({
    queryKey: stockQueryKeys.movements(filters),
    queryFn: async () => {
      const res = await api.api.stock.movements.$get({
        query: buildMovementQueryParams(filters),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load movements"));
      }

      return await res.json();
    },
  });

  const { data } = movementsQuery;
  const movements = data?.movements ?? [];
  const total = data?.total ?? 0;
  const hasMore = data?.hasMore ?? false;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="movement-filter-item" className="text-xs">
              Stock item
            </Label>
            <NativeSelect
              id="movement-filter-item"
              value={filters.stockItemId}
              onChange={(event) => {
                onChangeFilters({
                  ...filters,
                  stockItemId: event.target.value,
                  offset: 0,
                });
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
            <Label htmlFor="movement-filter-reason" className="text-xs">
              Reason
            </Label>
            <NativeSelect
              id="movement-filter-reason"
              value={filters.reason}
              onChange={(event) => {
                onChangeFilters({
                  ...filters,
                  reason: event.target.value,
                  offset: 0,
                });
              }}
            >
              <option value="">All reasons</option>
              {MOVEMENT_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {MOVEMENT_REASON_LABELS[reason]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="movement-filter-from" className="text-xs">
              From date
            </Label>
            <Input
              id="movement-filter-from"
              type="date"
              value={filters.from}
              onChange={(event) => {
                onChangeFilters({
                  ...filters,
                  from: event.target.value,
                  offset: 0,
                });
              }}
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor="movement-filter-to" className="text-xs">
                To date
              </Label>
              <Input
                id="movement-filter-to"
                type="date"
                value={filters.to}
                onChange={(event) => {
                  onChangeFilters({
                    ...filters,
                    to: event.target.value,
                    offset: 0,
                  });
                }}
              />
            </div>
            {hasActiveMovementFilters(filters) ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  onChangeFilters(INITIAL_MOVEMENT_FILTERS);
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {movementsQuery.isError ? (
        <ErrorBanner
          message={
            movementsQuery.error instanceof Error
              ? movementsQuery.error.message
              : "Could not load movements"
          }
        />
      ) : null}

      {movementsQuery.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading movements...</p>
      ) : null}

      {!movementsQuery.isLoading && movements.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-muted-foreground text-sm">
              {hasActiveMovementFilters(filters)
                ? "No stock movements match the current filters."
                : "No stock movements logged yet."}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {movements.length > 0 ? (
        <>
          <div className="text-muted-foreground flex items-center justify-between text-xs">
            <span>
              Showing {filters.offset + 1}–{filters.offset + movements.length}{" "}
              of {total}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={filters.offset === 0}
                onClick={() => {
                  onChangeFilters({
                    ...filters,
                    offset: Math.max(0, filters.offset - filters.limit),
                  });
                }}
              >
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!hasMore}
                onClick={() => {
                  onChangeFilters({
                    ...filters,
                    offset: filters.offset + filters.limit,
                  });
                }}
              >
                Next
              </Button>
            </div>
          </div>

          <MovementsList movements={movements} />
        </>
      ) : null}
    </div>
  );
};

export const InventoryPage = () => {
  const [activeTab, setActiveTab] = useState("on-hand");
  const [search, setSearch] = useState("");

  const [movementFilters, setMovementFilters] = useState<StockMovementFilters>(
    INITIAL_MOVEMENT_FILTERS
  );

  const [batchDialogTarget, setBatchDialogTarget] =
    useState<StockActionTarget>(null);

  const [adjustDialogTarget, setAdjustDialogTarget] =
    useState<StockActionTarget>(null);

  const [convertDialogOpen, setConvertDialogOpen] = useState(false);

  const [historyItemId, setHistoryItemId] = useState<number | null>(null);

  const stockQuery = useQuery({
    queryKey: stockQueryKeys.onHand,
    queryFn: async () => {
      const res = await api.api.stock.$get({ query: {} });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load inventory"));
      }

      const data = await res.json();

      return data.items;
    },
  });

  const allStockItemsQuery = useQuery({
    queryKey: menuQueryKeys.stockItems,
    queryFn: async () => {
      const res = await api.api["stock-items"].$get();

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load stock items"));
      }

      return await res.json();
    },
    select: (data) => data.stockItems,
  });

  const items = stockQuery.data ?? [];
  const filterItems = allStockItemsQuery.data ?? items;
  const negativeCount = items.filter((item) => item.onHand < 0).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
          <p className="text-muted-foreground text-sm">
            Finished stock on hand, batches, adjustments, conversions, and
            ledger history.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={items.length === 0}
            onClick={() => {
              setBatchDialogTarget("open");
            }}
          >
            <PlusIcon className="size-4" />
            Log batch
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={items.length === 0}
            onClick={() => {
              setAdjustDialogTarget("open");
            }}
          >
            <SlidersHorizontalIcon className="size-4" />
            Adjust
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={items.length < 2}
            onClick={() => {
              setConvertDialogOpen(true);
            }}
          >
            <ArrowLeftRightIcon className="size-4" />
            Convert
          </Button>
        </div>
      </div>

      {negativeCount > 0 ? (
        <output className="border-destructive/30 bg-destructive/10 text-destructive flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm">
          <AlertTriangleIcon className="size-4 shrink-0" />
          <span>
            <strong>{negativeCount}</strong>{" "}
            {negativeCount === 1 ? "item has" : "items have"} negative stock on
            hand.
          </span>
        </output>
      ) : null}

      {stockQuery.isError ? (
        <ErrorBanner
          message={
            stockQuery.error instanceof Error
              ? stockQuery.error.message
              : "Could not load inventory"
          }
        />
      ) : null}

      {stockQuery.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading inventory...</p>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="on-hand">On hand ({items.length})</TabsTrigger>
            <TabsTrigger value="batches">Batches</TabsTrigger>
            <TabsTrigger value="movements">All history</TabsTrigger>
          </TabsList>

          <TabsContent value="on-hand" className="mt-4">
            <OnHandTabContent
              items={items}
              search={search}
              onChangeSearch={setSearch}
              onLogBatch={(item) => {
                setBatchDialogTarget(item);
              }}
              onAdjust={(item) => {
                setAdjustDialogTarget(item);
              }}
              onViewHistory={(itemId) => {
                setHistoryItemId(itemId);
              }}
            />
          </TabsContent>

          <TabsContent value="batches" className="mt-4">
            <BatchesLogTab
              items={filterItems}
              canLogBatch={items.length > 0}
              onLogBatch={() => {
                setBatchDialogTarget("open");
              }}
              onSelectItem={(itemId) => {
                setHistoryItemId(itemId);
              }}
            />
          </TabsContent>

          <TabsContent value="movements" className="mt-4">
            <MovementsTabContent
              items={filterItems}
              filters={movementFilters}
              onChangeFilters={setMovementFilters}
            />
          </TabsContent>
        </Tabs>
      )}

      {historyItemId === null ? null : (
        <StockItemHistoryDialog
          stockItemId={historyItemId}
          open
          onOpenChange={(open) => {
            if (!open) {
              setHistoryItemId(null);
            }
          }}
          onLogBatch={(item) => {
            setBatchDialogTarget(item);
          }}
          onAdjust={(item) => {
            setAdjustDialogTarget(item);
          }}
        />
      )}

      {batchDialogTarget === null ? null : (
        <LogBatchDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setBatchDialogTarget(null);
            }
          }}
          items={mergeDialogItems(items, batchDialogTarget)}
          defaultStockItemId={
            batchDialogTarget === "open" ? null : batchDialogTarget.id
          }
        />
      )}

      {adjustDialogTarget === null ? null : (
        <AdjustStockDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setAdjustDialogTarget(null);
            }
          }}
          items={mergeDialogItems(items, adjustDialogTarget)}
          defaultStockItemId={
            adjustDialogTarget === "open" ? null : adjustDialogTarget.id
          }
        />
      )}

      {convertDialogOpen ? (
        <ConvertStockDialog
          open
          onOpenChange={setConvertDialogOpen}
          items={items}
        />
      ) : null}
    </div>
  );
};
