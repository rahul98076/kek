import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BanIcon,
  CheckCheckIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  PackageCheckIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { WhatsAppFallbackDialog } from "@/components/whatsapp-fallback-dialog";
import {
  api,
  customerQueryKeys,
  orderQueryKeys,
  prepQueryKeys,
  readApiError,
  readApiErrorDetails,
  reportQueryKeys,
  stockQueryKeys,
} from "@/lib/api";
import type {
  NegativeStockWarningItem,
  OrderDetail,
  OrderLine,
  OrderPayment,
} from "@/lib/api";
import {
  formatCompactDate,
  formatComponent,
  formatDueSchedule,
  formatRupees,
  formatShortDate,
  formatTimestamp,
} from "@/lib/format";
import {
  DELIVERY_FEE_MODE_LABELS,
  DELIVERY_PARTNER_LABELS,
  FULFILMENT_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/labels";
import { useWhatsAppCopy } from "@/lib/use-whatsapp-copy";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { formatLineWeightSummary } from "../../../shared/format";
import { canPerformOrderAction } from "../../../shared/stock-logic";
import {
  CancelOrderDialog,
  CompleteOrderDialog,
  DeleteOrderDialog,
  NegativeStockBanner,
} from "./order-action-dialogs";
import { PaymentDialog } from "./payment-dialog";
import { RepeatedLinesHint } from "./repeated-lines-hint";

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
        <span className="tabular-nums">
          {formatRupees(order.money.subtotal)}
        </span>
      </div>
      {order.money.discount > 0 ? (
        <div className="flex justify-between">
          <span className="text-muted-foreground">Discount</span>
          <span className="tabular-nums">
            -{formatRupees(order.money.discount)}
          </span>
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
          <span className="tabular-nums">
            {order.deliveryFeeMode === "on_bill"
              ? formatRupees(order.money.deliveryFeeInTotal)
              : `${formatRupees(order.deliveryFee)} (not in total)`}
          </span>
        </div>
      ) : null}
      <div className="border-border flex justify-between border-t pt-2 font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{formatRupees(order.money.total)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Paid</span>
        <span className="tabular-nums">{formatRupees(order.money.paid)}</span>
      </div>
      <div className="border-border flex justify-between border-t pt-2 font-semibold">
        <span>Balance</span>
        <span className="tabular-nums">
          {order.money.isOverpaid
            ? `Overpaid by ${formatRupees(order.money.overpaidBy)}`
            : formatRupees(order.money.balance)}
        </span>
      </div>
    </CardContent>
  </Card>
);

interface OrderItemsCardProps {
  order: OrderDetail;
  canTogglePack: boolean;
  isPackingBusy: boolean;
  onToggleLinePack: (line: OrderLine) => void;
  onPackAll: () => void;
}

const OrderItemsCard = ({
  order,
  canTogglePack,
  isPackingBusy,
  onToggleLinePack,
  onPackAll,
}: OrderItemsCardProps) => {
  const packedCount = order.lines.filter(
    (line) => line.packedAt !== null
  ).length;

  const hasUnpacked = packedCount < order.lines.length;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Items</CardTitle>
          <span className="text-muted-foreground text-xs">
            {packedCount} / {order.lines.length} packed
          </span>
        </div>
        {canTogglePack && hasUnpacked ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPackingBusy}
            onClick={onPackAll}
          >
            <PackageCheckIcon className="size-4" />
            Pack all
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        <RepeatedLinesHint lines={order.lines} />
        <div className="divide-border divide-y">
          {order.lines.map((line) => {
            const isPacked = line.packedAt !== null;

            const weightSummary = formatLineWeightSummary({
              quantity: line.quantity,
              isBox: line.isBox,
              isCustomBox: line.isCustomBox,
              components: line.components.map((component) => ({
                quantityPerUnit: component.quantityPerUnit,
                unit: component.stockItemUnit,
                group: component.stockItemGroup,
              })),
            });

            return (
              <div
                key={line.id}
                className="space-y-1.5 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {canTogglePack ? (
                      <label
                        htmlFor={`pack-line-${line.id}`}
                        className="mt-0.5 flex cursor-pointer items-center"
                      >
                        <Checkbox
                          id={`pack-line-${line.id}`}
                          checked={isPacked}
                          disabled={isPackingBusy}
                          aria-label={
                            isPacked
                              ? `Unpack ${line.nameSnapshot}`
                              : `Pack ${line.nameSnapshot}`
                          }
                          onCheckedChange={() => {
                            onToggleLinePack(line);
                          }}
                        />
                      </label>
                    ) : null}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-medium">
                        <span>
                          {line.quantity} × {line.nameSnapshot}
                        </span>
                        {isPacked ? (
                          <Badge
                            variant="outline"
                            className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                          >
                            Packed
                          </Badge>
                        ) : null}
                        {line.isEggless ? <EgglessBadge /> : null}
                        {line.isCustomBox ? (
                          <Badge variant="secondary">Custom box</Badge>
                        ) : null}
                        {line.variantId === null && !line.isCustomBox ? (
                          <Badge variant="outline">Custom item</Badge>
                        ) : null}
                      </div>
                      <div className="text-muted-foreground text-xs tabular-nums">
                        {weightSummary === null ? "" : `${weightSummary} · `}
                        {formatRupees(line.unitPrice)} each
                        {line.packedAt === null
                          ? ""
                          : ` · Packed ${formatTimestamp(line.packedAt)}`}
                      </div>
                    </div>
                  </div>
                  <div className="font-semibold tabular-nums">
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
                ) : (
                  <p className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-200">
                    <AlertTriangleIcon className="size-3.5 shrink-0" />
                    <span>
                      Not counted in Prep. Edit the order to link a stock item.
                    </span>
                  </p>
                )}

                {hasText(line.notes) ? (
                  <p className="text-muted-foreground text-xs">
                    Note: {line.notes}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};

class ApiConflictError extends Error {
  readonly code: string | null;

  constructor(message: string, code: string | null) {
    super(message);
    this.name = "ApiConflictError";
    this.code = code;
  }
}

interface OrderHeaderActionsProps {
  order: OrderDetail;
  hasUnpacked: boolean;
  isBusy: boolean;
  canCopyWhatsApp: boolean;
  copied: boolean;
  whatsappUrl: string | null;
  onCopyWhatsApp: () => void;
  onPackAll: () => void;
  onOpenComplete: () => void;
  onReopen: () => void;
  onRestore: () => void;
  onOpenCancel: () => void;
  onOpenDelete: () => void;
}

const OrderHeaderActions = ({
  order,
  hasUnpacked,
  isBusy,
  canCopyWhatsApp,
  copied,
  whatsappUrl,
  onCopyWhatsApp,
  onPackAll,
  onOpenComplete,
  onReopen,
  onRestore,
  onOpenCancel,
  onOpenDelete,
}: OrderHeaderActionsProps) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const canPack = canPerformOrderAction(order.derivedStatus, "pack_line");
  const canComplete = canPerformOrderAction(order.derivedStatus, "complete");
  const canReopen = canPerformOrderAction(order.derivedStatus, "reopen");
  const canCancel = canPerformOrderAction(order.derivedStatus, "cancel");
  const canRestore = canPerformOrderAction(order.derivedStatus, "restore");

  return (
    <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
      <div className="flex flex-wrap gap-2">
        {canPack && hasUnpacked ? (
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={onPackAll}
          >
            <PackageCheckIcon className="size-4" />
            Pack all
          </Button>
        ) : null}

        {canComplete ? (
          <Button type="button" disabled={isBusy} onClick={onOpenComplete}>
            <CheckCircle2Icon className="size-4" />
            Mark completed
          </Button>
        ) : null}

        <Button asChild variant="outline">
          <Link to={`/orders/${order.id}/edit`}>
            <PencilIcon className="size-4" />
            Edit
          </Link>
        </Button>

        <Button
          type="button"
          variant="outline"
          disabled={!canCopyWhatsApp}
          onClick={onCopyWhatsApp}
        >
          {copied ? (
            <>
              <CheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <CopyIcon className="size-4" />
              Copy for WhatsApp
            </>
          )}
        </Button>

        <DialogTrigger asChild>
          <Button type="button" variant="outline" className="md:hidden">
            <MoreHorizontalIcon className="size-4" />
            More
          </Button>
        </DialogTrigger>

        <div className="hidden md:contents">
          {whatsappUrl === null ? null : (
            <Button asChild variant="outline">
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon className="size-4" />
                Open in WhatsApp
              </a>
            </Button>
          )}

          <Button asChild variant="outline">
            <Link to={`/print/slips?ids=${order.id}`}>
              <PrinterIcon className="size-4" />
              Print slip
            </Link>
          </Button>

          {canReopen ? (
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={onReopen}
            >
              <CheckCheckIcon className="size-4" />
              Reopen
            </Button>
          ) : null}

          {canRestore ? (
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={onRestore}
            >
              <RotateCcwIcon className="size-4" />
              Restore
            </Button>
          ) : null}

          {canCancel ? (
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={onOpenCancel}
            >
              <BanIcon className="size-4" />
              Cancel order
            </Button>
          ) : null}

          <Button
            type="button"
            variant="destructive"
            disabled={isBusy}
            onClick={onOpenDelete}
          >
            <Trash2Icon className="size-4" />
            Delete
          </Button>
        </div>
      </div>

      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>More actions</DialogTitle>
          <DialogDescription>{order.orderNo}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {whatsappUrl === null ? null : (
            <Button
              asChild
              variant="outline"
              className="justify-start"
              onClick={() => {
                setMoreOpen(false);
              }}
            >
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon className="size-4" />
                Open in WhatsApp
              </a>
            </Button>
          )}

          <Button
            asChild
            variant="outline"
            className="justify-start"
            onClick={() => {
              setMoreOpen(false);
            }}
          >
            <Link to={`/print/slips?ids=${order.id}`}>
              <PrinterIcon className="size-4" />
              Print slip
            </Link>
          </Button>

          {canReopen ? (
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              disabled={isBusy}
              onClick={() => {
                setMoreOpen(false);
                onReopen();
              }}
            >
              <CheckCheckIcon className="size-4" />
              Reopen
            </Button>
          ) : null}

          {canRestore ? (
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              disabled={isBusy}
              onClick={() => {
                setMoreOpen(false);
                onRestore();
              }}
            >
              <RotateCcwIcon className="size-4" />
              Restore
            </Button>
          ) : null}

          {canCancel ? (
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              disabled={isBusy}
              onClick={() => {
                setMoreOpen(false);
                onOpenCancel();
              }}
            >
              <BanIcon className="size-4" />
              Cancel order
            </Button>
          ) : null}

          <Button
            type="button"
            variant="destructive"
            className="justify-start"
            disabled={isBusy}
            onClick={() => {
              setMoreOpen(false);
              onOpenDelete();
            }}
          >
            <Trash2Icon className="size-4" />
            Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export const OrderDetailPage = () => {
  const params = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const orderId = Number(params.id);

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);

  const [editingPayment, setEditingPayment] = useState<OrderPayment | null>(
    null
  );

  const [completeDialogOpen, setCompleteDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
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
    getWhatsAppUrl,
  } = useWhatsAppCopy();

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
      queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
    ]);
  };

  const handleMutationError = (err: Error, fallback: string) => {
    if (err instanceof ApiConflictError && err.code === "conflict") {
      setActionError(
        "This order was changed on another device. Reloading latest version."
      );
      void invalidateRelated();

      return;
    }

    setActionError(err.message || fallback);
  };

  const toggleLinePackMutation = useMutation({
    mutationFn: async ({
      lineId,
      pack,
      updatedAt,
    }: {
      lineId: number;
      pack: boolean;
      updatedAt: number;
    }): Promise<NegativeStockWarningItem[]> => {
      if (pack) {
        const res = await api.api.orders[":id"].lines[":lineId"].pack.$post({
          param: { id: String(orderId), lineId: String(lineId) },
          json: { updatedAt },
        });

        if (!res.ok) {
          const details = await readApiErrorDetails(res, "Could not pack line");

          throw new ApiConflictError(details.message, details.code);
        }

        const data = await res.json();

        return data.negativeStock;
      }

      const res = await api.api.orders[":id"].lines[":lineId"].unpack.$post({
        param: { id: String(orderId), lineId: String(lineId) },
        json: { updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(res, "Could not unpack line");

        throw new ApiConflictError(details.message, details.code);
      }

      const data = await res.json();

      return data.negativeStock;
    },
    onSuccess: async (warnings) => {
      setActionError(null);
      setNegativeWarnings(warnings);
      await invalidateRelated();
    },
    onError: (err) => {
      handleMutationError(
        err instanceof Error ? err : new Error("Could not update packing"),
        "Could not update packing"
      );
    },
  });

  const packAllMutation = useMutation({
    mutationFn: async (updatedAt: number) => {
      const res = await api.api.orders[":id"]["pack-all"].$post({
        param: { id: String(orderId) },
        json: { updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not pack all lines"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async (data) => {
      setActionError(null);
      setNegativeWarnings(data.negativeStock);
      await invalidateRelated();
    },
    onError: (err) => {
      handleMutationError(
        err instanceof Error ? err : new Error("Could not pack all lines"),
        "Could not pack all lines"
      );
    },
  });

  const completeMutation = useMutation({
    mutationFn: async ({
      updatedAt,
      packRemaining,
    }: {
      updatedAt: number;
      packRemaining: boolean;
    }) => {
      const res = await api.api.orders[":id"].complete.$post({
        param: { id: String(orderId) },
        json: { updatedAt, packRemaining },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not complete order"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async (data) => {
      setActionError(null);
      setCompleteDialogOpen(false);
      setNegativeWarnings(data.negativeStock);
      await invalidateRelated();
    },
    onError: (err) => {
      setCompleteDialogOpen(false);
      handleMutationError(
        err instanceof Error ? err : new Error("Could not complete order"),
        "Could not complete order"
      );
    },
  });

  const reopenMutation = useMutation({
    mutationFn: async (updatedAt: number) => {
      const res = await api.api.orders[":id"].reopen.$post({
        param: { id: String(orderId) },
        json: { updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not reopen order"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async () => {
      setActionError(null);
      await invalidateRelated();
    },
    onError: (err) => {
      handleMutationError(
        err instanceof Error ? err : new Error("Could not reopen order"),
        "Could not reopen order"
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async ({
      updatedAt,
      returnStock,
    }: {
      updatedAt: number;
      returnStock?: boolean;
    }) => {
      const res = await api.api.orders[":id"].cancel.$post({
        param: { id: String(orderId) },
        json: { updatedAt, returnStock },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not cancel order"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async () => {
      setActionError(null);
      setCancelDialogOpen(false);
      setNegativeWarnings([]);
      await invalidateRelated();
    },
    onError: (err) => {
      setCancelDialogOpen(false);
      handleMutationError(
        err instanceof Error ? err : new Error("Could not cancel order"),
        "Could not cancel order"
      );
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (updatedAt: number) => {
      const res = await api.api.orders[":id"].restore.$post({
        param: { id: String(orderId) },
        json: { updatedAt },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not restore order"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async () => {
      setActionError(null);
      await invalidateRelated();
    },
    onError: (err) => {
      handleMutationError(
        err instanceof Error ? err : new Error("Could not restore order"),
        "Could not restore order"
      );
    },
  });

  const deleteOrderMutation = useMutation({
    mutationFn: async ({
      updatedAt,
      returnStock,
    }: {
      updatedAt: number;
      returnStock?: boolean;
    }) => {
      const res = await api.api.orders[":id"].$delete({
        param: { id: String(orderId) },
        query:
          returnStock === undefined
            ? { updatedAt: String(updatedAt) }
            : {
                updatedAt: String(updatedAt),
                returnStock: returnStock ? "true" : "false",
              },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not delete order"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async () => {
      await invalidateRelated();
      void navigate("/orders", { replace: true });
    },
    onError: (err) => {
      setDeleteDialogOpen(false);
      handleMutationError(
        err instanceof Error ? err : new Error("Could not delete order"),
        "Could not delete order"
      );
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
        const details = await readApiErrorDetails(
          res,
          "Could not delete payment"
        );

        throw new ApiConflictError(details.message, details.code);
      }

      return await res.json();
    },
    onSuccess: async () => {
      setActionError(null);
      await invalidateRelated();
    },
    onError: (err) => {
      handleMutationError(
        err instanceof Error ? err : new Error("Could not delete payment"),
        "Could not delete payment"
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
  const packedLines = order.lines.filter((line) => line.packedAt !== null);
  const unpackedLines = order.lines.filter((line) => line.packedAt === null);
  const canPack = canPerformOrderAction(order.derivedStatus, "pack_line");
  const whatsappUrl = getWhatsAppUrl(order);

  const isAnyActionPending =
    toggleLinePackMutation.isPending ||
    packAllMutation.isPending ||
    completeMutation.isPending ||
    reopenMutation.isPending ||
    cancelMutation.isPending ||
    restoreMutation.isPending ||
    deleteOrderMutation.isPending;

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

        <OrderHeaderActions
          order={order}
          hasUnpacked={unpackedLines.length > 0}
          isBusy={isAnyActionPending}
          canCopyWhatsApp={isSettingsReady}
          copied={copiedOrderId === order.id}
          whatsappUrl={whatsappUrl}
          onCopyWhatsApp={() => {
            void copyOrder(order);
          }}
          onPackAll={() => {
            packAllMutation.mutate(order.updatedAt);
          }}
          onOpenComplete={() => {
            setCompleteDialogOpen(true);
          }}
          onReopen={() => {
            reopenMutation.mutate(order.updatedAt);
          }}
          onRestore={() => {
            restoreMutation.mutate(order.updatedAt);
          }}
          onOpenCancel={() => {
            setCancelDialogOpen(true);
          }}
          onOpenDelete={() => {
            setDeleteDialogOpen(true);
          }}
        />
      </div>

      <ErrorBanner message={actionError} />
      <ErrorBanner message={settingsError} />

      <NegativeStockBanner
        warnings={negativeWarnings}
        onDismiss={() => {
          setNegativeWarnings([]);
        }}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <OrderScheduleCard order={order} />
        <OrderMoneyCard order={order} />
      </div>

      <OrderItemsCard
        order={order}
        canTogglePack={canPack}
        isPackingBusy={isAnyActionPending}
        onToggleLinePack={(line) => {
          toggleLinePackMutation.mutate({
            lineId: line.id,
            pack: line.packedAt === null,
            updatedAt: order.updatedAt,
          });
        }}
        onPackAll={() => {
          packAllMutation.mutate(order.updatedAt);
        }}
      />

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

      {completeDialogOpen ? (
        <CompleteOrderDialog
          open
          onOpenChange={setCompleteDialogOpen}
          orderNo={order.orderNo}
          unpackedLines={unpackedLines}
          isPending={completeMutation.isPending}
          onConfirm={(packRemaining) => {
            completeMutation.mutate({
              updatedAt: order.updatedAt,
              packRemaining,
            });
          }}
        />
      ) : null}

      {cancelDialogOpen ? (
        <CancelOrderDialog
          open
          onOpenChange={setCancelDialogOpen}
          orderNo={order.orderNo}
          packedLines={packedLines}
          isPending={cancelMutation.isPending}
          onConfirm={(returnStock) => {
            cancelMutation.mutate({
              updatedAt: order.updatedAt,
              returnStock,
            });
          }}
        />
      ) : null}

      {deleteDialogOpen ? (
        <DeleteOrderDialog
          open
          onOpenChange={setDeleteDialogOpen}
          orderNo={order.orderNo}
          packedLines={packedLines}
          isPending={deleteOrderMutation.isPending}
          onConfirm={(returnStock) => {
            deleteOrderMutation.mutate({
              updatedAt: order.updatedAt,
              returnStock,
            });
          }}
        />
      ) : null}

      <WhatsAppFallbackDialog fallback={copyFallback} onClose={clearFallback} />
    </div>
  );
};
