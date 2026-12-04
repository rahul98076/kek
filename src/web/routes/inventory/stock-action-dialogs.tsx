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
import { api, prepQueryKeys, readApiError, stockQueryKeys } from "@/lib/api";
import type { StockOnHandItem } from "@/lib/api";
import { formatQuantity } from "@/lib/format";
import { STOCK_GROUP_LABELS } from "@/lib/labels";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import { STOCK_GROUPS } from "../../../shared/domain";

const StockItemOptions = ({
  items,
  excludeId,
}: {
  items: readonly StockOnHandItem[];
  excludeId?: number;
}) => (
  <>
    {STOCK_GROUPS.map((group) => {
      const groupItems = items.filter(
        (item) => item.group === group && item.id !== excludeId
      );

      if (groupItems.length === 0) {
        return null;
      }

      return (
        <optgroup key={group} label={STOCK_GROUP_LABELS[group]}>
          {groupItems.map((item) => (
            <option key={item.id} value={String(item.id)}>
              {item.name} ({formatQuantity(item.onHand, item.unit)})
            </option>
          ))}
        </optgroup>
      );
    })}
  </>
);

interface LogBatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly StockOnHandItem[];
  defaultStockItemId: number | null;
}

export const LogBatchDialog = ({
  open,
  onOpenChange,
  items,
  defaultStockItemId,
}: LogBatchDialogProps) => {
  const queryClient = useQueryClient();

  const initialId =
    defaultStockItemId ??
    items.find((item) => item.isActive)?.id ??
    items[0]?.id ??
    0;

  const [stockItemId, setStockItemId] = useState(
    initialId > 0 ? String(initialId) : ""
  );

  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const selectedItem = items.find((item) => String(item.id) === stockItemId);
  const parsedQty = Number(quantity.trim());
  const isValidPreview = Number.isInteger(parsedQty) && parsedQty >= 1;

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedId = Number(stockItemId);

      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        throw new Error("Select a stock item");
      }

      if (!Number.isInteger(parsedQty) || parsedQty < 1) {
        throw new Error("Batch quantity must be a whole number of at least 1");
      }

      const res = await api.api.stock.batch.$post({
        json: {
          stockItemId: parsedId,
          quantity: parsedQty,
          note: note.trim() || null,
        },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not log batch"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not log batch");
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log batch</DialogTitle>
          <DialogDescription>
            Record newly made stock to add to inventory.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="space-y-1">
            <Label htmlFor="batch-stock-item">Stock item</Label>
            <NativeSelect
              id="batch-stock-item"
              value={stockItemId}
              onChange={(event) => {
                setStockItemId(event.target.value);
              }}
              required
            >
              <StockItemOptions items={items} />
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="batch-quantity">
              Quantity ({selectedItem?.unit ?? "units"})
            </Label>
            <Input
              id="batch-quantity"
              type="number"
              min={1}
              step={1}
              value={quantity}
              onChange={(event) => {
                setQuantity(event.target.value);
              }}
              placeholder={selectedItem?.unit === "g" ? "e.g. 2000" : "e.g. 6"}
              required
            />
            {selectedItem !== undefined && isValidPreview ? (
              <p className="text-muted-foreground text-xs">
                On hand:{" "}
                {formatQuantity(selectedItem.onHand, selectedItem.unit)} →{" "}
                <strong className="text-foreground">
                  {formatQuantity(
                    selectedItem.onHand + parsedQty,
                    selectedItem.unit
                  )}
                </strong>
              </p>
            ) : null}
          </div>

          <div className="space-y-1">
            <Label htmlFor="batch-note">Note (optional)</Label>
            <Input
              id="batch-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
              placeholder="e.g. Morning batch"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Log batch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface AdjustStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly StockOnHandItem[];
  defaultStockItemId: number | null;
}

export const AdjustStockDialog = ({
  open,
  onOpenChange,
  items,
  defaultStockItemId,
}: AdjustStockDialogProps) => {
  const queryClient = useQueryClient();

  const initialId =
    defaultStockItemId ??
    items.find((item) => item.isActive)?.id ??
    items[0]?.id ??
    0;

  const [stockItemId, setStockItemId] = useState(
    initialId > 0 ? String(initialId) : ""
  );

  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const selectedItem = items.find((item) => String(item.id) === stockItemId);
  const parsedDelta = Number(delta.trim());

  const isValidPreview =
    delta.trim().length > 0 &&
    Number.isInteger(parsedDelta) &&
    parsedDelta !== 0;

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedId = Number(stockItemId);

      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        throw new Error("Select a stock item");
      }

      if (
        delta.trim().length === 0 ||
        !Number.isInteger(parsedDelta) ||
        parsedDelta === 0
      ) {
        throw new Error("Adjustment must be a non-zero whole number");
      }

      const trimmedNote = note.trim();

      if (trimmedNote.length === 0) {
        throw new Error("Note is required for stock adjustments");
      }

      const res = await api.api.stock.adjust.$post({
        json: {
          stockItemId: parsedId,
          delta: parsedDelta,
          note: trimmedNote,
        },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not adjust stock"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not adjust stock");
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            Fix counts after a stock check, breakage, or tasting. Use a negative
            number to subtract.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="space-y-1">
            <Label htmlFor="adjust-stock-item">Stock item</Label>
            <NativeSelect
              id="adjust-stock-item"
              value={stockItemId}
              onChange={(event) => {
                setStockItemId(event.target.value);
              }}
              required
            >
              <StockItemOptions items={items} />
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="adjust-delta">
              Adjustment ({selectedItem?.unit ?? "units"})
            </Label>
            <Input
              id="adjust-delta"
              type="number"
              step={1}
              value={delta}
              onChange={(event) => {
                setDelta(event.target.value);
              }}
              placeholder={
                selectedItem?.unit === "g" ? "e.g. -100 or 250" : "e.g. -1 or 2"
              }
              required
            />
            {selectedItem !== undefined && isValidPreview ? (
              <p className="text-muted-foreground text-xs">
                On hand:{" "}
                {formatQuantity(selectedItem.onHand, selectedItem.unit)} →{" "}
                <strong className="text-foreground">
                  {formatQuantity(
                    selectedItem.onHand + parsedDelta,
                    selectedItem.unit
                  )}
                </strong>
              </p>
            ) : null}
          </div>

          <div className="space-y-1">
            <Label htmlFor="adjust-note">Reason / note (required)</Label>
            <Input
              id="adjust-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
              placeholder="e.g. Stock check correction or breakage"
              required
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Save adjustment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface ConvertStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly StockOnHandItem[];
}

export const ConvertStockDialog = ({
  open,
  onOpenChange,
  items,
}: ConvertStockDialogProps) => {
  const queryClient = useQueryClient();

  const defaultFrom = items[0]?.id ?? 0;
  const defaultTo = items.find((item) => item.id !== defaultFrom)?.id ?? 0;

  const [fromStockItemId, setFromStockItemId] = useState(
    defaultFrom > 0 ? String(defaultFrom) : ""
  );

  const [fromQuantity, setFromQuantity] = useState("1");

  const [toStockItemId, setToStockItemId] = useState(
    defaultTo > 0 ? String(defaultTo) : ""
  );

  const [toQuantity, setToQuantity] = useState("2");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fromItem = items.find((item) => String(item.id) === fromStockItemId);
  const toItem = items.find((item) => String(item.id) === toStockItemId);

  const mutation = useMutation({
    mutationFn: async () => {
      const fromId = Number(fromStockItemId);
      const toId = Number(toStockItemId);
      const fromQty = Number(fromQuantity.trim());
      const toQty = Number(toQuantity.trim());

      if (!Number.isInteger(fromId) || fromId <= 0) {
        throw new Error("Select a source stock item");
      }

      if (!Number.isInteger(toId) || toId <= 0) {
        throw new Error("Select a target stock item");
      }

      if (fromId === toId) {
        throw new Error("Source and target stock items must be different");
      }

      if (!Number.isInteger(fromQty) || fromQty < 1) {
        throw new Error("Source quantity must be a whole number of at least 1");
      }

      if (!Number.isInteger(toQty) || toQty < 1) {
        throw new Error("Target quantity must be a whole number of at least 1");
      }

      const res = await api.api.stock.convert.$post({
        json: {
          fromStockItemId: fromId,
          fromQuantity: fromQty,
          toStockItemId: toId,
          toQuantity: toQty,
          note: note.trim() || null,
        },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not convert stock"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not convert stock");
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Convert stock</DialogTitle>
          <DialogDescription>
            Subtract from one stock item and add to another in one step (for
            example, cutting 1 × 1 kg cake into 2 × 1/2 kg cakes).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="convert-from-item">From item (−)</Label>
              <NativeSelect
                id="convert-from-item"
                value={fromStockItemId}
                onChange={(event) => {
                  const nextFrom = event.target.value;
                  setFromStockItemId(nextFrom);

                  if (nextFrom === toStockItemId) {
                    const fallback = items.find(
                      (item) => String(item.id) !== nextFrom
                    );

                    setToStockItemId(
                      fallback === undefined ? "" : String(fallback.id)
                    );
                  }
                }}
                required
              >
                <StockItemOptions items={items} />
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="convert-from-qty">
                Qty ({fromItem?.unit ?? "u"})
              </Label>
              <Input
                id="convert-from-qty"
                type="number"
                min={1}
                step={1}
                value={fromQuantity}
                onChange={(event) => {
                  setFromQuantity(event.target.value);
                }}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="convert-to-item">To item (+)</Label>
              <NativeSelect
                id="convert-to-item"
                value={toStockItemId}
                onChange={(event) => {
                  setToStockItemId(event.target.value);
                }}
                required
              >
                <StockItemOptions
                  items={items}
                  excludeId={
                    fromStockItemId.length > 0
                      ? Number(fromStockItemId)
                      : undefined
                  }
                />
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="convert-to-qty">
                Qty ({toItem?.unit ?? "u"})
              </Label>
              <Input
                id="convert-to-qty"
                type="number"
                min={1}
                step={1}
                value={toQuantity}
                onChange={(event) => {
                  setToQuantity(event.target.value);
                }}
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="convert-note">Note (optional)</Label>
            <Input
              id="convert-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
              placeholder="e.g. Cut 1 kg square into two halves"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Converting..." : "Convert stock"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
