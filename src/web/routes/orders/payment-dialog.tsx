import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import { PAYMENT_METHODS } from "../../../shared/domain";
import type { PaymentMethod } from "../../../shared/domain";
import { todayInKolkata } from "../../../shared/order-logic";

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: number;
  orderNo: string;
  defaultBalance?: number;
  payment: OrderPayment | null;
  orderUpdatedAt: number;
  onSaved?: (order: OrderDetail) => void;
  onConflict?: () => void;
}

const getInitialAmount = (
  payment: OrderPayment | null,
  defaultBalance?: number
): string => {
  if (payment !== null) {
    return String(payment.amount);
  }

  if (defaultBalance !== undefined && defaultBalance > 0) {
    return String(defaultBalance);
  }

  return "";
};

export const PaymentDialog = ({
  open,
  onOpenChange,
  orderId,
  orderNo,
  defaultBalance,
  payment,
  orderUpdatedAt,
  onSaved,
  onConflict,
}: PaymentDialogProps) => {
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState(() =>
    getInitialAmount(payment, defaultBalance)
  );

  const [paidOn, setPaidOn] = useState(payment?.paidOn ?? todayInKolkata());
  const [method, setMethod] = useState<PaymentMethod>(payment?.method ?? "upi");
  const [note, setNote] = useState(payment?.note ?? "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (parsedAmount: number) => {
      const payload = {
        amount: parsedAmount,
        paidOn,
        method,
        note: note.trim() || null,
        orderUpdatedAt,
      };

      if (payment === null) {
        const res = await api.api.orders[":id"].payments.$post({
          param: { id: String(orderId) },
          json: payload,
        });

        if (!res.ok) {
          const details = await readApiErrorDetails(
            res,
            "Could not add payment"
          );

          if (res.status === 409 && details.code === "conflict") {
            onConflict?.();
            onOpenChange(false);
          }

          throw new Error(details.message);
        }

        return await res.json();
      }

      const res = await api.api.orders[":id"].payments[":paymentId"].$patch({
        param: { id: String(orderId), paymentId: String(payment.id) },
        json: payload,
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not update payment"
        );

        if (res.status === 409 && details.code === "conflict") {
          onConflict?.();
          onOpenChange(false);
        }

        throw new Error(details.message);
      }

      return await res.json();
    },
    onSuccess: async (data) => {
      onSaved?.(data.order);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save payment"
      );
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const parsed = Number(amount);

    if (!Number.isInteger(parsed) || parsed === 0) {
      setErrorMessage(
        "Enter a non-zero whole number of rupees (negative for refunds)"
      );

      return;
    }

    setErrorMessage(null);
    mutation.mutate(parsed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {payment === null ? "Add payment" : "Edit payment"}
          </DialogTitle>
          <DialogDescription>
            Order {orderNo}. Use a negative amount to record a refund.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={errorMessage} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="payment-amount">Amount (Rs.)</Label>
              <Input
                id="payment-amount"
                type="number"
                step={1}
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                }}
                required
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payment-date">Paid on</Label>
              <Input
                id="payment-date"
                type="date"
                value={paidOn}
                onChange={(event) => {
                  setPaidOn(event.target.value);
                }}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-method">Method</Label>
            <NativeSelect
              id="payment-method"
              value={method}
              onChange={(event) => {
                const next = PAYMENT_METHODS.find(
                  (item) => item === event.target.value
                );

                if (next !== undefined) {
                  setMethod(next);
                }
              }}
            >
              {PAYMENT_METHODS.map((item) => (
                <option key={item} value={item}>
                  {PAYMENT_METHOD_LABELS[item]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-note">Note (optional)</Label>
            <Textarea
              id="payment-note"
              rows={2}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
              placeholder="e.g. Advance, UPI ref, or refund note"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Save payment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
