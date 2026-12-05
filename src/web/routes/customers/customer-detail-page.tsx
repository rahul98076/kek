import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";

import {
  EgglessBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, customerQueryKeys, readApiError } from "@/lib/api";
import { formatDueSchedule, formatRupees } from "@/lib/format";
import { FULFILMENT_LABELS } from "@/lib/labels";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { CustomerDialog } from "./customer-dialog";

export const CustomerDetailPage = () => {
  const params = useParams();
  const customerId = Number(params.id);
  const [editOpen, setEditOpen] = useState(false);

  const detailQuery = useQuery({
    queryKey: customerQueryKeys.detail(customerId),
    enabled: Number.isInteger(customerId) && customerId > 0,
    queryFn: async () => {
      const res = await api.api.customers[":id"].$get({
        param: { id: String(customerId) },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load customer"));
      }

      return await res.json();
    },
  });

  if (!Number.isInteger(customerId) || customerId <= 0) {
    return <ErrorBanner message="Invalid customer ID" />;
  }

  if (detailQuery.isLoading) {
    return <p className="text-muted-foreground text-sm">Loading customer...</p>;
  }

  if (detailQuery.isError || detailQuery.data === undefined) {
    return (
      <div className="space-y-3">
        <ErrorBanner
          message={
            detailQuery.error instanceof Error
              ? detailQuery.error.message
              : "Customer not found"
          }
        />
        <Button asChild variant="outline">
          <Link to="/customers">
            <ArrowLeftIcon className="size-4" />
            Back to customers
          </Link>
        </Button>
      </div>
    );
  }

  const { customer, orders, totals } = detailQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/customers"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
          >
            <ArrowLeftIcon className="size-3.5" />
            Customers
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">
            {customer.name}
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setEditOpen(true);
            }}
          >
            <PencilIcon className="size-4" />
            Edit customer
          </Button>
          <Button asChild>
            <Link to={`/orders/new?customerId=${customer.id}`}>
              <PlusIcon className="size-4" />
              New order
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Contact details</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <div className="text-muted-foreground text-xs">Phone</div>
              <div>{customer.phone ?? "—"}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">
                Alternate phone
              </div>
              <div>{customer.altPhone ?? "—"}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-muted-foreground text-xs">Address</div>
              <div className="whitespace-pre-line">
                {customer.address ?? "—"}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-muted-foreground text-xs">Notes</div>
              <div className="whitespace-pre-line">{customer.notes ?? "—"}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Totals (active orders)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Orders</span>
              <span className="font-medium">
                {totals.activeOrderCount} active ({totals.orderCount} total)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Billed</span>
              <span className="font-medium tabular-nums">
                {formatRupees(totals.totalBilled)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Paid</span>
              <span className="font-medium tabular-nums">
                {formatRupees(totals.totalPaid)}
              </span>
            </div>
            <div className="border-border flex justify-between border-t pt-2">
              <span className="text-muted-foreground">Balance</span>
              <span className="font-semibold tabular-nums">
                {totals.totalBalance < 0
                  ? `Overpaid by ${formatRupees(Math.abs(totals.totalBalance))}`
                  : formatRupees(totals.totalBalance)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Orders</h2>

        {orders.length === 0 ? (
          <Card>
            <CardContent className="py-6 text-center text-sm">
              <span className="text-muted-foreground">
                No orders for this customer yet.
              </span>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {orders.map((order) => (
              <Link key={order.id} to={`/orders/${order.id}`} className="block">
                <Card className="hover:border-primary/40 transition-colors">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold">
                          {order.orderNo}
                        </span>
                        <OrderStatusBadge status={order.derivedStatus} />
                        <PaymentStatusBadge
                          status={order.money.paymentStatus}
                          isOverpaid={order.money.isOverpaid}
                        />
                        {order.hasEggless ? <EgglessBadge /> : null}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        Due{" "}
                        {formatDueSchedule(
                          order.dueOn,
                          order.dueTime,
                          order.dueSlot
                        )}{" "}
                        · {FULFILMENT_LABELS[order.fulfilment]} ·{" "}
                        {order.seasonName}
                      </div>
                      <div className="truncate text-sm">
                        {order.itemsSummary}
                      </div>
                    </div>

                    <div className="text-right text-sm">
                      <div className="font-semibold">
                        {formatRupees(order.money.total)}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        Paid {formatRupees(order.money.paid)} ·{" "}
                        {order.money.isOverpaid
                          ? `Overpaid ${formatRupees(order.money.overpaidBy)}`
                          : `Bal ${formatRupees(order.money.balance)}`}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {editOpen ? (
        <CustomerDialog open onOpenChange={setEditOpen} customer={customer} />
      ) : null}
    </div>
  );
};
