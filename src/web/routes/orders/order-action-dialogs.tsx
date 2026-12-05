import { AlertTriangleIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { NegativeStockWarningItem, OrderLine } from "@/lib/api";
import { formatQuantity } from "@/lib/format";

import type { PackedLineUnpackNotice } from "../../../shared/stock-logic";

interface NegativeStockBannerProps {
  warnings: readonly NegativeStockWarningItem[];
  onDismiss: () => void;
}

export const NegativeStockBanner = ({
  warnings,
  onDismiss,
}: NegativeStockBannerProps) => {
  if (warnings.length === 0) {
    return null;
  }

  return (
    <output className="flex items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="flex items-start gap-2.5">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
        <div className="space-y-1">
          <p className="font-medium">Stock went negative after packing</p>
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-900 dark:text-amber-200">
            {warnings.map((item) => (
              <li key={item.stockItemId}>
                {item.stockItemName}:{" "}
                <strong className="font-semibold">
                  {formatQuantity(item.onHand, item.unit)}
                </strong>{" "}
                on hand
              </li>
            ))}
          </ul>
          <p className="text-xs text-amber-900 dark:text-amber-200">
            Log a batch in{" "}
            <Link to="/inventory" className="font-medium underline">
              Inventory
            </Link>{" "}
            when ready.
          </p>
        </div>
      </div>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Dismiss stock warning"
        className="size-7 shrink-0 text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/50"
        onClick={onDismiss}
      >
        <XIcon className="size-4" />
      </Button>
    </output>
  );
};

interface CompleteOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderNo: string;
  unpackedLines: readonly Pick<OrderLine, "id" | "nameSnapshot" | "quantity">[];
  isPending: boolean;
  onConfirm: (packRemaining: boolean) => void;
}

export const CompleteOrderDialog = ({
  open,
  onOpenChange,
  orderNo,
  unpackedLines,
  isPending,
  onConfirm,
}: CompleteOrderDialogProps) => {
  const hasUnpacked = unpackedLines.length > 0;

  let confirmLabel = hasUnpacked
    ? "Pack remaining & complete"
    : "Mark completed";

  if (isPending) {
    confirmLabel = "Completing...";
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark {orderNo} completed?</DialogTitle>
          <DialogDescription>
            {hasUnpacked
              ? "Some items are not packed yet. Completing this order will pack the remaining items first and deduct their stock."
              : "All items are packed. Mark this order as picked up or delivered."}
          </DialogDescription>
        </DialogHeader>

        {hasUnpacked ? (
          <div className="bg-muted/50 border-border rounded-lg border p-3 text-sm">
            <div className="text-muted-foreground mb-1.5 text-xs font-medium">
              Remaining unpacked items ({unpackedLines.length}):
            </div>
            <ul className="list-disc space-y-1 pl-4 text-xs">
              {unpackedLines.map((line) => (
                <li key={line.id}>
                  {line.quantity} × {line.nameSnapshot}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isPending}
            onClick={() => {
              onConfirm(hasUnpacked);
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface CancelOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderNo: string;
  packedLines: readonly Pick<OrderLine, "id" | "nameSnapshot" | "quantity">[];
  isPending: boolean;
  onConfirm: (returnStock: boolean | undefined) => void;
}

export const CancelOrderDialog = ({
  open,
  onOpenChange,
  orderNo,
  packedLines,
  isPending,
  onConfirm,
}: CancelOrderDialogProps) => {
  const [returnStock, setReturnStock] = useState(true);
  const hasPacked = packedLines.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel order {orderNo}?</DialogTitle>
          <DialogDescription>
            {hasPacked
              ? "This order has packed items. Choose whether to return them to stock."
              : "The order will be kept for history and hidden from prep."}
          </DialogDescription>
        </DialogHeader>

        {hasPacked ? (
          <div className="space-y-3">
            <div className="bg-muted/50 border-border rounded-lg border p-3 text-sm">
              <div className="text-muted-foreground mb-1.5 text-xs font-medium">
                Packed items ({packedLines.length}):
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs">
                {packedLines.map((line) => (
                  <li key={line.id}>
                    {line.quantity} × {line.nameSnapshot}
                  </li>
                ))}
              </ul>
            </div>

            <label
              htmlFor="cancel-return-stock"
              className="border-border flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm"
            >
              <Checkbox
                id="cancel-return-stock"
                checked={returnStock}
                onCheckedChange={(checked) => {
                  setReturnStock(checked === true);
                }}
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <div className="font-medium">Return packed items to stock?</div>
                <p className="text-muted-foreground text-xs">
                  {returnStock
                    ? "Adds packed items back to inventory and marks them unpacked."
                    : "Keeps stock deducted and leaves lines marked packed."}
                </p>
              </div>
            </label>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Keep order
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => {
              onConfirm(hasPacked ? returnStock : undefined);
            }}
          >
            {isPending ? "Cancelling..." : "Cancel order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface DeleteOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderNo: string;
  packedLines: readonly Pick<OrderLine, "id" | "nameSnapshot" | "quantity">[];
  isPending: boolean;
  onConfirm: (returnStock: boolean | undefined) => void;
}

export const DeleteOrderDialog = ({
  open,
  onOpenChange,
  orderNo,
  packedLines,
  isPending,
  onConfirm,
}: DeleteOrderDialogProps) => {
  const [returnStock, setReturnStock] = useState(true);
  const hasPacked = packedLines.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete order {orderNo}?</DialogTitle>
          <DialogDescription>
            This permanently removes the order and its payments. The order
            number will not be reused. Use Cancel instead if you want to keep
            history.
          </DialogDescription>
        </DialogHeader>

        {hasPacked ? (
          <div className="space-y-3">
            <div className="bg-muted/50 border-border rounded-lg border p-3 text-sm">
              <div className="text-muted-foreground mb-1.5 text-xs font-medium">
                Packed items ({packedLines.length}):
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs">
                {packedLines.map((line) => (
                  <li key={line.id}>
                    {line.quantity} × {line.nameSnapshot}
                  </li>
                ))}
              </ul>
            </div>

            <label
              htmlFor="delete-return-stock"
              className="border-border flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm"
            >
              <Checkbox
                id="delete-return-stock"
                checked={returnStock}
                onCheckedChange={(checked) => {
                  setReturnStock(checked === true);
                }}
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <div className="font-medium">Return packed items to stock?</div>
                <p className="text-muted-foreground text-xs">
                  {returnStock
                    ? "Writes restock movements before deleting the order."
                    : "Leaves stock deducted while keeping past movement history."}
                </p>
              </div>
            </label>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Keep order
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => {
              onConfirm(hasPacked ? returnStock : undefined);
            }}
          >
            {isPending ? "Deleting..." : "Delete order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface UnpackLinesConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notices: readonly PackedLineUnpackNotice[];
  isSaving: boolean;
  onConfirm: () => void;
}

export const UnpackLinesConfirmDialog = ({
  open,
  onOpenChange,
  notices,
  isSaving,
  onConfirm,
}: UnpackLinesConfirmDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Unpack edited items?</DialogTitle>
        <DialogDescription>
          Saving these changes will unpack the following packed{" "}
          {notices.length === 1 ? "line" : "lines"} and return their stock so
          you can repack after the edit.
        </DialogDescription>
      </DialogHeader>

      <div className="bg-muted/50 border-border rounded-lg border p-3 text-sm">
        <ul className="list-disc space-y-1 pl-4 text-xs">
          {notices.map((notice) => (
            <li key={notice.id}>
              {notice.quantity} × {notice.nameSnapshot}{" "}
              <span className="text-muted-foreground">
                ({notice.reason === "removed" ? "removed" : "changed"})
              </span>
            </li>
          ))}
        </ul>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isSaving}
          onClick={() => {
            onOpenChange(false);
          }}
        >
          Go back
        </Button>
        <Button type="button" disabled={isSaving} onClick={onConfirm}>
          {isSaving ? "Saving..." : "Unpack & save"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
