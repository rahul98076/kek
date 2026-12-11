import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  PrinterIcon,
  RotateCcwIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { EgglessBadge, OrderStatusBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WhatsAppFallbackDialog } from "@/components/whatsapp-fallback-dialog";
import { api, menuQueryKeys, readApiError, reportQueryKeys } from "@/lib/api";
import type {
  ReportCancelledPaymentOrderData,
  ReportFilters,
  ReportItemRowData,
  ReportOutstandingOrderData,
  ReportPaymentMethodRowData,
  ReportsSummaryResponse,
} from "@/lib/api";
import { formatRupees, formatShortDate } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { useWhatsAppCopy } from "@/lib/use-whatsapp-copy";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

type ItemSortKey = "name" | "quantity" | "revenue";

type SortDir = "asc" | "desc";

interface ItemSortState {
  key: ItemSortKey;
  dir: SortDir;
}

const DEFAULT_FILTERS: ReportFilters = {
  seasonId: "",
  dueFrom: "",
  dueTo: "",
};

const DEFAULT_ITEM_SORT: ItemSortState = {
  key: "revenue",
  dir: "desc",
};

interface ReportsQueryParams {
  seasonId?: string;
  dueFrom?: string;
  dueTo?: string;
}

const buildQueryParams = (filters: ReportFilters): ReportsQueryParams => {
  const query: ReportsQueryParams = {};

  if (filters.seasonId.length > 0) {
    query.seasonId = filters.seasonId;
  }

  if (filters.dueFrom.length > 0) {
    query.dueFrom = filters.dueFrom;
  }

  if (filters.dueTo.length > 0) {
    query.dueTo = filters.dueTo;
  }

  return query;
};

const sortItemRows = (
  rows: readonly ReportItemRowData[],
  sort: ItemSortState
): ReportItemRowData[] => {
  const direction = sort.dir === "asc" ? 1 : -1;

  return rows.toSorted((a, b) => {
    if (sort.key === "name") {
      const nameCmp = a.name.localeCompare(b.name);

      if (nameCmp !== 0) {
        return nameCmp * direction;
      }

      return Number(a.isEggless) - Number(b.isEggless);
    }

    if (sort.key === "quantity") {
      if (a.quantity !== b.quantity) {
        return (a.quantity - b.quantity) * direction;
      }

      return a.name.localeCompare(b.name);
    }

    if (a.revenue !== b.revenue) {
      return (a.revenue - b.revenue) * direction;
    }

    return a.name.localeCompare(b.name);
  });
};

const getFilterDescription = (data: ReportsSummaryResponse): string => {
  let seasonLabel = "All seasons";

  if (data.filter.seasonId !== "all") {
    const matched = data.seasons.find((s) => s.id === data.filter.seasonId);
    seasonLabel = matched?.name ?? `Season #${data.filter.seasonId}`;
  }

  const { dueFrom, dueTo } = data.filter;

  if (dueFrom !== null && dueTo !== null) {
    return `${seasonLabel} · Due ${formatShortDate(dueFrom)} to ${formatShortDate(dueTo)}`;
  }

  if (dueFrom !== null) {
    return `${seasonLabel} · Due from ${formatShortDate(dueFrom)}`;
  }

  if (dueTo !== null) {
    return `${seasonLabel} · Due up to ${formatShortDate(dueTo)}`;
  }

  return seasonLabel;
};

const SortIcon = ({ active, dir }: { active: boolean; dir: SortDir }) => {
  if (!active) {
    return <ArrowUpDownIcon className="text-muted-foreground size-3.5" />;
  }

  return dir === "asc" ? (
    <ArrowUpIcon className="size-3.5" />
  ) : (
    <ArrowDownIcon className="size-3.5" />
  );
};

const SummaryCard = ({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "warning" | "positive";
}) => {
  let valueClass = "text-foreground";

  if (tone === "warning") {
    valueClass = "text-amber-700 dark:text-amber-400";
  } else if (tone === "positive") {
    valueClass = "text-emerald-700 dark:text-emerald-400";
  }

  return (
    <Card className="py-4">
      <CardContent className="space-y-1 px-4">
        <p className="text-muted-foreground text-xs font-medium">{label}</p>
        <p className={`text-xl font-semibold tabular-nums ${valueClass}`}>
          {value}
        </p>
        <p className="text-muted-foreground text-xs">{hint}</p>
      </CardContent>
    </Card>
  );
};

const ItemBreakdownCard = ({
  rows,
  summary,
  sort,
  onToggleSort,
}: {
  rows: readonly ReportItemRowData[];
  summary: ReportsSummaryResponse["summary"];
  sort: ItemSortState;
  onToggleSort: (key: ItemSortKey) => void;
}) => {
  const getAriaSort = (
    key: ItemSortKey
  ): "ascending" | "descending" | "none" => {
    if (sort.key !== key) {
      return "none";
    }

    return sort.dir === "asc" ? "ascending" : "descending";
  };

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Breakdown by item</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="text-muted-foreground px-6 pb-6 text-sm">
            No non-cancelled order items in this filter.
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block print:block">
              <table className="w-full text-sm">
                <thead className="border-border bg-muted/40 border-y text-left">
                  <tr>
                    <th
                      scope="col"
                      aria-sort={getAriaSort("name")}
                      className="px-4 py-2.5 font-medium"
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:underline"
                        onClick={() => {
                          onToggleSort("name");
                        }}
                      >
                        <span>Item</span>
                        <SortIcon active={sort.key === "name"} dir={sort.dir} />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={getAriaSort("quantity")}
                      className="px-4 py-2.5 text-right font-medium"
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:underline"
                        onClick={() => {
                          onToggleSort("quantity");
                        }}
                      >
                        <span>Qty</span>
                        <SortIcon
                          active={sort.key === "quantity"}
                          dir={sort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={getAriaSort("revenue")}
                      className="px-4 py-2.5 text-right font-medium"
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:underline"
                        onClick={() => {
                          onToggleSort("revenue");
                        }}
                      >
                        <span>Revenue</span>
                        <SortIcon
                          active={sort.key === "revenue"}
                          dir={sort.dir}
                        />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{row.name}</span>
                          {row.egglessMode === "eggless" && <EgglessBadge />}
                          {row.egglessMode === "mixed" && (
                            <Badge
                              variant="outline"
                              className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                            >
                              Mixed
                            </Badge>
                          )}
                          {row.isBox && (
                            <Badge variant="secondary" className="text-xs">
                              Box
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {row.quantity}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                        {formatRupees(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-border bg-muted/20 border-t text-sm">
                  <tr>
                    <td
                      colSpan={2}
                      className="text-muted-foreground px-4 py-2 text-right"
                    >
                      Items subtotal
                    </td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums">
                      {formatRupees(summary.itemsSubtotal)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      className="text-muted-foreground px-4 py-2 text-right"
                    >
                      Order discounts
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {summary.totalDiscounts > 0
                        ? `-${formatRupees(summary.totalDiscounts)}`
                        : formatRupees(0)}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      className="text-muted-foreground px-4 py-2 text-right"
                    >
                      Delivery fees (on bill)
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {summary.totalDeliveryFeesOnBill > 0
                        ? `+${formatRupees(summary.totalDeliveryFeesOnBill)}`
                        : formatRupees(0)}
                    </td>
                  </tr>
                  <tr className="border-border border-t font-semibold">
                    <td colSpan={2} className="px-4 py-2.5 text-right">
                      Billed total
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatRupees(summary.billed)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="md:hidden print:hidden">
              <div className="border-border bg-muted/30 flex flex-wrap items-center gap-1.5 border-y px-4 py-2 text-xs">
                <span className="text-muted-foreground mr-1">Sort:</span>
                {(
                  [
                    { key: "revenue", label: "Revenue" },
                    { key: "quantity", label: "Qty" },
                    { key: "name", label: "Item" },
                  ] as const
                ).map((option) => {
                  const isActive = sort.key === option.key;

                  const directionLabel =
                    sort.dir === "asc" ? "ascending" : "descending";

                  return (
                    <button
                      key={option.key}
                      type="button"
                      aria-pressed={isActive}
                      aria-label={
                        isActive
                          ? `Sort by ${option.label}, currently ${directionLabel}`
                          : `Sort by ${option.label}`
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-medium ${
                        isActive
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => {
                        onToggleSort(option.key);
                      }}
                    >
                      <span>{option.label}</span>
                      <SortIcon active={isActive} dir={sort.dir} />
                    </button>
                  );
                })}
              </div>

              <div className="divide-border divide-y">
                {rows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{row.name}</span>
                        {row.egglessMode === "eggless" && <EgglessBadge />}
                        {row.egglessMode === "mixed" && (
                          <Badge
                            variant="outline"
                            className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                          >
                            Mixed
                          </Badge>
                        )}
                        {row.isBox && (
                          <Badge variant="secondary" className="text-xs">
                            Box
                          </Badge>
                        )}
                      </div>
                      <div className="text-muted-foreground text-xs tabular-nums">
                        Qty: {row.quantity}
                      </div>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatRupees(row.revenue)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-border bg-muted/20 space-y-1.5 border-t px-4 py-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Items subtotal</span>
                  <span className="font-medium tabular-nums">
                    {formatRupees(summary.itemsSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Order discounts</span>
                  <span className="tabular-nums">
                    {summary.totalDiscounts > 0
                      ? `-${formatRupees(summary.totalDiscounts)}`
                      : formatRupees(0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Delivery fees (on bill)
                  </span>
                  <span className="tabular-nums">
                    {summary.totalDeliveryFeesOnBill > 0
                      ? `+${formatRupees(summary.totalDeliveryFeesOnBill)}`
                      : formatRupees(0)}
                  </span>
                </div>
                <div className="border-border flex justify-between border-t pt-2 font-semibold">
                  <span>Billed total</span>
                  <span className="tabular-nums">
                    {formatRupees(summary.billed)}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

const PaymentMethodCard = ({
  rows,
  collected,
}: {
  rows: readonly ReportPaymentMethodRowData[];
  collected: number;
}) => {
  const totalCount = rows.reduce((sum, row) => sum + row.count, 0);

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">By payment method</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="hidden overflow-x-auto md:block print:block">
          <table className="w-full text-sm">
            <thead className="border-border bg-muted/40 border-y text-left">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Method
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Payments
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {rows.map((row) => (
                <tr key={row.method}>
                  <td className="px-4 py-2.5 font-medium">
                    {PAYMENT_METHOD_LABELS[row.method]}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {row.count}
                  </td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                    {formatRupees(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-border bg-muted/20 border-t font-semibold">
              <tr>
                <td className="px-4 py-2.5">Collected total</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {totalCount}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {formatRupees(collected)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="md:hidden print:hidden">
          <div className="divide-border border-border divide-y border-t">
            {rows.map((row) => (
              <div
                key={row.method}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <div>
                  <div className="font-medium">
                    {PAYMENT_METHOD_LABELS[row.method]}
                  </div>
                  <div className="text-muted-foreground text-xs tabular-nums">
                    {row.count} {row.count === 1 ? "payment" : "payments"}
                  </div>
                </div>
                <span className="font-medium tabular-nums">
                  {formatRupees(row.total)}
                </span>
              </div>
            ))}
          </div>
          <div className="border-border bg-muted/20 flex items-center justify-between border-t px-4 py-2.5 text-sm font-semibold">
            <span>
              Collected total ({totalCount}{" "}
              {totalCount === 1 ? "payment" : "payments"})
            </span>
            <span className="tabular-nums">{formatRupees(collected)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const CancelledPaymentsCard = ({
  orders,
  totalHeld,
}: {
  orders: readonly ReportCancelledPaymentOrderData[];
  totalHeld: number;
}) => (
  <Card
    className={
      orders.length > 0
        ? "min-w-0 border-amber-500/40 bg-amber-500/5"
        : "min-w-0"
    }
  >
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          {orders.length > 0 && (
            <AlertTriangleIcon className="size-4 text-amber-600 dark:text-amber-400" />
          )}
          <span>Payments held on cancelled orders</span>
        </CardTitle>
        <span className="text-sm font-semibold tabular-nums">
          {formatRupees(totalHeld)}
        </span>
      </div>
    </CardHeader>
    <CardContent className={orders.length === 0 ? "pt-0" : "p-0"}>
      {orders.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No unrefunded payments on cancelled orders in this filter.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block print:block">
            <table className="w-full text-sm">
              <thead className="border-border bg-muted/40 border-y text-left">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Due
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Held
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                      <Link
                        to={`/orders/${order.id}`}
                        className="text-primary hover:underline"
                      >
                        {order.orderNo}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <div>{order.customerName}</div>
                      {order.customerPhone !== null && (
                        <div className="text-muted-foreground text-xs">
                          {order.customerPhone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {formatShortDate(order.dueOn)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400">
                      {formatRupees(order.paid)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-border border-border divide-y border-t md:hidden print:hidden">
            {orders.map((order) => (
              <div
                key={order.id}
                className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/orders/${order.id}`}
                      className="text-primary font-mono text-xs font-semibold hover:underline"
                    >
                      {order.orderNo}
                    </Link>
                    <span className="truncate font-medium">
                      {order.customerName}
                    </span>
                  </div>
                  <div className="text-muted-foreground text-xs">
                    Due {formatShortDate(order.dueOn)}
                    {order.customerPhone === null
                      ? ""
                      : ` · ${order.customerPhone}`}
                  </div>
                </div>
                <span className="shrink-0 font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {formatRupees(order.paid)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </CardContent>
  </Card>
);

const OutstandingOrdersCard = ({
  orders,
  copiedOrderId,
  isSettingsReady,
  onCopyWhatsApp,
}: {
  orders: readonly ReportOutstandingOrderData[];
  copiedOrderId: number | null;
  isSettingsReady: boolean;
  onCopyWhatsApp: (order: ReportOutstandingOrderData) => void;
}) => (
  <Card>
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">
          Outstanding balances ({orders.length})
        </CardTitle>
      </div>
    </CardHeader>
    <CardContent className={orders.length === 0 ? "pt-0" : "p-0"}>
      {orders.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No orders with an outstanding balance in this filter.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block print:block">
            <table className="w-full text-sm">
              <thead className="border-border bg-muted/40 border-y text-left">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Due
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-medium"
                  >
                    Total
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-medium"
                  >
                    Paid
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-medium"
                  >
                    Balance
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-medium print:hidden"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {orders.map((order) => {
                  const isCopied = copiedOrderId === order.id;

                  return (
                    <tr key={order.id}>
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                        <Link
                          to={`/orders/${order.id}`}
                          className="text-primary hover:underline"
                        >
                          {order.orderNo}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{order.customer.name}</div>
                        {order.customer.phone !== null && (
                          <div className="text-muted-foreground text-xs">
                            {order.customer.phone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {formatShortDate(order.dueOn)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                        {formatRupees(order.money.total)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                        {formatRupees(order.money.paid)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400">
                        {formatRupees(order.money.balance)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <OrderStatusBadge status={order.derivedStatus} />
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap print:hidden">
                        <div className="inline-flex items-center gap-1.5">
                          <Button asChild variant="outline" size="sm">
                            <Link to={`/orders/${order.id}`}>
                              <ExternalLinkIcon className="size-3.5" />
                              Open
                            </Link>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Copy WhatsApp summary for ${order.orderNo}`}
                            disabled={!isSettingsReady}
                            onClick={() => {
                              onCopyWhatsApp(order);
                            }}
                          >
                            {isCopied ? (
                              <CheckIcon className="size-3.5" />
                            ) : (
                              <CopyIcon className="size-3.5" />
                            )}
                            <span>{isCopied ? "Copied" : "WhatsApp"}</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-border divide-y md:hidden print:hidden">
            {orders.map((order) => {
              const isCopied = copiedOrderId === order.id;

              return (
                <div key={order.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/orders/${order.id}`}
                        className="text-primary font-semibold hover:underline"
                      >
                        {order.orderNo}
                      </Link>
                      <div className="text-sm font-medium">
                        {order.customer.name}
                      </div>
                      {order.customer.phone !== null && (
                        <div className="text-muted-foreground text-xs">
                          {order.customer.phone}
                        </div>
                      )}
                    </div>
                    <OrderStatusBadge status={order.derivedStatus} />
                  </div>

                  <div className="text-muted-foreground text-xs">
                    Due {formatShortDate(order.dueOn)}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-muted-foreground">Total</div>
                      <div className="font-medium tabular-nums">
                        {formatRupees(order.money.total)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Paid</div>
                      <div className="font-medium tabular-nums">
                        {formatRupees(order.money.paid)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Balance</div>
                      <div className="font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                        {formatRupees(order.money.balance)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/orders/${order.id}`}>
                        <ExternalLinkIcon className="size-3.5" />
                        Open order
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Copy WhatsApp summary for ${order.orderNo}`}
                      disabled={!isSettingsReady}
                      onClick={() => {
                        onCopyWhatsApp(order);
                      }}
                    >
                      {isCopied ? (
                        <CheckIcon className="size-3.5" />
                      ) : (
                        <CopyIcon className="size-3.5" />
                      )}
                      <span>{isCopied ? "Copied" : "Copy for WhatsApp"}</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </CardContent>
  </Card>
);

const resolveSelectedSeasonValue = (
  filterSeasonId: string,
  resolvedFilterSeasonId: number | "all" | undefined,
  seasonOptions: readonly { id: number; isActive: boolean }[]
): string => {
  if (filterSeasonId.length > 0) {
    return filterSeasonId;
  }

  if (resolvedFilterSeasonId !== undefined) {
    return String(resolvedFilterSeasonId);
  }

  const active = seasonOptions.find((s) => s.isActive);

  return active === undefined ? "all" : String(active.id);
};

export const ReportsPage = () => {
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);
  const [itemSort, setItemSort] = useState<ItemSortState>(DEFAULT_ITEM_SORT);

  const {
    copiedOrderId,
    fallback: copyFallback,
    isSettingsReady,
    settingsError,
    clearFallback,
    copyOrder,
  } = useWhatsAppCopy();

  const hasInvalidDateRange =
    filters.dueFrom.length > 0 &&
    filters.dueTo.length > 0 &&
    filters.dueFrom > filters.dueTo;

  const seasonsQuery = useQuery({
    queryKey: menuQueryKeys.seasons,
    queryFn: async () => {
      const res = await api.api.seasons.$get();

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load seasons"));
      }

      return await res.json();
    },
    select: (resData) => resData.seasons,
  });

  const reportsQuery = useQuery({
    queryKey: reportQueryKeys.summary(filters),
    enabled: !hasInvalidDateRange,
    queryFn: async () => {
      const res = await api.api.reports.$get({
        query: buildQueryParams(filters),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load reports"));
      }

      return await res.json();
    },
  });

  const { data } = reportsQuery;
  const seasonOptions = seasonsQuery.data ?? data?.seasons ?? [];

  const sortedItems = useMemo(
    () => (data === undefined ? [] : sortItemRows(data.byItem, itemSort)),
    [data, itemSort]
  );

  const handleToggleItemSort = (key: ItemSortKey) => {
    setItemSort((prev) => {
      if (prev.key === key) {
        return { key, dir: prev.dir === "asc" ? "desc" : "asc" };
      }

      return { key, dir: key === "name" ? "asc" : "desc" };
    });
  };

  const selectedSeasonValue = resolveSelectedSeasonValue(
    filters.seasonId,
    data?.filter.seasonId,
    seasonOptions
  );

  const isNonDefaultFilter =
    filters.seasonId.length > 0 ||
    filters.dueFrom.length > 0 ||
    filters.dueTo.length > 0;

  let queryErrorMessage: string | null = null;

  if (hasInvalidDateRange) {
    queryErrorMessage = "From date must be on or before to date.";
  } else if (reportsQuery.isError) {
    queryErrorMessage =
      reportsQuery.error instanceof Error
        ? reportsQuery.error.message
        : "Could not load reports";
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="text-muted-foreground text-sm">
            {data === undefined
              ? "Sales, payments, and outstanding balances."
              : getFilterDescription(data)}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="print:hidden"
          onClick={() => {
            window.print();
          }}
        >
          <PrinterIcon className="size-4" />
          Print
        </Button>
      </div>

      <Card className="print:hidden">
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="report-season">Season</Label>
            <NativeSelect
              id="report-season"
              value={selectedSeasonValue}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  seasonId: event.target.value,
                }));
              }}
            >
              <option value="all">All seasons</option>
              {seasonOptions.map((season) => (
                <option key={season.id} value={String(season.id)}>
                  {season.isActive ? `${season.name} (Active)` : season.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="report-due-from">Due from</Label>
            <Input
              id="report-due-from"
              type="date"
              value={filters.dueFrom}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  dueFrom: event.target.value,
                }));
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="report-due-to">Due to</Label>
            <Input
              id="report-due-to"
              type="date"
              value={filters.dueTo}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  dueTo: event.target.value,
                }));
              }}
            />
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={!isNonDefaultFilter}
            onClick={() => {
              setFilters(DEFAULT_FILTERS);
            }}
          >
            <RotateCcwIcon className="size-4" />
            Reset
          </Button>
        </CardContent>
      </Card>

      <ErrorBanner message={queryErrorMessage} />
      <ErrorBanner message={settingsError} />

      {reportsQuery.isLoading && data === undefined && (
        <p className="text-muted-foreground text-sm">Loading report…</p>
      )}

      {data !== undefined && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <SummaryCard
              label="Billed"
              value={formatRupees(data.summary.billed)}
              hint="Non-cancelled orders"
            />
            <SummaryCard
              label="Collected"
              value={formatRupees(data.summary.collected)}
              hint="Net payments received"
              tone={data.summary.collected > 0 ? "positive" : "default"}
            />
            <SummaryCard
              label="Outstanding"
              value={formatRupees(data.summary.outstanding)}
              hint={`${data.outstandingOrders.length} unpaid or partial`}
              tone={data.summary.outstanding > 0 ? "warning" : "default"}
            />
            <SummaryCard
              label="Overpaid"
              value={formatRupees(data.summary.overpaid)}
              hint="Excess paid by customers"
              tone={data.summary.overpaid > 0 ? "warning" : "default"}
            />
            <SummaryCard
              label="Payments on cancelled"
              value={formatRupees(data.summary.paymentsOnCancelled)}
              hint={`${data.cancelledWithPayments.length} with balance held`}
              tone={
                data.summary.paymentsOnCancelled === 0 ? "default" : "warning"
              }
            />
          </div>

          <Card className="py-4">
            <CardContent className="flex flex-wrap items-center gap-3 px-4 text-sm">
              <span className="font-medium">Orders ({data.counts.total}):</span>
              <span className="inline-flex items-center gap-1.5">
                <OrderStatusBadge status="confirmed" />
                <span className="font-medium tabular-nums">
                  {data.counts.confirmed}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <OrderStatusBadge status="packed" />
                <span className="font-medium tabular-nums">
                  {data.counts.packed}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <OrderStatusBadge status="completed" />
                <span className="font-medium tabular-nums">
                  {data.counts.completed}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <OrderStatusBadge status="cancelled" />
                <span className="font-medium tabular-nums">
                  {data.counts.cancelled}
                </span>
              </span>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
            <ItemBreakdownCard
              rows={sortedItems}
              summary={data.summary}
              sort={itemSort}
              onToggleSort={handleToggleItemSort}
            />
            <div className="min-w-0 space-y-6">
              <PaymentMethodCard
                rows={data.byPaymentMethod}
                collected={data.summary.collected}
              />
              <CancelledPaymentsCard
                orders={data.cancelledWithPayments}
                totalHeld={data.summary.paymentsOnCancelled}
              />
            </div>
          </div>

          <OutstandingOrdersCard
            orders={data.outstandingOrders}
            copiedOrderId={copiedOrderId}
            isSettingsReady={isSettingsReady}
            onCopyWhatsApp={(order) => {
              void copyOrder(order);
            }}
          />
        </>
      )}

      <WhatsAppFallbackDialog fallback={copyFallback} onClose={clearFallback} />
    </div>
  );
};
