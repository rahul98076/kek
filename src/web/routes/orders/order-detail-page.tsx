import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  BanIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import {
  EgglessBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  api,
  customerQueryKeys,
  orderQueryKeys,
  readApiError,
} from "@/lib/api";
import type { OrderDetail, OrderPayment } from "@/lib/api";
import {
  formatCompactDate,
  formatComponent,
  formatDueSchedule,
  formatRupees,
  formatShortDate,
} from "@/lib/format";
import {
  DELIVERY_FEE_MODE_LABELS,
  DELIVERY_PARTNER_LABELS,
  FULFILMENT_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/labels";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { PaymentDialog } from "./payment-dialog";

const hasText = (value: string | null): value is string =>
  value !== null && value.length > 0;

const OrderScheduleCard = ({ order }: { order: OrderDetail }) => (
  <Card className="md:col-span-2">
    <CardHeader>
      <CardTitle className="text-base">Customer &amp; schedule</CardTitle>
    </CardHeader>
    <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      <div>
        <div className="text-muted-foreground text-xs">Customer</div>
        <Link
          to={`/customers/${order.customerId}`}
          className="text-primary font-medium hover:underline"
        >
          {order.customer.name}
        </Link>
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Phone</div>
        <div className="font-mono text-xs">
          {order.customer.phone ?? "—"}
          {hasText(order.customer.altPhone)
            ? ` / ${order.customer.altPhone}`
            : ""}
        </div>
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Due</div>
        <div>
          {formatDueSchedule(order.dueOn, order.dueTime, order.dueSlot)}
        </div>
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Fulfilment</div>
        <div>
          {FULFILMENT_LABELS[order.fulfilment]}
          {order.deliveryPartner === null
            ? ""
            : ` · ${DELIVERY_PARTNER_LABELS[order.deliveryPartner]}`}
        </div>
      </div>
      {order.fulfilment === "delivery" ? (
        <>
          <div className="sm:col-span-2">
            <div className="text-muted-foreground text-xs">
              Delivery address
            </div>
            <div className="whitespace-pre-line">
              {order.deliveryAddress ?? "—"}
            </div>
          </div>
          {order.deliveryFee === null ? null : (
            <div className="sm:col-span-2">
              <div className="text-muted-foreground text-xs">Delivery fee</div>
              <div>
                {formatRupees(order.deliveryFee)}
                {order.deliveryFeeMode === null
                  ? ""
                  : ` (${DELIVERY_FEE_MODE_LABELS[order.deliveryFeeMode]})`}
              </div>
            </div>
          )}
        </>
      ) : null}
      {hasText(order.specialRequests) ? (
        <div className="sm:col-span-2">
          <div className="text-muted-foreground text-xs">Special requests</div>
          <div className="whitespace-pre-line">{order.specialRequests}</div>
        </div>
      ) : null}
      {hasText(order.remarks) ? (
        <div className="sm:col-span-2">
          <div className="text-muted-foreground text-xs">Remarks</div>
          <div className="whitespace-pre-line">{order.remarks}</div>
        </div>
      ) : null}
    </CardContent>
  </Card>
);

const OrderMoneyCard = ({ order }: { order: OrderDetail }) => (
  <Card>
    <CardHeader>
      <CardTitle className="text-base">Money</CardTitle>
    </CardHeader>
    <CardContent className="space-y-2 text-sm">
      <div className="flex justify-between">
        <span className="text-muted-foreground">Subtotal</span>
        <span>{formatRupees(order.money.subtotal)}</span>
      </div>
      {order.money.discount > 0 ? (
        <div className="flex justify-between">
          <span className="text-muted-foreground">Discount</span>
          <span>-{formatRupees(order.money.discount)}</span>
        </div>
      ) : null}
      {order.deliveryFee !== null && order.deliveryFee > 0 ? (
        <div className="flex justify-between">
          <span className="text-muted-foreground">
            Delivery{" "}
            {order.deliveryFeeMode === "paid_to_rider"
              ? "(rider)"
              : "(on bill)"}
          </span>
          <span>
            {order.deliveryFeeMode === "on_bill"
              ? formatRupees(order.money.deliveryFeeInTotal)
              : `${formatRupees(order.deliveryFee)} (not in total)`}
          </span>
        </div>
      ) : null}
      <div className="border-border flex justify-between border-t pt-2 font-semibold">
        <span>Total</span>
        <span>{formatRupees(order.money.total)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Paid</span>
        <span>{formatRupees(order.money.paid)}</span>
      </div>
      <div className="border-border flex justify-between border-t pt-2 font-semibold">
        <span>Balance</span>
        <span>
          {order.money.isOverpaid
            ? `Overpaid by ${formatRupees(order.money.overpaidBy)}`
            : formatRupees(order.money.balance)}
        </span>
      </div>
    </CardContent>
  </Card>
);

export const OrderDetailPage = () => {
  const params = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const orderId = Number(params.id);

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);

  const [editingPayment, setEditingPayment] = useState<OrderPayment | null>(
    null
  );

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const orderQuery = useQuery({
    queryKey: orderQueryKeys.detail(orderId),
    enabled: Number.isInteger(orderId) && orderId > 0,
    queryFn: async () => {
      const res = await api.api.orders[":id"].$get({
        param: { id: String(orderId) },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load order"));
      }

      const data = await res.json();

      return data.order;
    },
  });

  const invalidateRelated = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
    ]);
  };

  const statusMutation = useMutation({
    mutationFn: async (action: "cancel" | "restore") => {
      const res =
        action === "cancel"
          ? await api.api.orders[":id"].cancel.$post({
              param: { id: String(orderId) },
            })
          : await api.api.orders[":id"].restore.$post({
              param: { id: String(orderId) },
            });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not update order"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      setActionError(null);
      await invalidateRelated();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not update order"
      );
    },
  });

  const deleteOrderMutation = useMutation({
    mutationFn: async () => {
      const res = await api.api.orders[":id"].$delete({
        param: { id: String(orderId) },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not delete order"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      await invalidateRelated();
      void navigate("/orders", { replace: true });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not delete order"
      );
      setDeleteDialogOpen(false);
    },
  });

  const deletePaymentMutation = useMutation({
    mutationFn: async ({
      paymentId,
      orderUpdatedAt,
    }: {
      paymentId: number;
      orderUpdatedAt: number;
    }) => {
      const res = await api.api.orders[":id"].payments[":paymentId"].$delete({
        param: { id: String(orderId), paymentId: String(paymentId) },
        query: { orderUpdatedAt: String(orderUpdatedAt) },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not delete payment"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      setActionError(null);
      await invalidateRelated();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not delete payment"
      );
    },
  });

  if (!Number.isInteger(orderId) || orderId <= 0) {
    return <ErrorBanner message="Invalid order ID" />;
  }

  if (orderQuery.isLoading) {
    return <p className="text-muted-foreground text-sm">Loading order...</p>;
  }

  if (orderQuery.isError || orderQuery.data === undefined) {
    return (
      <div className="space-y-3">
        <ErrorBanner
          message={
            orderQuery.error instanceof Error
              ? orderQuery.error.message
              : "Order not found"
          }
        />
        <Button asChild variant="outline">
          <Link to="/orders">
            <ArrowLeftIcon className="size-4" />
            Back to orders
          </Link>
        </Button>
      </div>
    );
  }

  const order = orderQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/orders"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
          >
            <ArrowLeftIcon className="size-3.5" />
            Orders
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {order.orderNo}
            </h1>
            <OrderStatusBadge status={order.derivedStatus} />
            <PaymentStatusBadge
              status={order.money.paymentStatus}
              isOverpaid={order.money.isOverpaid}
            />
            {order.hasEggless ? <EgglessBadge /> : null}
          </div>
          <p className="text-muted-foreground text-sm">
            {order.seasonName} · Placed {formatShortDate(order.placedOn)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to={`/orders/${order.id}/edit`}>
              <PencilIcon className="size-4" />
              Edit
            </Link>
          </Button>
          {order.status === "cancelled" ? (
            <Button
              type="button"
              variant="outline"
              disabled={statusMutation.isPending}
              onClick={() => {
                statusMutation.mutate("restore");
              }}
            >
              <RotateCcwIcon className="size-4" />
              Restore
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={statusMutation.isPending}
              onClick={() => {
                statusMutation.mutate("cancel");
              }}
            >
              <BanIcon className="size-4" />
              Cancel order
            </Button>
          )}
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setDeleteDialogOpen(true);
            }}
          >
            <Trash2Icon className="size-4" />
            Delete
          </Button>
        </div>
      </div>

      <ErrorBanner message={actionError} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <OrderScheduleCard order={order} />
        <OrderMoneyCard order={order} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Items</CardTitle>
        </CardHeader>
        <CardContent className="divide-border divide-y">
          {order.lines.map((line) => (
            <div
              key={line.id}
              className="space-y-1.5 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <span>
                      {line.quantity} × {line.nameSnapshot}
                    </span>
                    {line.isEggless ? <EgglessBadge /> : null}
                    {line.isCustomBox ? (
                      <Badge variant="secondary">Custom box</Badge>
                    ) : null}
                    {line.variantId === null && !line.isCustomBox ? (
                      <Badge variant="outline">Custom item</Badge>
                    ) : null}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {formatRupees(line.unitPrice)} each
                  </div>
                </div>
                <div className="font-semibold">
                  {formatRupees(line.quantity * line.unitPrice)}
                </div>
              </div>

              {line.components.length > 0 ? (
                <div className="text-muted-foreground flex flex-wrap gap-1.5 text-xs">
                  {line.components.map((component) => (
                    <span
                      key={component.stockItemId}
                      className="bg-muted rounded px-2 py-0.5"
                    >
                      {formatComponent(
                        component.quantityPerUnit,
                        component.stockItemUnit,
                        component.stockItemName
                      )}
                    </span>
                  ))}
                </div>
              ) : null}

              {hasText(line.notes) ? (
                <p className="text-muted-foreground text-xs">
                  Note: {line.notes}
                </p>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Payments</CardTitle>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditingPayment(null);
              setPaymentDialogOpen(true);
            }}
          >
            <PlusIcon className="size-4" />
            Add payment
          </Button>
        </CardHeader>
        <CardContent>
          {order.payments.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No payments recorded yet.
            </p>
          ) : (
            <div className="divide-border divide-y">
              {order.payments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="font-medium">
                      {formatRupees(payment.amount)}{" "}
                      <span className="text-muted-foreground font-normal">
                        · {PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
                        {formatCompactDate(payment.paidOn)}
                      </span>
                    </div>
                    {hasText(payment.note) ? (
                      <div className="text-muted-foreground text-xs">
                        {payment.note}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Edit payment"
                      onClick={() => {
                        setEditingPayment(payment);
                        setPaymentDialogOpen(true);
                      }}
                    >
                      <PencilIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Delete payment"
                      disabled={deletePaymentMutation.isPending}
                      onClick={() => {
                        deletePaymentMutation.mutate({
                          paymentId: payment.id,
                          orderUpdatedAt: order.updatedAt,
                        });
                      }}
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {paymentDialogOpen ? (
        <PaymentDialog
          open
          onOpenChange={setPaymentDialogOpen}
          orderId={order.id}
          orderNo={order.orderNo}
          defaultBalance={order.money.balance}
          payment={editingPayment}
          orderUpdatedAt={order.updatedAt}
          onConflict={() => {
            setActionError(
              "This order was changed on another device. Reloading latest version."
            );
            void invalidateRelated();
          }}
        />
      ) : null}

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete order {order.orderNo}?</DialogTitle>
            <DialogDescription>
              This permanently removes the order and its payments. The order
              number will not be reused. Use Cancel instead if you want to keep
              history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeleteDialogOpen(false);
              }}
            >
              Keep order
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteOrderMutation.isPending}
              onClick={() => {
                deleteOrderMutation.mutate();
              }}
            >
              {deleteOrderMutation.isPending ? "Deleting..." : "Delete order"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
