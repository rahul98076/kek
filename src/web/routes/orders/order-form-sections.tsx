import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckIcon,
  PencilIcon,
  PercentIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type * as React from "react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  api,
  customerQueryKeys,
  orderQueryKeys,
  readApiErrorDetails,
  reportQueryKeys,
} from "@/lib/api";
import type { OrderDetail, OrderPayment } from "@/lib/api";
import { formatCompactDate, formatRupees } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import { PAYMENT_METHODS } from "../../../shared/domain";
import type { DeliveryFeeMode, FulfilmentType } from "../../../shared/domain";
import { isValidIsoDate } from "../../../shared/menu";
import type { OrderMoneySummary } from "../../../shared/money";
import { todayInKolkata } from "../../../shared/order-logic";
import { nextDraftKey } from "./order-form-types";
import type { DraftPayment } from "./order-form-types";
import { PaymentDialog } from "./payment-dialog";

interface DraftPaymentRowProps {
  payment: DraftPayment;
  onUpdate: (next: DraftPayment) => void;
  onRemove: () => void;
}

const validateSingleDraftPayment = (payment: DraftPayment): string | null => {
  const trimmedAmount = payment.amount.trim();

  if (trimmedAmount.length === 0) {
    return "Enter a non-zero whole number of rupees";
  }

  const parsed = Number(trimmedAmount);

  if (!Number.isInteger(parsed) || parsed === 0) {
    return "Amount must be a non-zero whole number of rupees";
  }

  if (!isValidIsoDate(payment.paidOn)) {
    return "Choose a valid payment date";
  }

  const validMethod = PAYMENT_METHODS.some((item) => item === payment.method);

  if (!validMethod) {
    return "Choose a valid payment method";
  }

  return null;
};

const DraftPaymentRow = ({
  payment,
  onUpdate,
  onRemove,
}: DraftPaymentRowProps) => {
  const [rowError, setRowError] = useState<string | null>(null);

  const handleConfirm = () => {
    const error = validateSingleDraftPayment(payment);

    if (error !== null) {
      setRowError(error);

      return;
    }

    setRowError(null);
    onUpdate({
      ...payment,
      amount: String(Number(payment.amount.trim())),
      confirmed: true,
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      handleConfirm();
    }
  };

  if (payment.confirmed) {
    const parsedAmount = Number(payment.amount);
    const trimmedNote = payment.note.trim();

    return (
      <div
        id={`draft-payment-${payment.key}`}
        className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
      >
        <div>
          <div className="font-medium">
            {formatRupees(parsedAmount)}{" "}
            <span className="text-muted-foreground font-normal">
              · {PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
              {formatCompactDate(payment.paidOn)}
            </span>
          </div>
          {trimmedNote.length > 0 ? (
            <div className="text-muted-foreground text-xs">{trimmedNote}</div>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Edit advance payment"
            onClick={() => {
              setRowError(null);
              onUpdate({ ...payment, confirmed: false });
            }}
          >
            <PencilIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Remove payment"
            onClick={onRemove}
          >
            <Trash2Icon className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      id={`draft-payment-${payment.key}`}
      className="border-border space-y-2.5 rounded-lg border p-3"
    >
      <ErrorBanner message={rowError} />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor={`${payment.key}-amount`} className="text-xs">
            Amount (Rs.)
          </Label>
          <Input
            id={`${payment.key}-amount`}
            type="number"
            step={1}
            value={payment.amount}
            onKeyDown={handleKeyDown}
            onChange={(event) => {
              setRowError(null);
              onUpdate({ ...payment, amount: event.target.value });
            }}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${payment.key}-date`} className="text-xs">
            Paid on
          </Label>
          <Input
            id={`${payment.key}-date`}
            type="date"
            value={payment.paidOn}
            onKeyDown={handleKeyDown}
            onChange={(event) => {
              setRowError(null);
              onUpdate({ ...payment, paidOn: event.target.value });
            }}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${payment.key}-method`} className="text-xs">
            Method
          </Label>
          <NativeSelect
            id={`${payment.key}-method`}
            value={payment.method}
            onKeyDown={handleKeyDown}
            onChange={(event) => {
              const found = PAYMENT_METHODS.find(
                (method) => method === event.target.value
              );

              if (found !== undefined) {
                setRowError(null);
                onUpdate({ ...payment, method: found });
              }
            }}
          >
            {PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {PAYMENT_METHOD_LABELS[method]}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${payment.key}-note`} className="text-xs">
            Note
          </Label>
          <Input
            id={`${payment.key}-note`}
            value={payment.note}
            onKeyDown={handleKeyDown}
            onChange={(event) => {
              onUpdate({ ...payment, note: event.target.value });
            }}
            placeholder="Optional"
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Remove payment"
          onClick={onRemove}
        >
          <Trash2Icon className="size-4" />
          Remove
        </Button>
        <Button type="button" size="sm" onClick={handleConfirm}>
          <CheckIcon className="size-4" />
          OK
        </Button>
      </div>
    </div>
  );
};

interface OrderPaymentsSectionProps {
  existingOrder: OrderDetail | null;
  loadedUpdatedAt: number | null;
  editPayments: readonly OrderPayment[];
  draftPayments: readonly DraftPayment[];
  liveBalance: number;
  onChangeDraftPayments: (next: DraftPayment[]) => void;
  onOrderPaymentsUpdated: (updatedOrder: OrderDetail) => void;
  onConflict: () => void;
}

export const OrderPaymentsSection = ({
  existingOrder,
  loadedUpdatedAt,
  editPayments,
  draftPayments,
  liveBalance,
  onChangeDraftPayments,
  onOrderPaymentsUpdated,
  onConflict,
}: OrderPaymentsSectionProps) => {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);

  const [editingPayment, setEditingPayment] = useState<OrderPayment | null>(
    null
  );

  const [paymentError, setPaymentError] = useState<string | null>(null);

  const deletePaymentMutation = useMutation({
    mutationFn: async (paymentId: number) => {
      if (existingOrder === null) {
        throw new Error("Order not found");
      }

      const res = await api.api.orders[":id"].payments[":paymentId"].$delete({
        param: {
          id: String(existingOrder.id),
          paymentId: String(paymentId),
        },
        query: {
          orderUpdatedAt: String(loadedUpdatedAt ?? existingOrder.updatedAt),
        },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not delete payment"
        );

        if (res.status === 409 && details.code === "conflict") {
          onConflict();
        }

        throw new Error(details.message);
      }

      return await res.json();
    },
    onSuccess: async (data) => {
      setPaymentError(null);
      onOrderPaymentsUpdated(data.order);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
      ]);
    },
    onError: (err) => {
      setPaymentError(
        err instanceof Error ? err.message : "Could not delete payment"
      );
    },
  });

  const isEdit = existingOrder !== null;

  const renderContent = () => {
    if (isEdit) {
      return (
        <div className="space-y-3 text-sm">
          <ErrorBanner message={paymentError} />
          {editPayments.length === 0 ? (
            <p className="text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <div className="divide-border divide-y">
              {editPayments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="font-medium">
                      {formatRupees(payment.amount)}{" "}
                      <span className="text-muted-foreground font-normal">
                        · {PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
                        {formatCompactDate(payment.paidOn)}
                      </span>
                    </div>
                    {payment.note !== null && payment.note.length > 0 ? (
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
                        setDialogOpen(true);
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
                        deletePaymentMutation.mutate(payment.id);
                      }}
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (draftPayments.length === 0) {
      return (
        <p className="text-muted-foreground text-sm">
          Advance payment is optional. Add one now or record payments later.
        </p>
      );
    }

    return (
      <div className="space-y-3">
        {draftPayments.map((payment, index) => (
          <DraftPaymentRow
            key={payment.key}
            payment={payment}
            onUpdate={(next) => {
              onChangeDraftPayments(
                draftPayments.map((entry, idx) =>
                  idx === index ? next : entry
                )
              );
            }}
            onRemove={() => {
              onChangeDraftPayments(
                draftPayments.filter((_, idx) => idx !== index)
              );
            }}
          />
        ))}
      </div>
    );
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Payments</CardTitle>
          {isEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setEditingPayment(null);
                setDialogOpen(true);
              }}
            >
              <PlusIcon className="size-4" />
              Add payment
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onChangeDraftPayments([
                  ...draftPayments,
                  {
                    key: nextDraftKey("pay"),
                    amount: liveBalance > 0 ? String(liveBalance) : "",
                    paidOn: todayInKolkata(),
                    method: "upi",
                    note: "",
                    confirmed: false,
                  },
                ]);
              }}
            >
              <PlusIcon className="size-4" />
              Add advance
            </Button>
          )}
        </CardHeader>
        <CardContent>{renderContent()}</CardContent>
      </Card>

      {isEdit && dialogOpen ? (
        <PaymentDialog
          open
          onOpenChange={setDialogOpen}
          orderId={existingOrder.id}
          orderNo={existingOrder.orderNo}
          defaultBalance={liveBalance}
          payment={editingPayment}
          orderUpdatedAt={loadedUpdatedAt ?? existingOrder.updatedAt}
          onSaved={onOrderPaymentsUpdated}
          onConflict={onConflict}
        />
      ) : null}
    </>
  );
};

interface OrderTotalsSidebarProps {
  existingOrderId: number | null;
  liveMoney: OrderMoneySummary;
  fulfilment: FulfilmentType;
  deliveryFeeRaw: string;
  deliveryFeeMode: DeliveryFeeMode;
  parsedDeliveryFee: number | null;
  isSubmitting: boolean;
}

export const OrderTotalsSidebar = ({
  existingOrderId,
  liveMoney,
  fulfilment,
  deliveryFeeRaw,
  deliveryFeeMode,
  parsedDeliveryFee,
  isSubmitting,
}: OrderTotalsSidebarProps) => {
  const isPaidToRider =
    fulfilment === "delivery" &&
    deliveryFeeRaw.trim().length > 0 &&
    deliveryFeeMode === "paid_to_rider";

  let submitLabel = "Save order";

  if (isSubmitting) {
    submitLabel = "Saving...";
  } else if (existingOrderId !== null) {
    submitLabel = "Save changes";
  }

  return (
    <div className="sticky top-6 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Totals</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatRupees(liveMoney.subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Discount</span>
            <span>
              {liveMoney.discount > 0
                ? `-${formatRupees(liveMoney.discount)}`
                : formatRupees(0)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Delivery</span>
            <span>
              {isPaidToRider
                ? `${formatRupees(parsedDeliveryFee ?? 0)} (rider)`
                : formatRupees(liveMoney.deliveryFeeInTotal)}
            </span>
          </div>
          <div className="border-border flex justify-between border-t pt-2 font-semibold">
            <span>Total</span>
            <span>{formatRupees(liveMoney.total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Paid</span>
            <span>{formatRupees(liveMoney.paid)}</span>
          </div>
          <div className="border-border flex justify-between border-t pt-2 font-semibold">
            <span>Balance</span>
            <span>
              {liveMoney.isOverpaid
                ? `Overpaid by ${formatRupees(liveMoney.overpaidBy)}`
                : formatRupees(liveMoney.balance)}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
        <Button asChild type="button" variant="outline">
          <Link
            to={
              existingOrderId === null
                ? "/orders"
                : `/orders/${existingOrderId}`
            }
          >
            Cancel
          </Link>
        </Button>
      </div>
    </div>
  );
};

interface OrderDiscountNotesCardProps {
  discount: string;
  discountPercent: string;
  specialRequests: string;
  remarks: string;
  lockDiscount: boolean;
  onChangeDiscount: (value: string) => void;
  onChangeDiscountPercent: (value: string) => void;
  onApplyPercentDiscount: () => void;
  onChangeSpecialRequests: (value: string) => void;
  onChangeRemarks: (value: string) => void;
}

export const OrderDiscountNotesCard = ({
  discount,
  discountPercent,
  specialRequests,
  remarks,
  lockDiscount,
  onChangeDiscount,
  onChangeDiscountPercent,
  onApplyPercentDiscount,
  onChangeSpecialRequests,
  onChangeRemarks,
}: OrderDiscountNotesCardProps) => (
  <Card>
    <CardHeader>
      <CardTitle className="text-base">Discount &amp; notes</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="order-discount">Discount (Rs., optional)</Label>
          <Input
            id="order-discount"
            type="number"
            min={0}
            step={1}
            disabled={lockDiscount}
            value={discount}
            onChange={(event) => {
              onChangeDiscount(event.target.value);
            }}
            placeholder="Blank for none"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="order-discount-percent">Convert % to rupees</Label>
          <div className="flex gap-2">
            <Input
              id="order-discount-percent"
              type="number"
              min={0}
              max={100}
              step="any"
              disabled={lockDiscount}
              value={discountPercent}
              onChange={(event) => {
                onChangeDiscountPercent(event.target.value);
              }}
              placeholder="e.g. 10"
            />
            <Button
              type="button"
              variant="outline"
              disabled={lockDiscount || discountPercent.trim().length === 0}
              onClick={onApplyPercentDiscount}
            >
              <PercentIcon className="size-3.5" />
              Apply
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="order-special-requests">Special requests</Label>
        <Textarea
          id="order-special-requests"
          rows={2}
          value={specialRequests}
          onChange={(event) => {
            onChangeSpecialRequests(event.target.value);
          }}
          placeholder="Dietary requests, packing instructions, gift notes"
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="order-remarks">Remarks</Label>
        <Textarea
          id="order-remarks"
          rows={2}
          value={remarks}
          onChange={(event) => {
            onChangeRemarks(event.target.value);
          }}
          placeholder="Internal notes"
        />
      </div>
    </CardContent>
  </Card>
);
