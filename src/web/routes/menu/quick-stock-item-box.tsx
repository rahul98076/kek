import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  api,
  menuQueryKeys,
  prepQueryKeys,
  readApiError,
  stockQueryKeys,
} from "@/lib/api";
import type { ProductWithVariants, StockItem } from "@/lib/api";
import { STOCK_GROUP_LABELS, STOCK_UNIT_LABELS } from "@/lib/labels";

import { STOCK_GROUPS, STOCK_UNITS } from "../../../shared/domain";
import type {
  ProductCategory,
  StockGroup,
  StockUnit,
} from "../../../shared/domain";
import { ErrorBanner, NativeSelect } from "./form-controls";

interface QuickStockItemBoxProps {
  product: ProductWithVariants;
  variantLabel: string;
  isEggless: boolean;
  onCreated: (stockItem: StockItem) => void;
  onCancel: () => void;
}

const guessStockUnit = (category: ProductCategory): StockUnit => {
  if (category === "sweet" || category === "chocolate") {
    return "g";
  }

  return "pc";
};

const guessStockGroup = (
  category: ProductCategory,
  variantLabel: string
): StockGroup => {
  if (category === "cake") {
    const lower = variantLabel.toLowerCase();

    return lower.includes("1/2") || lower.includes("half")
      ? "cake_half"
      : "cake_full";
  }

  if (category === "sweet") {
    return "sweet";
  }

  if (category === "chocolate") {
    return "chocolate";
  }

  if (category === "baked") {
    return "baked";
  }

  if (category === "drink") {
    return "drink";
  }

  return "pieces";
};

const buildSuggestedStockName = (
  product: ProductWithVariants,
  variantLabel: string,
  isEggless: boolean
): string => {
  const trimmedLabel = variantLabel.trim();

  const base =
    product.category === "cake" && trimmedLabel !== ""
      ? `${product.name} ${trimmedLabel}`
      : product.name;

  return isEggless ? `${base} (Eggless)` : base;
};

export const QuickStockItemBox = ({
  product,
  variantLabel,
  isEggless,
  onCreated,
  onCancel,
}: QuickStockItemBoxProps) => {
  const queryClient = useQueryClient();

  const [name, setName] = useState(() =>
    buildSuggestedStockName(product, variantLabel, isEggless)
  );

  const [unit, setUnit] = useState<StockUnit>(() =>
    guessStockUnit(product.category)
  );

  const [group, setGroup] = useState<StockGroup>(() =>
    guessStockGroup(product.category, variantLabel)
  );

  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const response = await api.api["stock-items"].$post({
        json: {
          name: name.trim(),
          unit,
          group,
          isEggless,
          isActive: true,
        },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not create stock item")
        );
      }

      const data = await response.json();

      return data.stockItem;
    },
    onSuccess: async (stockItem) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.stockItems }),
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      ]);
      onCreated(stockItem);
    },
    onError: (err) => {
      setError(
        err instanceof Error ? err.message : "Could not create stock item"
      );
    },
  });

  const handleCreate = () => {
    setError(null);

    if (name.trim() === "") {
      setError("Stock item name is required");

      return;
    }

    mutation.mutate();
  };

  return (
    <div className="bg-muted/40 border-border space-y-3 rounded-lg border p-3">
      <div className="text-xs font-medium">New kitchen stock item</div>
      <ErrorBanner message={error} />

      <div className="space-y-1.5">
        <Label htmlFor="quick-stock-name" className="text-xs">
          Stock item name
        </Label>
        <Input
          id="quick-stock-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          placeholder="e.g. Carrot & Walnut Cake 1/2 kg"
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="quick-stock-unit" className="text-xs">
            Unit
          </Label>
          <NativeSelect
            id="quick-stock-unit"
            value={unit}
            onChange={(event) => {
              const found = STOCK_UNITS.find(
                (entry) => entry === event.target.value
              );

              if (found !== undefined) {
                setUnit(found);
              }
            }}
          >
            {STOCK_UNITS.map((entry) => (
              <option key={entry} value={entry}>
                {STOCK_UNIT_LABELS[entry]}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="quick-stock-group" className="text-xs">
            Group
          </Label>
          <NativeSelect
            id="quick-stock-group"
            value={group}
            onChange={(event) => {
              const found = STOCK_GROUPS.find(
                (entry) => entry === event.target.value
              );

              if (found !== undefined) {
                setGroup(found);
              }
            }}
          >
            {STOCK_GROUPS.map((entry) => (
              <option key={entry} value={entry}>
                {STOCK_GROUP_LABELS[entry]}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={mutation.isPending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={mutation.isPending}
          onClick={handleCreate}
        >
          {mutation.isPending ? "Creating..." : "Create & use"}
        </Button>
      </div>
    </div>
  );
};
