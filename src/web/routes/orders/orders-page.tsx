import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { SortingState } from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  BanIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  EyeIcon,
  IndianRupeeIcon,
  PackageCheckIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  RotateCcwIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { PrintDaySlipsDialog } from "@/components/print-day-slips-dialog";
import {
  EgglessBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WhatsAppFallbackDialog } from "@/components/whatsapp-fallback-dialog";
import {
  api,
  customerQueryKeys,
  menuQueryKeys,
  orderQueryKeys,
  prepQueryKeys,
  readApiError,
  readApiErrorDetails,
  reportQueryKeys,
  stockQueryKeys,
} from "@/lib/api";
import type {
  NegativeStockWarningItem,
  OrderListFilters,
  OrderSummary,
} from "@/lib/api";
import { formatDueSchedule, formatRupees } from "@/lib/format";
import {
  DERIVED_ORDER_STATUS_LABELS,
  FULFILMENT_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/labels";
import { useWhatsAppCopy } from "@/lib/use-whatsapp-copy";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import {
  DERIVED_ORDER_STATUSES,
  FULFILMENT_TYPES,
  PAYMENT_STATUSES,
} from "../../../shared/domain";
import { canPerformOrderAction } from "../../../shared/stock-logic";
import {
  CancelOrderDialog,
  CompleteOrderDialog,
  NegativeStockBanner,
} from "./order-action-dialogs";
import { PaymentDialog } from "./payment-dialog";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
  },
});

const columnHelper = createColumnHelper<typeof features, OrderSummary>();
const EMPTY_ORDERS: OrderSummary[] = [];

const INITIAL_FILTERS: OrderListFilters = {
  seasonId: "",
  dueFrom: "",
  dueTo: "",
  status: "",
  paymentStatus: "",
  fulfilment: "",
  egglessOnly: false,
  boxesOnly: false,
  search: "",
};

const hasActiveFilters = (filters: OrderListFilters): boolean =>
  filters.seasonId.length > 0 ||
  filters.dueFrom.length > 0 ||
  filters.dueTo.length > 0 ||
  filters.status.length > 0 ||
  filters.paymentStatus.length > 0 ||
  filters.fulfilment.length > 0 ||
  filters.egglessOnly ||
  filters.boxesOnly ||
  filters.search.trim().length > 0;

const countSecondaryFilters = (filters: OrderListFilters): number => {
  let count = 0;

  if (filters.seasonId.length > 0) {
    count += 1;
  }

  if (filters.status.length > 0) {
    count += 1;
  }

  if (filters.dueFrom.length > 0) {
    count += 1;
  }

  if (filters.dueTo.length > 0) {
    count += 1;
  }

  if (filters.paymentStatus.length > 0) {
    count += 1;
  }

  if (filters.fulfilment.length > 0) {
    count += 1;
  }

  if (filters.egglessOnly) {
    count += 1;
  }

  if (filters.boxesOnly) {
    count += 1;
  }

  return count;
};

const buildOrdersQueryParams = (filters: OrderListFilters) => {
  const query: Record<string, string> = {};

  if (filters.seasonId.length > 0) {
    query.seasonId = filters.seasonId;
  }

  if (filters.dueFrom.length > 0) {
    query.dueFrom = filters.dueFrom;
  }

  if (filters.dueTo.length > 0) {
    query.dueTo = filters.dueTo;
  }

  if (filters.status.length > 0) {
    query.status = filters.status;
  }

  if (filters.paymentStatus.length > 0) {
    query.paymentStatus = filters.paymentStatus;
  }

  if (filters.fulfilment.length > 0) {
    query.fulfilment = filters.fulfilment;
  }

  if (filters.egglessOnly) {
    query.egglessOnly = "true";
  }

  if (filters.boxesOnly) {
    query.boxesOnly = "true";
  }

  if (filters.search.trim().length > 0) {
    query.search = filters.search.trim();
  }

  return query;
};

const SortIndicator = ({
  direction,
}: {
  direction: false | "asc" | "desc";
}) => {
  if (direction === "asc") {
    return <ArrowUpIcon className="size-3.5" />;
  }

  if (direction === "desc") {
    return <ArrowDownIcon className="size-3.5" />;
  }

  return <ArrowUpDownIcon className="text-muted-foreground/60 size-3.5" />;
};

interface OrderRowActionsProps {
  order: OrderSummary;
  canCopyWhatsApp: boolean;
  copiedOrderId: number | null;
  onCopyWhatsApp: (order: OrderSummary) => void;
  onPackAll: (order: OrderSummary) => void;
  onRequestComplete: (order: OrderSummary) => void;
  onAddPayment: (order: OrderSummary) => void;
  onRequestCancelOrRestore: (order: OrderSummary) => void;
  isBusy: boolean;
}

const OrderRowActions = ({
  order,
  canCopyWhatsApp,
  copiedOrderId,
  onCopyWhatsApp,
  onPackAll,
  onRequestComplete,
  onAddPayment,
  onRequestCancelOrRestore,
  isBusy,
}: OrderRowActionsProps) => {
  const hasUnpacked = order.lines.some((line) => line.packedAt === null);
  const canPack = canPerformOrderAction(order.derivedStatus, "pack_all");
  const canComplete = canPerformOrderAction(order.derivedStatus, "complete");
  const isCopied = copiedOrderId === order.id;

  return (
    <div className="flex items-center gap-1">
      <Button asChild size="icon" variant="ghost" title="Open order">
        <Link to={`/orders/${order.id}`} aria-label={`Open ${order.orderNo}`}>
          <EyeIcon className="size-4" />
        </Link>
      </Button>
      <Button asChild size="icon" variant="ghost" title="Edit order">
        <Link
          to={`/orders/${order.id}/edit`}
          aria-label={`Edit ${order.orderNo}`}
        >
          <PencilIcon className="size-4" />
        </Link>
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={!canCopyWhatsApp}
        title={isCopied ? "Copied" : "Copy for WhatsApp"}
        aria-label={`Copy WhatsApp summary for ${order.orderNo}`}
        onClick={() => {
          onCopyWhatsApp(order);
        }}
      >
        {isCopied ? (
          <CheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <CopyIcon className="size-4" />
        )}
      </Button>
      <Button asChild size="icon" variant="ghost" title="Print slip">
        <Link
          to={`/print/slips?ids=${order.id}`}
          aria-label={`Print slip for ${order.orderNo}`}
        >
          <PrinterIcon className="size-4" />
        </Link>
      </Button>
      {canPack && hasUnpacked ? (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={isBusy}
          title="Pack all"
          aria-label={`Pack all for ${order.orderNo}`}
          onClick={() => {
            onPackAll(order);
          }}
        >
          <PackageCheckIcon className="size-4" />
        </Button>
      ) : null}
      {canComplete ? (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={isBusy}
          title="Mark completed"
          aria-label={`Mark ${order.orderNo} completed`}
          onClick={() => {
            onRequestComplete(order);
          }}
        >
          <CheckCircle2Icon className="size-4" />
        </Button>
      ) : null}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        title="Add payment"
        aria-label={`Add payment to ${order.orderNo}`}
        onClick={() => {
          onAddPayment(order);
        }}
      >
        <IndianRupeeIcon className="size-4" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={isBusy}
        title={order.status === "cancelled" ? "Restore order" : "Cancel order"}
        aria-label={
          order.status === "cancelled"
            ? `Restore ${order.orderNo}`
            : `Cancel ${order.orderNo}`
        }
        onClick={() => {
          onRequestCancelOrRestore(order);
        }}
      >
        {order.status === "cancelled" ? (
          <RotateCcwIcon className="size-4" />
        ) : (
          <BanIcon className="size-4" />
        )}
      </Button>
    </div>
  );
};

const DUE_SLOT_RANK = new Map<string, string>([
  ["morning", "1"],
  ["afternoon", "2"],
  ["evening", "3"],
  ["night", "4"],
]);

const dueSortKey = (row: OrderSummary): string => {
  const slot = row.dueSlot?.trim().toLowerCase() ?? "";

  const slotRank =
    slot.length === 0 ? "0" : (DUE_SLOT_RANK.get(slot) ?? `5-${slot}`);

  const timeKey = row.dueTime ?? "99:99";

  return `${row.dueOn}|${slotRank}|${timeKey}`;
};

const SORT_COLUMN_LABELS = new Map<string, string>([
  ["orderNo", "Order no"],
  ["customer", "Customer"],
  ["phone", "Phone"],
  ["dueOn", "Due"],
  ["itemsSummary", "Items"],
  ["total", "Total"],
  ["paid", "Paid"],
  ["balance", "Balance"],
  ["paymentStatus", "Payment"],
  ["derivedStatus", "Status"],
  ["fulfilment", "Fulfilment"],
  ["eggless", "Eggless"],
]);

const buildOrderColumns = (
  canCopyWhatsApp: boolean,
  copiedOrderId: number | null,
  onCopyWhatsApp: (order: OrderSummary) => void,
  onPackAll: (order: OrderSummary) => void,
  onRequestComplete: (order: OrderSummary) => void,
  onAddPayment: (order: OrderSummary) => void,
  onRequestCancelOrRestore: (order: OrderSummary) => void,
  isBusy: boolean
) =>
  columnHelper.columns([
    columnHelper.accessor("orderNo", {
      header: "Order no",
      cell: (info) => (
        <Link
          to={`/orders/${info.row.original.id}`}
          className="text-primary font-mono text-xs font-semibold hover:underline"
        >
          {info.getValue()}
        </Link>
      ),
    }),
    columnHelper.accessor((row) => row.customer.name, {
      id: "customer",
      header: "Customer",
      cell: (info) => (
        <Link
          to={`/customers/${info.row.original.customerId}`}
          className="font-medium hover:underline"
        >
          {info.getValue()}
        </Link>
      ),
    }),
    columnHelper.accessor((row) => row.customer.phone ?? "", {
      id: "phone",
      header: "Phone",
      cell: (info) => (
        <span className="text-muted-foreground font-mono text-xs">
          {info.getValue() || "—"}
        </span>
      ),
    }),
    columnHelper.accessor(dueSortKey, {
      id: "dueOn",
      header: "Due",
      cell: (info) => {
        const row = info.row.original;

        return (
          <span className="text-xs whitespace-nowrap">
            {formatDueSchedule(row.dueOn, row.dueTime, row.dueSlot)}
          </span>
        );
      },
    }),
    columnHelper.accessor("itemsSummary", {
      header: "Items",
      cell: (info) => (
        <span
          className="line-clamp-2 max-w-[220px] text-xs"
          title={info.getValue()}
        >
          {info.getValue()}
        </span>
      ),
    }),
    columnHelper.accessor((row) => row.money.total, {
      id: "total",
      header: "Total",
      cell: (info) => (
        <span className="font-medium whitespace-nowrap tabular-nums">
          {formatRupees(info.getValue())}
        </span>
      ),
    }),
    columnHelper.accessor((row) => row.money.paid, {
      id: "paid",
      header: "Paid",
      cell: (info) => (
        <span className="text-muted-foreground whitespace-nowrap tabular-nums">
          {formatRupees(info.getValue())}
        </span>
      ),
    }),
    columnHelper.accessor((row) => row.money.balance, {
      id: "balance",
      header: "Balance",
      cell: (info) => {
        const { money } = info.row.original;

        return (
          <span className="font-medium whitespace-nowrap tabular-nums">
            {money.isOverpaid
              ? `Overpaid ${formatRupees(money.overpaidBy)}`
              : formatRupees(money.balance)}
          </span>
        );
      },
    }),
    columnHelper.accessor((row) => row.money.paymentStatus, {
      id: "paymentStatus",
      header: "Payment",
      cell: (info) => (
        <PaymentStatusBadge
          status={info.getValue()}
          isOverpaid={info.row.original.money.isOverpaid}
        />
      ),
    }),
    columnHelper.accessor("derivedStatus", {
      header: "Status",
      cell: (info) => <OrderStatusBadge status={info.getValue()} />,
    }),
    columnHelper.accessor("fulfilment", {
      header: "Fulfilment",
      cell: (info) => (
        <span className="text-xs">{FULFILMENT_LABELS[info.getValue()]}</span>
      ),
    }),
    columnHelper.accessor((row) => (row.hasEggless ? 1 : 0), {
      id: "eggless",
      header: "Eggless",
      cell: (info) =>
        info.row.original.hasEggless ? (
          <EgglessBadge />
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        ),
    }),
    columnHelper.display({
      id: "actions",
      header: "Actions",
      enableSorting: false,
      cell: (info) => (
        <OrderRowActions
          order={info.row.original}
          canCopyWhatsApp={canCopyWhatsApp}
          copiedOrderId={copiedOrderId}
          onCopyWhatsApp={onCopyWhatsApp}
          onPackAll={onPackAll}
          onRequestComplete={onRequestComplete}
          onAddPayment={onAddPayment}
          onRequestCancelOrRestore={onRequestCancelOrRestore}
          isBusy={isBusy}
        />
      ),
    }),
  ]);

const useOrdersPageMutations = ({
  invalidateRelated,
  onError,
  onNegativeWarnings,
  onCloseComplete,
  onCloseCancel,
}: {
  invalidateRelated: () => Promise<void>;
  onError: (message: string | null) => void;
  onNegativeWarnings: (warnings: NegativeStockWarningItem[]) => void;
  onCloseComplete: () => void;
  onCloseCancel: () => void;
}) => {
  const packAllMutation = useMutation({
    mutationFn: async (order: OrderSummary) => {
      const res = await api.api.orders[":id"]["pack-all"].$post({
        param: { id: String(order.id) },
        json: { updatedAt: order.updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not pack all lines"
        );

        throw new Error(
          details.code === "conflict"
            ? "This order was changed on another device. Reloading latest orders."
            : details.message
        );
      }

      return await res.json();
    },
    onSuccess: async (data) => {
      onError(null);
      onNegativeWarnings(data.negativeStock);
      await invalidateRelated();
    },
    onError: (err) => {
      onError(err instanceof Error ? err.message : "Could not pack all lines");
      void invalidateRelated();
    },
  });

  const completeMutation = useMutation({
    mutationFn: async ({
      order,
      packRemaining,
    }: {
      order: OrderSummary;
      packRemaining: boolean;
    }) => {
      const res = await api.api.orders[":id"].complete.$post({
        param: { id: String(order.id) },
        json: { updatedAt: order.updatedAt, packRemaining },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not complete order"
        );

        throw new Error(
          details.code === "conflict"
            ? "This order was changed on another device. Reloading latest orders."
            : details.message
        );
      }

      return await res.json();
    },
    onSuccess: async (data) => {
      onError(null);
      onCloseComplete();
      onNegativeWarnings(data.negativeStock);
      await invalidateRelated();
    },
    onError: (err) => {
      onCloseComplete();
      onError(err instanceof Error ? err.message : "Could not complete order");
      void invalidateRelated();
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async ({
      order,
      returnStock,
    }: {
      order: OrderSummary;
      returnStock?: boolean;
    }) => {
      const res = await api.api.orders[":id"].cancel.$post({
        param: { id: String(order.id) },
        json: { updatedAt: order.updatedAt, returnStock },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not cancel order"
        );

        throw new Error(
          details.code === "conflict"
            ? "This order was changed on another device. Reloading latest orders."
            : details.message
        );
      }

      return await res.json();
    },
    onSuccess: async () => {
      onError(null);
      onCloseCancel();
      await invalidateRelated();
    },
    onError: (err) => {
      onCloseCancel();
      onError(err instanceof Error ? err.message : "Could not cancel order");
      void invalidateRelated();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (order: OrderSummary) => {
      const res = await api.api.orders[":id"].restore.$post({
        param: { id: String(order.id) },
        json: { updatedAt: order.updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not restore order"
        );

        throw new Error(
          details.code === "conflict"
            ? "This order was changed on another device. Reloading latest orders."
            : details.message
        );
      }

      return await res.json();
    },
    onSuccess: async () => {
      onError(null);
      await invalidateRelated();
    },
    onError: (err) => {
      onError(err instanceof Error ? err.message : "Could not restore order");
      void invalidateRelated();
    },
  });

  return {
    packAllMutation,
    completeMutation,
    cancelMutation,
    restoreMutation,
  };
};

interface OrdersActionDialogsProps {
  paymentTarget: OrderSummary | null;
  completeTarget: OrderSummary | null;
  cancelTarget: OrderSummary | null;
  isCompletePending: boolean;
  isCancelPending: boolean;
  onClosePayment: () => void;
  onCloseComplete: () => void;
  onCloseCancel: () => void;
  onPaymentConflict: () => void;
  onConfirmComplete: (order: OrderSummary, packRemaining: boolean) => void;
  onConfirmCancel: (
    order: OrderSummary,
    returnStock: boolean | undefined
  ) => void;
}

const OrdersActionDialogs = ({
  paymentTarget,
  completeTarget,
  cancelTarget,
  isCompletePending,
  isCancelPending,
  onClosePayment,
  onCloseComplete,
  onCloseCancel,
  onPaymentConflict,
  onConfirmComplete,
  onConfirmCancel,
}: OrdersActionDialogsProps) => (
  <>
    {paymentTarget === null ? null : (
      <PaymentDialog
        open
        onOpenChange={(open) => {
          if (!open) {
            onClosePayment();
          }
        }}
        orderId={paymentTarget.id}
        orderNo={paymentTarget.orderNo}
        defaultBalance={paymentTarget.money.balance}
        payment={null}
        orderUpdatedAt={paymentTarget.updatedAt}
        onConflict={onPaymentConflict}
      />
    )}

    {completeTarget === null ? null : (
      <CompleteOrderDialog
        open
        onOpenChange={(open) => {
          if (!open) {
            onCloseComplete();
          }
        }}
        orderNo={completeTarget.orderNo}
        unpackedLines={completeTarget.lines.filter(
          (line) => line.packedAt === null
        )}
        isPending={isCompletePending}
        onConfirm={(packRemaining) => {
          onConfirmComplete(completeTarget, packRemaining);
        }}
      />
    )}

    {cancelTarget === null ? null : (
      <CancelOrderDialog
        open
        onOpenChange={(open) => {
          if (!open) {
            onCloseCancel();
          }
        }}
        orderNo={cancelTarget.orderNo}
        packedLines={cancelTarget.lines.filter(
          (line) => line.packedAt !== null
        )}
        isPending={isCancelPending}
        onConfirm={(returnStock) => {
          onConfirmCancel(cancelTarget, returnStock);
        }}
      />
    )}
  </>
);

interface OrdersFilterCardProps {
  filters: OrderListFilters;
  seasons: readonly { id: number; name: string }[];
  onChangeFilters: (
    updater: (prev: OrderListFilters) => OrderListFilters
  ) => void;
  onResetFilters: () => void;
}

const OrdersFilterCard = ({
  filters,
  seasons,
  onChangeFilters,
  onResetFilters,
}: OrdersFilterCardProps) => {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const secondaryFilterCount = countSecondaryFilters(filters);
  const anyFilterActive = hasActiveFilters(filters);

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="orders-search" className="text-xs">
              Search
            </Label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-4" />
                <Input
                  id="orders-search"
                  value={filters.search}
                  onChange={(event) => {
                    onChangeFilters((prev) => ({
                      ...prev,
                      search: event.target.value,
                    }));
                  }}
                  placeholder="Order no, customer, phone, item, notes..."
                  className="pl-8"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant={
                  mobileFiltersOpen || secondaryFilterCount > 0
                    ? "secondary"
                    : "outline"
                }
                aria-expanded={mobileFiltersOpen}
                className="shrink-0 md:hidden"
                onClick={() => {
                  setMobileFiltersOpen((open) => !open);
                }}
              >
                <SlidersHorizontalIcon className="size-3.5" />
                <span>
                  Filters
                  {secondaryFilterCount > 0 ? ` (${secondaryFilterCount})` : ""}
                </span>
              </Button>
              {anyFilterActive ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="shrink-0 px-2 md:hidden"
                  onClick={onResetFilters}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          <div
            className={
              mobileFiltersOpen ? "space-y-1" : "hidden space-y-1 md:block"
            }
          >
            <Label htmlFor="filter-season" className="text-xs">
              Season
            </Label>
            <NativeSelect
              id="filter-season"
              value={filters.seasonId}
              onChange={(event) => {
                onChangeFilters((prev) => ({
                  ...prev,
                  seasonId: event.target.value,
                }));
              }}
            >
              <option value="">All seasons</option>
              {seasons.map((season) => (
                <option key={season.id} value={String(season.id)}>
                  {season.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div
            className={
              mobileFiltersOpen ? "space-y-1" : "hidden space-y-1 md:block"
            }
          >
            <Label htmlFor="filter-status" className="text-xs">
              Order status
            </Label>
            <NativeSelect
              id="filter-status"
              value={filters.status}
              onChange={(event) => {
                onChangeFilters((prev) => ({
                  ...prev,
                  status: event.target.value,
                }));
              }}
            >
              <option value="">All statuses</option>
              {DERIVED_ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {DERIVED_ORDER_STATUS_LABELS[status]}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        <div
          className={
            mobileFiltersOpen
              ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
              : "hidden grid-cols-1 gap-3 sm:grid-cols-2 md:grid lg:grid-cols-5"
          }
        >
          <div className="space-y-1">
            <Label htmlFor="filter-due-from" className="text-xs">
              Due from
            </Label>
            <Input
              id="filter-due-from"
              type="date"
              value={filters.dueFrom}
              onChange={(event) => {
                onChangeFilters((prev) => ({
                  ...prev,
                  dueFrom: event.target.value,
                }));
              }}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-due-to" className="text-xs">
              Due to
            </Label>
            <Input
              id="filter-due-to"
              type="date"
              value={filters.dueTo}
              onChange={(event) => {
                onChangeFilters((prev) => ({
                  ...prev,
                  dueTo: event.target.value,
                }));
              }}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-payment" className="text-xs">
              Payment status
            </Label>
            <NativeSelect
              id="filter-payment"
              value={filters.paymentStatus}
              onChange={(event) => {
                onChangeFilters((prev) => ({
                  ...prev,
                  paymentStatus: event.target.value,
                }));
              }}
            >
              <option value="">All payments</option>
              {PAYMENT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PAYMENT_STATUS_LABELS[status]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-fulfilment" className="text-xs">
              Fulfilment
            </Label>
            <NativeSelect
              id="filter-fulfilment"
              value={filters.fulfilment}
              onChange={(event) => {
                onChangeFilters((prev) => ({
                  ...prev,
                  fulfilment: event.target.value,
                }));
              }}
            >
              <option value="">Pickup &amp; delivery</option>
              {FULFILMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {FULFILMENT_LABELS[type]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-2 pb-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label
                htmlFor="filter-eggless"
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <Checkbox
                  id="filter-eggless"
                  checked={filters.egglessOnly}
                  onCheckedChange={(checked) => {
                    onChangeFilters((prev) => ({
                      ...prev,
                      egglessOnly: checked === true,
                    }));
                  }}
                />
                <span>Eggless only</span>
              </label>

              <label
                htmlFor="filter-boxes"
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <Checkbox
                  id="filter-boxes"
                  checked={filters.boxesOnly}
                  onCheckedChange={(checked) => {
                    onChangeFilters((prev) => ({
                      ...prev,
                      boxesOnly: checked === true,
                    }));
                  }}
                />
                <span>Boxes only</span>
              </label>
            </div>

            {anyFilterActive ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onResetFilters}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export const OrdersPage = () => {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<OrderListFilters>(INITIAL_FILTERS);

  const [sorting, setSorting] = useState<SortingState>([
    { id: "dueOn", desc: false },
  ]);

  const [paymentTarget, setPaymentTarget] = useState<OrderSummary | null>(null);

  const [completeTarget, setCompleteTarget] = useState<OrderSummary | null>(
    null
  );

  const [cancelTarget, setCancelTarget] = useState<OrderSummary | null>(null);
  const [printDayOpen, setPrintDayOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [negativeWarnings, setNegativeWarnings] = useState<
    NegativeStockWarningItem[]
  >([]);

  const {
    copiedOrderId,
    fallback: copyFallback,
    isSettingsReady,
    settingsError,
    clearFallback,
    copyOrder,
  } = useWhatsAppCopy();

  const invalidateRelated = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
    ]);
  };

  const seasonsQuery = useQuery({
    queryKey: menuQueryKeys.seasons,
    queryFn: async () => {
      const res = await api.api.seasons.$get();

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load seasons"));
      }

      return await res.json();
    },
    select: (data) => data.seasons,
  });

  const ordersQuery = useQuery({
    queryKey: orderQueryKeys.list(filters),
    queryFn: async () => {
      const res = await api.api.orders.$get({
        query: buildOrdersQueryParams(filters),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load orders"));
      }

      const data = await res.json();

      return data.orders;
    },
  });

  const { packAllMutation, completeMutation, cancelMutation, restoreMutation } =
    useOrdersPageMutations({
      invalidateRelated,
      onError: setActionError,
      onNegativeWarnings: setNegativeWarnings,
      onCloseComplete: () => {
        setCompleteTarget(null);
      },
      onCloseCancel: () => {
        setCancelTarget(null);
      },
    });

  const { mutate: mutatePackAll, isPending: isPackPending } = packAllMutation;

  const { mutate: mutateRestore, isPending: isRestorePending } =
    restoreMutation;

  const isActionPending =
    isPackPending ||
    completeMutation.isPending ||
    cancelMutation.isPending ||
    isRestorePending;

  const ordersList = ordersQuery.data ?? EMPTY_ORDERS;

  const columns = useMemo(
    () =>
      buildOrderColumns(
        isSettingsReady,
        copiedOrderId,
        (order) => {
          void copyOrder(order);
        },
        (order) => {
          mutatePackAll(order);
        },
        setCompleteTarget,
        setPaymentTarget,
        (order) => {
          if (order.status === "cancelled") {
            mutateRestore(order);

            return;
          }

          setCancelTarget(order);
        },
        isActionPending
      ),
    [
      copiedOrderId,
      copyOrder,
      isActionPending,
      isSettingsReady,
      mutatePackAll,
      mutateRestore,
    ]
  );

  const table = useTable(
    {
      features,
      data: ordersList,
      columns,
      state: { sorting },
      onSortingChange: setSorting,
    },
    (state) => ({ sorting: state.sorting })
  );

  const summary = useMemo(() => {
    let totalBilled = 0;
    let totalPaid = 0;
    let totalBalance = 0;

    for (const order of ordersList) {
      if (order.status !== "cancelled") {
        totalBilled += order.money.total;
        totalPaid += order.money.paid;
        totalBalance += order.money.balance;
      }
    }

    return { totalBilled, totalPaid, totalBalance };
  }, [ordersList]);

  const { rows } = table.getRowModel();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
          <p className="text-muted-foreground text-sm">
            Track orders, due dates, items, and payments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPrintDayOpen(true);
            }}
          >
            <PrinterIcon className="size-4" />
            Print day slips
          </Button>
          <Button asChild>
            <Link to="/orders/new">
              <PlusIcon className="size-4" />
              New order
            </Link>
          </Button>
        </div>
      </div>

      <OrdersFilterCard
        filters={filters}
        seasons={seasonsQuery.data ?? []}
        onChangeFilters={setFilters}
        onResetFilters={() => {
          setFilters(INITIAL_FILTERS);
        }}
      />

      <ErrorBanner message={actionError ?? settingsError} />
      <NegativeStockBanner
        warnings={negativeWarnings}
        onDismiss={() => {
          setNegativeWarnings([]);
        }}
      />
      {ordersQuery.isError ? (
        <ErrorBanner
          message={
            ordersQuery.error instanceof Error
              ? ordersQuery.error.message
              : "Could not load orders"
          }
        />
      ) : null}

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
        <span>
          <strong className="text-foreground">{ordersList.length}</strong>{" "}
          {ordersList.length === 1 ? "order" : "orders"}
        </span>
        <span>
          Billed:{" "}
          <strong className="text-foreground">
            {formatRupees(summary.totalBilled)}
          </strong>
        </span>
        <span>
          Paid:{" "}
          <strong className="text-foreground">
            {formatRupees(summary.totalPaid)}
          </strong>
        </span>
        <span>
          Balance:{" "}
          <strong className="text-foreground">
            {formatRupees(summary.totalBalance)}
          </strong>
        </span>
      </div>

      {ordersQuery.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading orders...</p>
      ) : null}

      {!ordersQuery.isLoading && ordersList.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-muted-foreground text-sm">
              {hasActiveFilters(filters)
                ? "No orders match the current filters."
                : "No orders yet. Create your first order to get started."}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="border-border hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-muted/50 border-border border-b text-xs">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const canSort = header.column.getCanSort();

                      return (
                        <th
                          key={header.id}
                          className="px-3 py-2.5 font-medium whitespace-nowrap"
                        >
                          {canSort ? (
                            <button
                              type="button"
                              aria-label={`Sort by ${header.column.id}`}
                              className="hover:text-foreground inline-flex items-center gap-1"
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              <table.FlexRender header={header} />
                              <SortIndicator
                                direction={header.column.getIsSorted()}
                              />
                            </button>
                          ) : (
                            <table.FlexRender header={header} />
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-border divide-y">
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    {row.getAllCells().map((cell) => (
                      <td key={cell.id} className="px-3 py-2.5 align-top">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <Label htmlFor="mobile-orders-sort" className="text-xs">
                  Sort by
                </Label>
                <NativeSelect
                  id="mobile-orders-sort"
                  value={sorting[0]?.id ?? "dueOn"}
                  onChange={(event) => {
                    setSorting([
                      {
                        id: event.target.value,
                        desc: sorting[0]?.desc ?? false,
                      },
                    ]);
                  }}
                >
                  {table.getAllLeafColumns().flatMap((column) =>
                    column.getCanSort()
                      ? [
                          <option key={column.id} value={column.id}>
                            {SORT_COLUMN_LABELS.get(column.id) ?? column.id}
                          </option>,
                        ]
                      : []
                  )}
                </NativeSelect>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const current = sorting[0] ?? { id: "dueOn", desc: false };
                  setSorting([{ id: current.id, desc: !current.desc }]);
                }}
              >
                {sorting[0]?.desc === true ? (
                  <>
                    <ArrowDownIcon className="size-3.5" />
                    Desc
                  </>
                ) : (
                  <>
                    <ArrowUpIcon className="size-3.5" />
                    Asc
                  </>
                )}
              </Button>
            </div>

            {rows.map((row) => {
              const order = row.original;

              return (
                <Card key={order.id}>
                  <CardContent className="space-y-2.5 py-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/orders/${order.id}`}
                            className="text-primary font-mono text-sm font-semibold hover:underline"
                          >
                            {order.orderNo}
                          </Link>
                          <OrderStatusBadge status={order.derivedStatus} />
                          <PaymentStatusBadge
                            status={order.money.paymentStatus}
                            isOverpaid={order.money.isOverpaid}
                          />
                          {order.hasEggless ? <EgglessBadge /> : null}
                        </div>
                        <div className="font-medium">
                          <Link
                            to={`/customers/${order.customerId}`}
                            className="hover:underline"
                          >
                            {order.customer.name}
                          </Link>
                          {order.customer.phone !== null &&
                          order.customer.phone.length > 0 ? (
                            <span className="text-muted-foreground ml-2 font-mono text-xs font-normal">
                              {order.customer.phone}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="text-right text-sm tabular-nums">
                        <div className="font-semibold">
                          {formatRupees(order.money.total)}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {order.money.isOverpaid
                            ? `Overpaid ${formatRupees(order.money.overpaidBy)}`
                            : `Bal ${formatRupees(order.money.balance)}`}
                        </div>
                      </div>
                    </div>

                    <div className="text-muted-foreground text-xs">
                      Due{" "}
                      {formatDueSchedule(
                        order.dueOn,
                        order.dueTime,
                        order.dueSlot
                      )}{" "}
                      · {FULFILMENT_LABELS[order.fulfilment]}
                    </div>

                    <div className="text-sm">{order.itemsSummary}</div>

                    <div className="border-border flex items-center justify-between border-t pt-2">
                      <span className="text-muted-foreground text-xs tabular-nums">
                        Paid {formatRupees(order.money.paid)}
                      </span>
                      <OrderRowActions
                        order={order}
                        canCopyWhatsApp={isSettingsReady}
                        copiedOrderId={copiedOrderId}
                        onCopyWhatsApp={(target) => {
                          void copyOrder(target);
                        }}
                        onPackAll={(target) => {
                          mutatePackAll(target);
                        }}
                        onRequestComplete={setCompleteTarget}
                        onAddPayment={setPaymentTarget}
                        onRequestCancelOrRestore={(target) => {
                          if (target.status === "cancelled") {
                            mutateRestore(target);

                            return;
                          }

                          setCancelTarget(target);
                        }}
                        isBusy={isActionPending}
                      />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      <OrdersActionDialogs
        paymentTarget={paymentTarget}
        completeTarget={completeTarget}
        cancelTarget={cancelTarget}
        isCompletePending={completeMutation.isPending}
        isCancelPending={cancelMutation.isPending}
        onClosePayment={() => {
          setPaymentTarget(null);
        }}
        onCloseComplete={() => {
          setCompleteTarget(null);
        }}
        onCloseCancel={() => {
          setCancelTarget(null);
        }}
        onPaymentConflict={() => {
          setActionError(
            "This order was changed on another device. Reloading latest orders."
          );
          void queryClient.invalidateQueries({
            queryKey: orderQueryKeys.all,
          });
          void queryClient.invalidateQueries({
            queryKey: reportQueryKeys.all,
          });
        }}
        onConfirmComplete={(order, packRemaining) => {
          completeMutation.mutate({ order, packRemaining });
        }}
        onConfirmCancel={(order, returnStock) => {
          cancelMutation.mutate({ order, returnStock });
        }}
      />

      <WhatsAppFallbackDialog fallback={copyFallback} onClose={clearFallback} />
      <PrintDaySlipsDialog open={printDayOpen} onOpenChange={setPrintDayOpen} />
    </div>
  );
};
