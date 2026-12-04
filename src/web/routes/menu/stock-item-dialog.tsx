import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type * as React from "react";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  api,
  menuQueryKeys,
  prepQueryKeys,
  readApiError,
  stockQueryKeys,
} from "@/lib/api";
import type { StockItem } from "@/lib/api";
import { STOCK_GROUP_LABELS, STOCK_UNIT_LABELS } from "@/lib/labels";

import { STOCK_GROUPS, STOCK_UNITS } from "../../../shared/domain";
import type { StockGroup, StockUnit } from "../../../shared/domain";
import type { UpdateStockItemInput } from "../../../shared/menu";
import { ErrorBanner, NativeSelect } from "./form-controls";

interface StockItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: StockItem | null;
  allStockItems: StockItem[];
}

const findStockGroup = (value: string): StockGroup | undefined =>
  STOCK_GROUPS.find((grp) => grp === value);

const findStockUnit = (value: string): StockUnit | undefined =>
  STOCK_UNITS.find((unit) => unit === value);

const parseOptionalInt = (raw: string): number | null | "invalid" => {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return null;
  }

  const parsed = Number(trimmed);

  return Number.isInteger(parsed) ? parsed : "invalid";
};

type ValidatedStockFields =
  | {
      ok: true;
      refPrice: number | null;
      refQty: number | null;
      sortOrder: number;
      counterpartId: number | null;
    }
  | { ok: false; error: string };

const validateStockFields = (fields: {
  name: string;
  refPrice: string;
  refQty: string;
  sortOrder: string;
  counterpartId: string;
}): ValidatedStockFields => {
  if (fields.name.trim() === "") {
    return { ok: false, error: "Name is required" };
  }

  const parsedRefPrice = parseOptionalInt(fields.refPrice);
  const parsedRefQty = parseOptionalInt(fields.refQty);

  if (parsedRefPrice === "invalid" || parsedRefQty === "invalid") {
    return {
      ok: false,
      error: "Reference price and quantity must be whole numbers",
    };
  }

  if ((parsedRefPrice === null) !== (parsedRefQty === null)) {
    return {
      ok: false,
      error: "Set both reference price and quantity, or leave both blank",
    };
  }

  if (parsedRefPrice !== null && parsedRefPrice < 0) {
    return { ok: false, error: "Reference price must be 0 or more" };
  }

  if (parsedRefQty !== null && parsedRefQty < 1) {
    return { ok: false, error: "Reference quantity must be at least 1" };
  }

  const parsedSortOrder = parseOptionalInt(fields.sortOrder);
  const parsedCounterpart = parseOptionalInt(fields.counterpartId);

  return {
    ok: true,
    refPrice: parsedRefPrice,
    refQty: parsedRefQty,
    sortOrder:
      parsedSortOrder === "invalid" || parsedSortOrder === null
        ? 0
        : parsedSortOrder,
    counterpartId: parsedCounterpart === "invalid" ? null : parsedCounterpart,
  };
};

const toInitialString = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(value);

const resolveInitialCounterpartId = (
  item: StockItem | null,
  allStockItems: StockItem[]
): string => {
  if (item === null) {
    return "";
  }

  if (item.egglessCounterpartId !== null) {
    return String(item.egglessCounterpartId);
  }

  const reverse = allStockItems.find(
    (candidate) => candidate.egglessCounterpartId === item.id
  );

  return reverse === undefined ? "" : String(reverse.id);
};

export const StockItemDialog = ({
  open,
  onOpenChange,
  item,
  allStockItems,
}: StockItemDialogProps) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState(item?.name ?? "");
  const [group, setGroup] = useState<StockGroup>(item?.group ?? "sweet");
  const [unit, setUnit] = useState<StockUnit>(item?.unit ?? "g");
  const [isEggless, setIsEggless] = useState(item?.isEggless ?? false);

  const [counterpartState, setCounterpartState] = useState(() => {
    const initial = resolveInitialCounterpartId(item, allStockItems);

    return { initial, current: initial };
  });

  const [refPrice, setRefPrice] = useState(() =>
    toInitialString(item?.refPrice)
  );

  const [refQty, setRefQty] = useState(() => toInitialString(item?.refQty));
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);

  const counterpartOptions = allStockItems.filter(
    (candidate) =>
      candidate.id !== item?.id &&
      candidate.unit === unit &&
      candidate.isEggless !== isEggless
  );

  const selectedCounterpartInOptions = counterpartOptions.some(
    (option) => String(option.id) === counterpartState.current
  );

  const displayedCounterpartId = selectedCounterpartInOptions
    ? counterpartState.current
    : "";

  const clearIncompatibleCounterpart = (
    nextUnit: StockUnit,
    nextIsEggless: boolean
  ) => {
    setCounterpartState((prev) => {
      if (prev.current === "") {
        return prev;
      }

      const stillValid = allStockItems.some(
        (candidate) =>
          String(candidate.id) === prev.current &&
          candidate.id !== item?.id &&
          candidate.unit === nextUnit &&
          candidate.isEggless !== nextIsEggless
      );

      return stillValid ? prev : { ...prev, current: "" };
    });
  };

  const mutation = useMutation({
    mutationFn: async (parsed: Extract<ValidatedStockFields, { ok: true }>) => {
      const basePayload = {
        name: name.trim(),
        group,
        unit,
        isEggless,
        refPrice: parsed.refPrice,
        refQty: parsed.refQty,
        sortOrder: parsed.sortOrder,
        isActive,
      };

      const patchPayload: UpdateStockItemInput = { ...basePayload };

      if (counterpartState.current !== counterpartState.initial) {
        patchPayload.egglessCounterpartId = parsed.counterpartId;
      }

      const response =
        item === null
          ? await api.api["stock-items"].$post({
              json: {
                ...basePayload,
                egglessCounterpartId: parsed.counterpartId,
              },
            })
          : await api.api["stock-items"][":id"].$patch({
              param: { id: String(item.id) },
              json: patchPayload,
            });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not save stock item")
        );
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.stockItems }),
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.products }),
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setError(
        err instanceof Error ? err.message : "Could not save stock item"
      );
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const validated = validateStockFields({
      name,
      refPrice,
      refQty,
      sortOrder,
      counterpartId: counterpartState.current,
    });

    if (!validated.ok) {
      setError(validated.error);

      return;
    }

    mutation.mutate(validated);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!mutation.isPending) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {item === null ? "Add stock item" : "Edit stock item"}
          </DialogTitle>
          <DialogDescription>
            Define what the kitchen makes and counts for prep and inventory.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="space-y-1.5">
            <Label htmlFor="stock-name">Name</Label>
            <Input
              id="stock-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder="Marzipan"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="stock-group">Group</Label>
              <NativeSelect
                id="stock-group"
                value={group}
                onChange={(event) => {
                  const matched = findStockGroup(event.target.value);

                  if (matched !== undefined) {
                    setGroup(matched);
                  }
                }}
              >
                {STOCK_GROUPS.map((grp) => (
                  <option key={grp} value={grp}>
                    {STOCK_GROUP_LABELS[grp]}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-unit">Unit</Label>
              <NativeSelect
                id="stock-unit"
                value={unit}
                onChange={(event) => {
                  const matched = findStockUnit(event.target.value);

                  if (matched !== undefined) {
                    setUnit(matched);
                    clearIncompatibleCounterpart(matched, isEggless);
                  }
                }}
              >
                {STOCK_UNITS.map((stockUnit) => (
                  <option key={stockUnit} value={stockUnit}>
                    {STOCK_UNIT_LABELS[stockUnit]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="stock-counterpart">
              {isEggless
                ? "Regular counterpart (optional)"
                : "Eggless counterpart (optional)"}
            </Label>
            <NativeSelect
              id="stock-counterpart"
              value={displayedCounterpartId}
              onChange={(event) => {
                const nextValue = event.target.value;
                setCounterpartState((prev) => ({
                  ...prev,
                  current: nextValue,
                }));
              }}
            >
              <option value="">None</option>
              {counterpartOptions.map((option) => (
                <option key={option.id} value={String(option.id)}>
                  {option.name} ({option.unit})
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="stock-ref-price">Reference price (Rs.)</Label>
              <Input
                id="stock-ref-price"
                type="number"
                min={0}
                step={1}
                value={refPrice}
                onChange={(event) => {
                  setRefPrice(event.target.value);
                }}
                placeholder="1200"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-ref-qty">Reference qty ({unit})</Label>
              <Input
                id="stock-ref-qty"
                type="number"
                min={1}
                step={1}
                value={refQty}
                onChange={(event) => {
                  setRefQty(event.target.value);
                }}
                placeholder={unit === "g" ? "500" : "1"}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-2 pt-2">
              <Checkbox
                id="stock-eggless"
                checked={isEggless}
                onCheckedChange={(checked) => {
                  const nextIsEggless = checked === true;
                  setIsEggless(nextIsEggless);
                  clearIncompatibleCounterpart(unit, nextIsEggless);
                }}
              />
              <Label htmlFor="stock-eggless">Eggless</Label>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Checkbox
                id="stock-active"
                checked={isActive}
                onCheckedChange={(checked) => {
                  setIsActive(checked === true);
                }}
              />
              <Label htmlFor="stock-active">Active</Label>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-sort">Sort order</Label>
              <Input
                id="stock-sort"
                type="number"
                step={1}
                value={sortOrder}
                onChange={(event) => {
                  setSortOrder(event.target.value);
                }}
              />
            </div>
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
              {mutation.isPending ? "Saving..." : "Save stock item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
