import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGridIcon,
  ListChecksIcon,
  PackageCheckIcon,
  PrinterIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { DateRangeControls } from "@/components/date-range-controls";
import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  api,
  customerQueryKeys,
  orderQueryKeys,
  packingQueryKeys,
  prepQueryKeys,
  readApiError,
  readApiErrorDetails,
  reportQueryKeys,
  stockQueryKeys,
} from "@/lib/api";
import type {
  NegativeStockWarningItem,
  OrderDetail,
  PackingLineData,
  PackingOrderData,
  PackingSummaryResponse,
} from "@/lib/api";
import { formatCompactDate, formatDueSchedule } from "@/lib/format";
import { useBusinessSettings } from "@/lib/use-business-settings";
import { ErrorBanner } from "@/routes/menu/form-controls";
import { NegativeStockBanner } from "@/routes/orders/order-action-dialogs";

import {
  buildPackingGrid,
  filterAndSortPackingOrders,
  formatBoxContentsDiff,
  formatShortPackingHeader,
} from "../../../shared/packing";
import type { PackingFilters, PackingSummary } from "../../../shared/packing";
import {
  computeWholeSeasonRange,
  getPackLineIdentity,
  parseIsoDateRangeParams,
} from "../../../shared/prep";
import type { PrepRange } from "../../../shared/prep";
import { canPerformOrderAction } from "../../../shared/stock-logic";
import { PackingGridView } from "./packing-grid-view";

type PackingViewMode = "cards" | "grid";

class PackingConflictError extends Error {
  readonly isConflict: boolean;

  constructor(message: string, isConflict: boolean) {
    super(message);
    this.name = "PackingConflictError";
    this.isConflict = isConflict;
  }
}

const parsePackingViewParam = (raw: string | null): PackingViewMode =>
  raw === "grid" ? "grid" : "cards";

const formatPackingSummaryText = (summary: PackingSummary): string => {
  const orderLabel = summary.ordersToPack === 1 ? "order" : "orders";
  const itemLabel = summary.itemsToPack === 1 ? "item" : "items";

  return `${summary.ordersToPack} ${orderLabel} to pack · ${summary.itemsToPack} ${itemLabel} · ${summary.packedOrders} packed`;
};

const applyUpdatedOrderToCache = (
  previous: PackingSummaryResponse | undefined,
  updatedOrder: OrderDetail
): PackingSummaryResponse | undefined => {
  if (previous === undefined) {
    return previous;
  }

  const updatedPackedByLineId = new Map(
    updatedOrder.lines.map((line) => [line.id, line.packedAt])
  );

  return {
    ...previous,
    orders: previous.orders.map((order) => {
      if (order.id !== updatedOrder.id) {
        return order;
      }

      return {
        ...order,
        derivedStatus: updatedOrder.derivedStatus,
        updatedAt: updatedOrder.updatedAt,
        lines: order.lines.map((line) => ({
          ...line,
          packedAt: updatedPackedByLineId.has(line.id)
            ? (updatedPackedByLineId.get(line.id) ?? null)
            : line.packedAt,
        })),
      };
    }),
  };
};

interface PackingLineRowProps {
  line: PackingLineData;
  canToggle: boolean;
  isBusy: boolean;
  isHighlighted: boolean;
  onToggle: () => void;
}

const PackingLineRow = ({
  line,
  canToggle,
  isBusy,
  isHighlighted,
  onToggle,
}: PackingLineRowProps) => {
  const isPacked = line.packedAt !== null;
  const boxDiff = formatBoxContentsDiff(line);

  return (
    <div
      className={`rounded-md transition-colors ${
        isHighlighted
          ? "bg-primary/10 ring-primary/30 px-2 ring-1 print:bg-transparent print:px-0 print:ring-0"
          : ""
      }`}
    >
      <label
        htmlFor={`packing-line-${line.id}`}
        className={`flex min-h-11 items-start gap-3 py-2 ${
          canToggle ? "cursor-pointer" : "cursor-default"
        }`}
      >
        <span className="flex size-7 shrink-0 items-center justify-center pt-0.5 print:hidden">
          <Checkbox
            id={`packing-line-${line.id}`}
            checked={isPacked}
            disabled={!canToggle || isBusy}
            aria-label={
              isPacked
                ? `Unpack ${line.nameSnapshot}`
                : `Pack ${line.nameSnapshot}`
            }
            className="size-5"
            onCheckedChange={onToggle}
          />
        </span>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-base leading-snug font-medium break-words ${
                isPacked
                  ? "text-muted-foreground line-through"
                  : "text-foreground"
              }`}
            >
              {line.quantity} × {line.nameSnapshot}
            </span>
            {line.egglessMode === "eggless" ? <EgglessBadge /> : null}
            {line.egglessMode === "mixed" ? (
              <Badge
                variant="outline"
                className="border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
              >
                Mixed
              </Badge>
            ) : null}
            {line.isCustomBox ? (
              <Badge variant="secondary" className="text-[11px]">
                Custom box
              </Badge>
            ) : null}
          </div>

          {boxDiff === null ? null : (
            <p className="text-muted-foreground text-xs break-words">
              {boxDiff}
            </p>
          )}

          {line.notes !== null && line.notes.length > 0 ? (
            <p className="text-muted-foreground text-xs break-words">
              Note: {line.notes}
            </p>
          ) : null}
        </div>
      </label>
    </div>
  );
};

interface PackingOrderCardProps {
  order: PackingOrderData;
  isOverdue: boolean;
  highlightItemKey: string | null;
  isBusy: boolean;
  onToggleLine: (order: PackingOrderData, line: PackingLineData) => void;
  onPackAll: (order: PackingOrderData) => void;
}

const PackingOrderCard = ({
  order,
  isOverdue,
  highlightItemKey,
  isBusy,
  onToggleLine,
  onPackAll,
}: PackingOrderCardProps) => {
  const packedCount = order.lines.filter(
    (line) => line.packedAt !== null
  ).length;

  const totalLines = order.lines.length;
  const hasUnpacked = packedCount < totalLines;
  const canPackLine = canPerformOrderAction(order.derivedStatus, "pack_line");
  const canPackAll = canPerformOrderAction(order.derivedStatus, "pack_all");

  return (
    <Card className="print:break-inside-avoid print:rounded-none print:border-black/40">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/orders/${order.id}`}
                className="text-primary font-mono text-sm font-semibold hover:underline print:text-black print:no-underline"
              >
                {order.orderNo}
              </Link>
              <span className="text-base font-semibold break-words">
                {order.customerName}
              </span>
              {isOverdue ? (
                <Badge
                  variant="outline"
                  className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200 print:border-black print:bg-white print:text-black"
                >
                  Overdue
                </Badge>
              ) : null}
              {order.hasEggless ? <EgglessBadge /> : null}
            </div>

            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs print:text-black">
              <span>
                Due{" "}
                {formatDueSchedule(order.dueOn, order.dueTime, order.dueSlot)}
              </span>
              <span>·</span>
              <span className="font-medium tabular-nums">
                {packedCount} / {totalLines} packed
              </span>
            </div>
          </div>

          {canPackAll && hasUnpacked ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBusy}
              className="min-h-10 shrink-0 print:hidden"
              onClick={() => {
                onPackAll(order);
              }}
            >
              <PackageCheckIcon className="size-4" />
              Pack all
            </Button>
          ) : null}
        </div>

        <div className="border-border divide-border/60 divide-y border-t pt-1">
          {order.lines.map((line) => (
            <PackingLineRow
              key={line.id}
              line={line}
              canToggle={canPackLine}
              isBusy={isBusy}
              isHighlighted={
                highlightItemKey !== null && line.packKey === highlightItemKey
              }
              onToggle={() => {
                onToggleLine(order, line);
              }}
            />
          ))}
        </div>

        {order.specialRequests !== null && order.specialRequests.length > 0 ? (
          <p className="bg-muted/40 text-muted-foreground rounded-md px-2.5 py-1.5 text-xs break-words">
            <strong className="text-foreground font-medium">
              Special requests:
            </strong>{" "}
            {order.specialRequests}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
};

interface PackingControlsCardProps {
  data: PackingSummaryResponse | undefined;
  viewMode: PackingViewMode;
  effectiveFrom: string;
  effectiveTo: string;
  hasCustomRange: boolean;
  isDefaultRange: boolean;
  wholeSeasonRange: PrepRange | null;
  filters: PackingFilters;
  activeItemLabel: string | null;
  onChangeViewMode: (view: PackingViewMode) => void;
  onChangeRange: (range: PrepRange | null) => void;
  onChangeFilter: (patch: Partial<PackingFilters>) => void;
}

const PackingControlsCard = ({
  data,
  viewMode,
  effectiveFrom,
  effectiveTo,
  hasCustomRange,
  isDefaultRange,
  wholeSeasonRange,
  filters,
  activeItemLabel,
  onChangeViewMode,
  onChangeRange,
  onChangeFilter,
}: PackingControlsCardProps) => (
  <Card className="print:hidden">
    <CardContent className="space-y-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <fieldset className="bg-muted inline-flex rounded-lg border-0 p-0.5">
          <legend className="sr-only">Packing view</legend>
          <button
            type="button"
            aria-pressed={viewMode === "cards"}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              viewMode === "cards"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              onChangeViewMode("cards");
            }}
          >
            <ListChecksIcon className="size-4" />
            Cards
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "grid"}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              viewMode === "grid"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              onChangeViewMode("grid");
            }}
          >
            <LayoutGridIcon className="size-4" />
            Grid
          </button>
        </fieldset>

        {data === undefined ? null : (
          <span className="text-muted-foreground text-xs">
            Showing {formatCompactDate(data.range.from)} –{" "}
            {formatCompactDate(data.range.to)}
          </span>
        )}
      </div>

      <DateRangeControls
        idPrefix="packing"
        effectiveFrom={effectiveFrom}
        effectiveTo={effectiveTo}
        hasCustomRange={hasCustomRange}
        isDefaultRange={isDefaultRange}
        wholeSeasonRange={wholeSeasonRange}
        onChangeRange={onChangeRange}
      />

      <div className="border-border flex flex-col gap-3 border-t pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-4" />
          <Input
            aria-label="Search packing orders"
            value={filters.search}
            onChange={(event) => {
              onChangeFilter({ search: event.target.value });
            }}
            placeholder="Name, order no, or phone..."
            className="pl-8"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label
            htmlFor="packing-not-packed"
            className="flex cursor-pointer items-center gap-2"
          >
            <Checkbox
              id="packing-not-packed"
              checked={filters.notPackedYet}
              onCheckedChange={(checked) => {
                onChangeFilter({ notPackedYet: checked === true });
              }}
            />
            <span>Not packed yet</span>
          </label>

          <label
            htmlFor="packing-eggless-only"
            className="flex cursor-pointer items-center gap-2"
          >
            <Checkbox
              id="packing-eggless-only"
              checked={filters.egglessOnly}
              onCheckedChange={(checked) => {
                onChangeFilter({ egglessOnly: checked === true });
              }}
            />
            <span>Eggless only</span>
          </label>

          <label
            htmlFor="packing-boxes-only"
            className="flex cursor-pointer items-center gap-2"
          >
            <Checkbox
              id="packing-boxes-only"
              checked={filters.boxesOnly}
              onCheckedChange={(checked) => {
                onChangeFilter({ boxesOnly: checked === true });
              }}
            />
            <span>Boxes only</span>
          </label>
        </div>
      </div>

      {filters.itemKey === null ? null : (
        <div className="bg-primary/10 border-primary/30 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
          <span>
            Filtered to:{" "}
            <strong className="font-semibold">
              {activeItemLabel ?? filters.itemKey}
            </strong>
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => {
              onChangeFilter({ itemKey: null });
            }}
          >
            <XIcon className="size-3.5" />
            Show all items
          </Button>
        </div>
      )}
    </CardContent>
  </Card>
);

const findActiveItemLabel = (
  orders: readonly PackingOrderData[],
  itemKey: string | null
): string | null => {
  if (itemKey === null) {
    return null;
  }

  for (const order of orders) {
    for (const line of order.lines) {
      if (line.packKey === itemKey) {
        const identity = getPackLineIdentity(line);

        return formatShortPackingHeader(
          identity.productName,
          identity.sizeLabel,
          identity.rowEgglessMode
        );
      }
    }
  }

  return null;
};

const applyPackingFilterPatch = (
  next: URLSearchParams,
  patch: Partial<PackingFilters>
): void => {
  if (patch.notPackedYet !== undefined) {
    if (patch.notPackedYet) {
      next.delete("unpacked");
    } else {
      next.set("unpacked", "0");
    }
  }

  if (patch.egglessOnly !== undefined) {
    if (patch.egglessOnly) {
      next.set("eggless", "1");
    } else {
      next.delete("eggless");
    }
  }

  if (patch.boxesOnly !== undefined) {
    if (patch.boxesOnly) {
      next.set("boxes", "1");
    } else {
      next.delete("boxes");
    }
  }

  if (patch.search !== undefined) {
    if (patch.search.length > 0) {
      next.set("q", patch.search);
    } else {
      next.delete("q");
    }
  }

  if (patch.itemKey !== undefined) {
    if (patch.itemKey === null) {
      next.delete("item");
    } else {
      next.set("item", patch.itemKey);
    }
  }
};

interface PackingBodyProps {
  isLoading: boolean;
  data: PackingSummaryResponse | undefined;
  viewMode: PackingViewMode;
  orders: readonly PackingOrderData[];
  summary: PackingSummary;
  filters: PackingFilters;
  busyOrderIds: ReadonlySet<number>;
  onToggleLine: (order: PackingOrderData, line: PackingLineData) => void;
  onPackAll: (order: PackingOrderData) => void;
}

const PackingBody = ({
  isLoading,
  data,
  viewMode,
  orders,
  summary,
  filters,
  busyOrderIds,
  onToggleLine,
  onPackAll,
}: PackingBodyProps) => {
  const gridData = useMemo(() => {
    if (data === undefined) {
      return { columns: [], categoryGroups: [], rows: [] };
    }

    return buildPackingGrid(orders, data.range);
  }, [data, orders]);

  if (isLoading) {
    return (
      <p className="text-muted-foreground text-sm">Loading packing orders...</p>
    );
  }

  if (data === undefined) {
    return null;
  }

  if (viewMode === "grid") {
    return (
      <PackingGridView grid={gridData} highlightItemKey={filters.itemKey} />
    );
  }

  if (orders.length === 0) {
    let emptyMessage = "No orders to pack for this date range.";

    if (filters.notPackedYet && summary.packedOrders > 0) {
      emptyMessage =
        filters.itemKey === null
          ? "All matching orders in this range are packed."
          : "No more of this item to pack.";
    }

    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-muted-foreground text-sm">{emptyMessage}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {orders.map((order) => (
        <PackingOrderCard
          key={order.id}
          order={order}
          isOverdue={order.dueOn < data.range.from}
          highlightItemKey={filters.itemKey}
          isBusy={busyOrderIds.has(order.id)}
          onToggleLine={onToggleLine}
          onPackAll={onPackAll}
        />
      ))}
    </div>
  );
};

const usePackingUrlState = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const viewMode = parsePackingViewParam(searchParams.get("view"));

  const customRange = parseIsoDateRangeParams(
    searchParams.get("from"),
    searchParams.get("to")
  );

  const filters = useMemo(
    (): PackingFilters => ({
      notPackedYet: searchParams.get("unpacked") !== "0",
      egglessOnly: searchParams.get("eggless") === "1",
      boxesOnly: searchParams.get("boxes") === "1",
      search: searchParams.get("q") ?? "",
      itemKey: searchParams.get("item"),
    }),
    [searchParams]
  );

  const updateParams = (mutate: (next: URLSearchParams) => void): void => {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    setSearchParams(next, { replace: true });
  };

  const handleChangeViewMode = (nextView: PackingViewMode): void => {
    updateParams((next) => {
      if (nextView === "cards") {
        next.delete("view");
      } else {
        next.set("view", nextView);
      }
    });
  };

  const handleChangeRange = (nextRange: PrepRange | null): void => {
    updateParams((next) => {
      if (nextRange === null) {
        next.delete("from");
        next.delete("to");
      } else {
        next.set("from", nextRange.from);
        next.set("to", nextRange.to);
      }
    });
  };

  const handleChangeFilter = (patch: Partial<PackingFilters>): void => {
    updateParams((next) => {
      applyPackingFilterPatch(next, patch);
    });
  };

  return {
    viewMode,
    customRange,
    filters,
    handleChangeViewMode,
    handleChangeRange,
    handleChangeFilter,
  };
};

const PackingPrintHeader = ({
  businessName,
  range,
  summary,
  activeItemLabel,
}: {
  businessName: string | undefined;
  range: PrepRange | undefined;
  summary: PackingSummary;
  activeItemLabel: string | null;
}) => (
  <div className="hidden print:block">
    <div className="flex items-baseline justify-between border-b-2 border-black pb-1.5">
      <div>
        <h1 className="text-lg font-bold">
          {businessName ?? "kek"} — Packing list
        </h1>
        {range === undefined ? null : (
          <p className="text-xs">
            {formatCompactDate(range.from)} – {formatCompactDate(range.to)} ·{" "}
            {formatPackingSummaryText(summary)}
          </p>
        )}
      </div>
      {activeItemLabel === null ? null : (
        <span className="text-xs font-semibold">Item: {activeItemLabel}</span>
      )}
    </div>
  </div>
);

const usePackingMutations = (
  queryKey: ReturnType<typeof packingQueryKeys.list>
) => {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isConflictError, setIsConflictError] = useState(false);

  const [negativeStock, setNegativeStock] = useState<
    NegativeStockWarningItem[]
  >([]);

  const [busyCountsByOrderId, setBusyCountsByOrderId] = useState<
    ReadonlyMap<number, number>
  >(() => new Map());

  const incrementBusy = (orderId: number): void => {
    setBusyCountsByOrderId((prev) => {
      const next = new Map(prev);
      next.set(orderId, (next.get(orderId) ?? 0) + 1);

      return next;
    });
  };

  const decrementBusy = (orderId: number): void => {
    setBusyCountsByOrderId((prev) => {
      const current = prev.get(orderId) ?? 0;
      const next = new Map(prev);

      if (current <= 1) {
        next.delete(orderId);
      } else {
        next.set(orderId, current - 1);
      }

      return next;
    });
  };

  const busyOrderIds = useMemo(
    () => new Set(busyCountsByOrderId.keys()),
    [busyCountsByOrderId]
  );

  const syncAfterPackingMutation = async (
    updatedOrder: OrderDetail,
    warnings: NegativeStockWarningItem[]
  ): Promise<void> => {
    setNegativeStock(warnings);
    setActionError(null);
    setIsConflictError(false);

    queryClient.setQueryData<PackingSummaryResponse>(queryKey, (previous) =>
      applyUpdatedOrderToCache(previous, updatedOrder)
    );

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
    ]);
  };

  const handleMutationError = (error: Error): void => {
    setActionError(error.message);
    setIsConflictError(
      error instanceof PackingConflictError && error.isConflict
    );
  };

  const toggleLineMutation = useMutation({
    mutationFn: async (input: {
      order: PackingOrderData;
      line: PackingLineData;
    }) => {
      incrementBusy(input.order.id);
      const isPacked = input.line.packedAt !== null;

      const res = isPacked
        ? await api.api.orders[":id"].lines[":lineId"].unpack.$post({
            param: {
              id: String(input.order.id),
              lineId: String(input.line.id),
            },
            json: { updatedAt: input.order.updatedAt },
          })
        : await api.api.orders[":id"].lines[":lineId"].pack.$post({
            param: {
              id: String(input.order.id),
              lineId: String(input.line.id),
            },
            json: { updatedAt: input.order.updatedAt },
          });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          isPacked ? "Could not unpack item" : "Could not pack item"
        );

        throw new PackingConflictError(
          details.message,
          details.code === "conflict"
        );
      }

      return await res.json();
    },
    onSuccess: async (payload) => {
      await syncAfterPackingMutation(payload.order, payload.negativeStock);
    },
    onError: (error) => {
      handleMutationError(error);
    },
    onSettled: (_data, _error, variables) => {
      decrementBusy(variables.order.id);
    },
  });

  const packAllMutation = useMutation({
    mutationFn: async (order: PackingOrderData) => {
      incrementBusy(order.id);

      const res = await api.api.orders[":id"]["pack-all"].$post({
        param: { id: String(order.id) },
        json: { updatedAt: order.updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not pack all items"
        );

        throw new PackingConflictError(
          details.message,
          details.code === "conflict"
        );
      }

      return await res.json();
    },
    onSuccess: async (payload) => {
      await syncAfterPackingMutation(payload.order, payload.negativeStock);
    },
    onError: (error) => {
      handleMutationError(error);
    },
    onSettled: (_data, _error, variables) => {
      decrementBusy(variables.id);
    },
  });

  return {
    actionError,
    isConflictError,
    negativeStock,
    busyOrderIds,
    clearError: () => {
      setActionError(null);
      setIsConflictError(false);
    },
    dismissNegativeStock: () => {
      setNegativeStock([]);
    },
    toggleLine: (order: PackingOrderData, line: PackingLineData) => {
      toggleLineMutation.mutate({ order, line });
    },
    packAll: (order: PackingOrderData) => {
      packAllMutation.mutate(order);
    },
  };
};

const PackingActionAlerts = ({
  actionError,
  isConflictError,
  negativeStock,
  onReload,
  onDismissNegativeStock,
}: {
  actionError: string | null;
  isConflictError: boolean;
  negativeStock: readonly NegativeStockWarningItem[];
  onReload: () => void;
  onDismissNegativeStock: () => void;
}) => (
  <>
    {actionError === null ? null : (
      <div className="space-y-2 print:hidden">
        <ErrorBanner message={actionError} />
        {isConflictError ? (
          <Button type="button" size="sm" variant="outline" onClick={onReload}>
            Reload latest orders
          </Button>
        ) : null}
      </div>
    )}

    <div className="print:hidden">
      <NegativeStockBanner
        warnings={negativeStock}
        onDismiss={onDismissNegativeStock}
      />
    </div>
  </>
);

const computePackingRangeMeta = (
  data: PackingSummaryResponse | undefined,
  customRange: PrepRange | null
) => {
  const effectiveFrom = customRange?.from ?? data?.range.from ?? "";
  const effectiveTo = customRange?.to ?? data?.range.to ?? "";

  const isDefaultRange =
    data !== undefined &&
    effectiveFrom === data.defaultRange.from &&
    effectiveTo === data.defaultRange.to;

  const wholeSeasonRange =
    data === undefined ? null : computeWholeSeasonRange(data);

  return { effectiveFrom, effectiveTo, isDefaultRange, wholeSeasonRange };
};

export const PackingPage = () => {
  const {
    viewMode,
    customRange,
    filters,
    handleChangeViewMode,
    handleChangeRange,
    handleChangeFilter,
  } = usePackingUrlState();

  const settingsQuery = useBusinessSettings();

  const queryKey = packingQueryKeys.list(
    customRange?.from ?? null,
    customRange?.to ?? null
  );

  const packingQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.api.packing.$get({
        query:
          customRange === null
            ? {}
            : { from: customRange.from, to: customRange.to },
      });

      if (!res.ok) {
        throw new Error(
          await readApiError(res, "Could not load packing orders")
        );
      }

      return await res.json();
    },
  });

  const mutations = usePackingMutations(queryKey);
  const { data } = packingQuery;
  const rangeMeta = computePackingRangeMeta(data, customRange);

  const filteredResult = useMemo(() => {
    if (data === undefined) {
      return {
        orders: [],
        summary: { ordersToPack: 0, itemsToPack: 0, packedOrders: 0 },
      };
    }

    return filterAndSortPackingOrders(data.orders, data.range, filters);
  }, [data, filters]);

  const activeItemLabel = useMemo(
    () => findActiveItemLabel(data?.orders ?? [], filters.itemKey),
    [data?.orders, filters.itemKey]
  );

  const loadErrorMessage = packingQuery.isError
    ? packingQuery.error.message
    : null;

  return (
    <div className="space-y-5 print:space-y-3">
      <PackingPrintHeader
        businessName={settingsQuery.settings?.businessName}
        range={data?.range}
        summary={filteredResult.summary}
        activeItemLabel={activeItemLabel}
      />

      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Packing</h1>
          <p className="text-muted-foreground text-sm">
            {data === undefined
              ? "Pack open orders in menu terms and tick off items as you go."
              : formatPackingSummaryText(filteredResult.summary)}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={filteredResult.orders.length === 0}
          onClick={() => {
            window.print();
          }}
        >
          <PrinterIcon className="size-4" />
          Print
        </Button>
      </div>

      <PackingControlsCard
        data={data}
        viewMode={viewMode}
        effectiveFrom={rangeMeta.effectiveFrom}
        effectiveTo={rangeMeta.effectiveTo}
        hasCustomRange={customRange !== null}
        isDefaultRange={rangeMeta.isDefaultRange}
        wholeSeasonRange={rangeMeta.wholeSeasonRange}
        filters={filters}
        activeItemLabel={activeItemLabel}
        onChangeViewMode={handleChangeViewMode}
        onChangeRange={handleChangeRange}
        onChangeFilter={handleChangeFilter}
      />

      <PackingActionAlerts
        actionError={mutations.actionError}
        isConflictError={mutations.isConflictError}
        negativeStock={mutations.negativeStock}
        onReload={() => {
          mutations.clearError();
          void packingQuery.refetch();
        }}
        onDismissNegativeStock={() => {
          mutations.dismissNegativeStock();
        }}
      />

      <ErrorBanner message={loadErrorMessage} />

      <PackingBody
        isLoading={packingQuery.isLoading}
        data={data}
        viewMode={viewMode}
        orders={filteredResult.orders}
        summary={filteredResult.summary}
        filters={filters}
        busyOrderIds={mutations.busyOrderIds}
        onToggleLine={(order, line) => {
          mutations.toggleLine(order, line);
        }}
        onPackAll={(order) => {
          mutations.packAll(order);
        }}
      />
    </div>
  );
};
