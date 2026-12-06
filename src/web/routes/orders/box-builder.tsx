import {
  CalculatorIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StockItem } from "@/lib/api";
import { formatQuantity, formatRupees } from "@/lib/format";
import { NativeSelect } from "@/routes/menu/form-controls";

import { splitGrams, suggestCustomBoxPrice } from "../../../shared/money";
import {
  applyEgglessSwap,
  buildEgglessCounterpartMap,
  parsePositiveInt,
} from "./order-form-types";
import type { DraftComponent } from "./order-form-types";

interface BoxBuilderProps {
  lineKey: string;
  components: readonly DraftComponent[];
  stockItems: readonly StockItem[];
  disabled: boolean;
  onChangeComponents: (next: DraftComponent[]) => void;
  onApplySuggestedPrice: (price: number) => void;
}

export const BoxBuilder = ({
  lineKey,
  components,
  stockItems,
  disabled,
  onChangeComponents,
  onApplySuggestedPrice,
}: BoxBuilderProps) => {
  const [selectedStockId, setSelectedStockId] = useState("");
  const [splitTotalGrams, setSplitTotalGrams] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const stockMap = useMemo(
    () => new Map(stockItems.map((item) => [item.id, item])),
    [stockItems]
  );

  const usedIds = useMemo(
    () => new Set(components.map((item) => item.stockItemId)),
    [components]
  );

  const availableStockItems = useMemo(
    () => stockItems.filter((item) => item.isActive && !usedIds.has(item.id)),
    [stockItems, usedIds]
  );

  const egglessCounterpartMap = useMemo(
    () => buildEgglessCounterpartMap(stockItems),
    [stockItems]
  );

  const canEgglessSwap = useMemo(
    () =>
      components.some((component) =>
        egglessCounterpartMap.has(component.stockItemId)
      ),
    [components, egglessCounterpartMap]
  );

  const gramComponentCount = useMemo(
    () =>
      components.filter(
        (component) => stockMap.get(component.stockItemId)?.unit === "g"
      ).length,
    [components, stockMap]
  );

  const handleAddComponent = () => {
    const id = Number(selectedStockId);

    if (!Number.isInteger(id) || id <= 0 || usedIds.has(id)) {
      return;
    }

    const item = stockMap.get(id);
    const defaultQty = item?.unit === "g" ? 100 : 1;

    onChangeComponents([
      ...components,
      {
        stockItemId: id,
        quantityPerUnit: defaultQty,
        quantityText: String(defaultQty),
      },
    ]);
    setSelectedStockId("");
    setFeedback(null);
  };

  const handleEgglessSwap = () => {
    const result = applyEgglessSwap(components, egglessCounterpartMap);
    onChangeComponents(result.components);
    setFeedback(
      result.swappedCount > 0
        ? `Swapped ${result.swappedCount} ${result.swappedCount === 1 ? "component" : "components"} to eggless.`
        : "No components had an eggless counterpart to swap."
    );
  };

  const handleSuggestPrice = () => {
    if (components.some((component) => component.quantityPerUnit < 1)) {
      setFeedback("Enter 1 or more for every component first.");

      return;
    }

    const pricedInputs = components.map((component) => {
      const item = stockMap.get(component.stockItemId);

      return {
        quantity: component.quantityPerUnit,
        refPrice: item?.refPrice ?? null,
        refQty: item?.refQty ?? null,
      };
    });

    const result = suggestCustomBoxPrice(pricedInputs);

    if (result.pricedCount === 0) {
      setFeedback("None of the selected components have a reference price.");

      return;
    }

    onApplySuggestedPrice(result.suggestedPrice);

    if (result.skippedCount > 0) {
      setFeedback(
        `Suggested ${formatRupees(result.suggestedPrice)} (${result.skippedCount} ${result.skippedCount === 1 ? "component" : "components"} skipped without a reference price).`
      );
    } else {
      setFeedback(
        `Suggested price set to ${formatRupees(result.suggestedPrice)}.`
      );
    }
  };

  const handleSplitGrams = () => {
    const total = Math.trunc(Number(splitTotalGrams));

    if (!Number.isInteger(total) || total < gramComponentCount) {
      setFeedback(
        `Enter at least ${gramComponentCount} g to split across gram items.`
      );

      return;
    }

    const parts = splitGrams(total, gramComponentCount);
    let gramIndex = 0;

    const updated = components.map((component) => {
      const item = stockMap.get(component.stockItemId);

      if (item?.unit !== "g") {
        return component;
      }

      const nextQty = parts[gramIndex] ?? component.quantityPerUnit;
      gramIndex += 1;

      return {
        ...component,
        quantityPerUnit: nextQty,
        quantityText: String(nextQty),
      };
    });

    onChangeComponents(updated);
    setSplitTotalGrams("");
    setFeedback(
      `Split ${formatQuantity(total, "g")} across ${gramComponentCount} gram items.`
    );
  };

  return (
    <div className="border-border bg-muted/20 space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide uppercase">
          Box contents (per unit)
        </span>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || !canEgglessSwap}
            onClick={handleEgglessSwap}
          >
            <SparklesIcon className="size-3.5" />
            Eggless swap
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || components.length === 0}
            onClick={handleSuggestPrice}
          >
            <CalculatorIcon className="size-3.5" />
            Suggest price
          </Button>
        </div>
      </div>

      {components.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          Add stock items below to define what goes into this box.
        </p>
      ) : (
        <div className="space-y-2">
          {components.map((component, index) => {
            const item = stockMap.get(component.stockItemId);
            const unit = item?.unit ?? "g";

            return (
              <div
                key={component.stockItemId}
                className="flex flex-wrap items-center gap-2 text-sm"
              >
                <span className="min-w-[160px] flex-1">
                  {item?.name ?? `Stock #${component.stockItemId}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <Label
                    htmlFor={`${lineKey}-comp-${component.stockItemId}`}
                    className="sr-only"
                  >
                    Quantity for {item?.name ?? component.stockItemId}
                  </Label>
                  <Input
                    id={`${lineKey}-comp-${component.stockItemId}`}
                    type="text"
                    inputMode="numeric"
                    disabled={disabled}
                    className="h-8 w-24 tabular-nums"
                    value={
                      component.quantityText ??
                      String(component.quantityPerUnit)
                    }
                    onChange={(event) => {
                      const raw = event.target.value;
                      const parsed = parsePositiveInt(raw);

                      const next = components.map((entry, idx) =>
                        idx === index
                          ? {
                              ...entry,
                              quantityText: raw,
                              quantityPerUnit: parsed ?? 0,
                            }
                          : entry
                      );

                      onChangeComponents(next);
                    }}
                  />
                  <span className="text-muted-foreground w-14 text-xs tabular-nums">
                    {component.quantityPerUnit > 0
                      ? formatQuantity(component.quantityPerUnit, unit)
                      : "Invalid"}
                  </span>
                  {disabled ? null : (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove ${item?.name ?? "component"}`}
                      onClick={() => {
                        onChangeComponents(
                          components.filter((_, idx) => idx !== index)
                        );
                      }}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {disabled ? null : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[180px] flex-1 space-y-1">
            <Label htmlFor={`${lineKey}-add-stock`} className="text-xs">
              Add component
            </Label>
            <NativeSelect
              id={`${lineKey}-add-stock`}
              value={selectedStockId}
              onChange={(event) => {
                setSelectedStockId(event.target.value);
              }}
            >
              <option value="">Choose stock item...</option>
              {availableStockItems.map((item) => (
                <option key={item.id} value={String(item.id)}>
                  {item.name} ({item.unit})
                </option>
              ))}
            </NativeSelect>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={selectedStockId.length === 0}
            onClick={handleAddComponent}
          >
            <PlusIcon className="size-3.5" />
            Add
          </Button>
        </div>
      )}

      {!disabled && gramComponentCount >= 2 ? (
        <div className="border-border flex flex-wrap items-end gap-2 border-t pt-2">
          <div className="space-y-1">
            <Label htmlFor={`${lineKey}-split-grams`} className="text-xs">
              Split grams evenly across {gramComponentCount} gram items
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id={`${lineKey}-split-grams`}
                type="number"
                min={gramComponentCount}
                step={1}
                placeholder="Total g (e.g. 75)"
                className="h-8 w-36"
                value={splitTotalGrams}
                onChange={(event) => {
                  setSplitTotalGrams(event.target.value);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={splitTotalGrams.trim().length === 0}
                onClick={handleSplitGrams}
              >
                Split
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {feedback === null ? null : (
        <p className="text-muted-foreground text-xs">{feedback}</p>
      )}
    </div>
  );
};
