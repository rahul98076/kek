import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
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
import { api, menuQueryKeys, readApiError } from "@/lib/api";
import type {
  ProductWithVariants,
  SeasonWithVariants,
  StockItem,
  VariantWithComponents,
} from "@/lib/api";

import { ErrorBanner, NativeSelect } from "./form-controls";
import { QuickStockItemBox } from "./quick-stock-item-box";

interface ComponentDraft {
  rowKey: number;
  stockItemId: string;
  quantity: string;
}

interface VariantDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductWithVariants;
  variant: VariantWithComponents | null;
  stockItems: StockItem[];
  activeSeason: SeasonWithVariants | null;
}

const guessQuantityForUnit = (
  unit: StockItem["unit"],
  variantLabel: string
): string => {
  if (unit === "pc") {
    return "1";
  }

  const lower = variantLabel.toLowerCase();

  if (lower.includes("1/4") || lower.includes("250")) {
    return "250";
  }

  if (lower.includes("1/2") || lower.includes("500")) {
    return "500";
  }

  if (
    lower.includes("1 kg") ||
    lower.includes("1kg") ||
    lower.includes("1000")
  ) {
    return "1000";
  }

  return "250";
};

const buildInitialComponents = (
  variant: VariantWithComponents | null
): ComponentDraft[] => {
  if (variant !== null && variant.components.length > 0) {
    return variant.components.map((component, idx) => ({
      rowKey: idx + 1,
      stockItemId: String(component.stockItemId),
      quantity: String(component.quantity),
    }));
  }

  return [{ rowKey: 1, stockItemId: "", quantity: "1" }];
};

type ParsedComponentsResult =
  | { ok: true; components: { stockItemId: number; quantity: number }[] }
  | { ok: false; error: string };

const parseWholeNumber = (raw: string): number | null => {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return null;
  }

  const parsed = Number(trimmed);

  return Number.isInteger(parsed) ? parsed : null;
};

const parseVariantComponents = (
  drafts: ComponentDraft[]
): ParsedComponentsResult => {
  if (drafts.length === 0) {
    return { ok: false, error: "Add at least one component" };
  }

  const seen = new Set<number>();
  const parsed: { stockItemId: number; quantity: number }[] = [];

  for (const row of drafts) {
    const stockItemId = parseWholeNumber(row.stockItemId);
    const quantity = parseWholeNumber(row.quantity);

    if (stockItemId === null || stockItemId < 1) {
      return { ok: false, error: "Choose a stock item for every component" };
    }

    if (quantity === null || quantity < 1) {
      return {
        ok: false,
        error: "Component quantities must be whole numbers of at least 1",
      };
    }

    if (seen.has(stockItemId)) {
      return { ok: false, error: "Each stock item can only appear once" };
    }

    seen.add(stockItemId);
    parsed.push({ stockItemId, quantity });
  }

  return { ok: true, components: parsed };
};

export const VariantDialog = ({
  open,
  onOpenChange,
  product,
  variant,
  stockItems,
  activeSeason,
}: VariantDialogProps) => {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState(variant?.label ?? "");

  const [price, setPrice] = useState(
    variant === null ? "" : String(variant.price)
  );

  const [isEggless, setIsEggless] = useState(variant?.isEggless ?? false);
  const [isActive, setIsActive] = useState(variant?.isActive ?? true);
  const [includeInActiveSeason, setIncludeInActiveSeason] = useState(true);
  const [sortOrder, setSortOrder] = useState(String(variant?.sortOrder ?? 0));
  const [showQuickStock, setShowQuickStock] = useState(false);

  const [components, setComponents] = useState<ComponentDraft[]>(() =>
    buildInitialComponents(variant)
  );

  const [nextRowKey, setNextRowKey] = useState(() =>
    Math.max(2, (variant?.components.length ?? 1) + 1)
  );

  const [error, setError] = useState<string | null>(null);

  const stockById = new Map(stockItems.map((item) => [String(item.id), item]));

  const mutation = useMutation({
    mutationFn: async (parsed: {
      price: number;
      sortOrder: number;
      components: { stockItemId: number; quantity: number }[];
    }) => {
      const payload = {
        label: label.trim(),
        price: parsed.price,
        isEggless,
        isActive,
        sortOrder: parsed.sortOrder,
        components: parsed.components,
      };

      const response =
        variant === null
          ? await api.api.products[":productId"].variants.$post({
              param: { productId: String(product.id) },
              json: {
                ...payload,
                includeInActiveSeason:
                  activeSeason !== null && includeInActiveSeason,
              },
            })
          : await api.api.variants[":id"].$patch({
              param: { id: String(variant.id) },
              json: payload,
            });

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not save variant"));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.products }),
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.seasons }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not save variant");
    },
  });

  const handleAddComponent = () => {
    setComponents((prev) => [
      ...prev,
      { rowKey: nextRowKey, stockItemId: "", quantity: "1" },
    ]);
    setNextRowKey((key) => key + 1);
  };

  const handleQuickStockCreated = (stockItem: StockItem) => {
    const suggestedQty = guessQuantityForUnit(stockItem.unit, label);
    const createdId = String(stockItem.id);

    setComponents((prev) => {
      const emptyIndex = prev.findIndex((row) => row.stockItemId === "");

      if (emptyIndex !== -1) {
        return prev.map((row, idx) =>
          idx === emptyIndex
            ? { ...row, stockItemId: createdId, quantity: suggestedQty }
            : row
        );
      }

      return [
        ...prev,
        { rowKey: nextRowKey, stockItemId: createdId, quantity: suggestedQty },
      ];
    });
    setNextRowKey((key) => key + 1);
    setShowQuickStock(false);
  };

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (label.trim() === "") {
      setError("Label is required");

      return;
    }

    const parsedPrice = parseWholeNumber(price);

    if (parsedPrice === null || parsedPrice < 0) {
      setError("Price must be a whole number of rupees (0 or more)");

      return;
    }

    const parsedComponents = parseVariantComponents(components);

    if (!parsedComponents.ok) {
      setError(parsedComponents.error);

      return;
    }

    const parsedOrder = parseWholeNumber(sortOrder) ?? 0;

    mutation.mutate({
      price: parsedPrice,
      sortOrder: parsedOrder,
      components: parsedComponents.components,
    });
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {variant === null
              ? `Add variant — ${product.name}`
              : `Edit variant — ${product.name}`}
          </DialogTitle>
          <DialogDescription>
            Set the price and kitchen components for this variant.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="variant-label">Label</Label>
              <Input
                id="variant-label"
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                }}
                placeholder="1/2 kg, Small box"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="variant-price">Price (Rs.)</Label>
              <Input
                id="variant-price"
                type="number"
                min={0}
                step={1}
                value={price}
                onChange={(event) => {
                  setPrice(event.target.value);
                }}
                placeholder="800"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-2 pt-2">
              <Checkbox
                id="variant-eggless"
                checked={isEggless}
                onCheckedChange={(checked) => {
                  setIsEggless(checked === true);
                }}
              />
              <Label htmlFor="variant-eggless">Eggless</Label>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Checkbox
                id="variant-active"
                checked={isActive}
                onCheckedChange={(checked) => {
                  setIsActive(checked === true);
                }}
              />
              <Label htmlFor="variant-active">Active</Label>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="variant-sort">Sort order</Label>
              <Input
                id="variant-sort"
                type="number"
                step={1}
                value={sortOrder}
                onChange={(event) => {
                  setSortOrder(event.target.value);
                }}
              />
            </div>
          </div>

          {variant === null && activeSeason !== null && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="variant-active-season"
                checked={includeInActiveSeason}
                onCheckedChange={(checked) => {
                  setIncludeInActiveSeason(checked === true);
                }}
              />
              <Label htmlFor="variant-active-season">
                Include in {activeSeason.name} menu
              </Label>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Components</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowQuickStock((prev) => !prev);
                  }}
                >
                  <PlusIcon className="size-3.5" />
                  New stock item
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddComponent}
                  disabled={stockItems.length === 0}
                >
                  <PlusIcon className="size-3.5" />
                  Add component
                </Button>
              </div>
            </div>

            {showQuickStock && (
              <QuickStockItemBox
                product={product}
                variantLabel={label}
                isEggless={isEggless}
                onCreated={handleQuickStockCreated}
                onCancel={() => {
                  setShowQuickStock(false);
                }}
              />
            )}

            <div className="space-y-2">
              {components.map((row, idx) => {
                const selectedStock = stockById.get(row.stockItemId);
                const unitLabel = selectedStock?.unit ?? "";

                return (
                  <div
                    key={row.rowKey}
                    className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <Label
                        htmlFor={`comp-item-${row.rowKey}`}
                        className="sr-only"
                      >
                        Stock item {idx + 1}
                      </Label>
                      <NativeSelect
                        id={`comp-item-${row.rowKey}`}
                        value={row.stockItemId}
                        onChange={(event) => {
                          const nextId = event.target.value;
                          const nextStock = stockById.get(nextId);

                          setComponents((prev) =>
                            prev.map((item) => {
                              if (item.rowKey !== row.rowKey) {
                                return item;
                              }

                              const shouldGuessQty =
                                item.stockItemId === "" &&
                                nextStock !== undefined;

                              return {
                                ...item,
                                stockItemId: nextId,
                                quantity: shouldGuessQty
                                  ? guessQuantityForUnit(nextStock.unit, label)
                                  : item.quantity,
                              };
                            })
                          );
                        }}
                      >
                        <option value="">Choose a stock item...</option>
                        {stockItems.map((stock) => (
                          <option key={stock.id} value={String(stock.id)}>
                            {stock.name} ({stock.unit})
                            {stock.isActive ? "" : " [Inactive]"}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>

                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor={`comp-qty-${row.rowKey}`}
                        className="sr-only"
                      >
                        Quantity {idx + 1}
                      </Label>
                      <Input
                        id={`comp-qty-${row.rowKey}`}
                        type="number"
                        min={1}
                        step={1}
                        value={row.quantity}
                        onChange={(event) => {
                          const nextQty = event.target.value;
                          setComponents((prev) =>
                            prev.map((item) =>
                              item.rowKey === row.rowKey
                                ? { ...item, quantity: nextQty }
                                : item
                            )
                          );
                        }}
                        className="w-24"
                      />
                      <span className="text-muted-foreground w-7 text-xs font-medium">
                        {unitLabel}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove component ${idx + 1}`}
                        disabled={components.length <= 1}
                        onClick={() => {
                          setComponents((prev) =>
                            prev.filter((item) => item.rowKey !== row.rowKey)
                          );
                        }}
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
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
              {mutation.isPending ? "Saving..." : "Save variant"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
