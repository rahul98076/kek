import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { AlertTriangleIcon, CheckIcon } from "lucide-react";
import { useState } from "react";
import type * as React from "react";
import { z } from "zod";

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
import {
  getLargeWeightWarning,
  parseStockQuantityInput,
} from "../../../shared/stock-logic";
import type {
  LargeWeightWarning,
  ParsedStockQuantity,
  WeightInputUnit,
} from "../../../shared/stock-logic";

const BATCH_UNIT_STORAGE_KEY = "kek-batch-weight-units";

const storedBatchUnitsSchema = z.record(z.string(), z.enum(["g", "kg"]));

type StoredBatchUnits = z.infer<typeof storedBatchUnitsSchema>;

const readStoredBatchUnits = (): StoredBatchUnits => {
  try {
    const raw = window.localStorage.getItem(BATCH_UNIT_STORAGE_KEY);

    if (raw === null) {
      return {};
    }

    const parsed = storedBatchUnitsSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
};

const readStoredBatchUnit = (stockItemId: string): WeightInputUnit => {
  if (stockItemId.length === 0) {
    return "kg";
  }

  return readStoredBatchUnits()[stockItemId] ?? "kg";
};

const writeStoredBatchUnit = (
  stockItemId: string,
  unit: WeightInputUnit
): void => {
  if (stockItemId.length === 0) {
    return;
  }

  try {
    const existing = readStoredBatchUnits();
    existing[stockItemId] = unit;
    window.localStorage.setItem(
      BATCH_UNIT_STORAGE_KEY,
      JSON.stringify(existing)
    );
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
};

const makeLargeConfirmKey = (
  stockItemId: string,
  weightUnit: WeightInputUnit,
  warning: LargeWeightWarning | null
): string | null =>
  warning === null ? null : `${stockItemId}:${weightUnit}:${warning.grams}`;

const useLargeWeightConfirm = (
  stockItemId: string,
  itemUnit: StockOnHandItem["unit"] | undefined,
  weightUnit: WeightInputUnit,
  parsed: ParsedStockQuantity | null
) => {
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null);
  const warning = getLargeWeightWarning(itemUnit, weightUnit, parsed);
  const activeKey = makeLargeConfirmKey(stockItemId, weightUnit, warning);
  const confirmed = activeKey !== null && confirmedKey === activeKey;

  return {
    warning,
    confirmed,
    blocked: warning !== null && !confirmed,
    confirm: () => {
      setConfirmedKey(activeKey);
    },
    reset: () => {
      setConfirmedKey(null);
    },
  };
};

const validateConvertPayload = (input: {
  fromStockItemId: string;
  toStockItemId: string;
  fromItem: StockOnHandItem | undefined;
  toItem: StockOnHandItem | undefined;
  fromParsed: ParsedStockQuantity | null;
  toParsed: ParsedStockQuantity | null;
}) => {
  const fromId = Number(input.fromStockItemId);
  const toId = Number(input.toStockItemId);

  if (
    !Number.isInteger(fromId) ||
    fromId <= 0 ||
    input.fromItem === undefined ||
    input.fromParsed === null
  ) {
    throw new Error("Select a source stock item");
  }

  if (
    !Number.isInteger(toId) ||
    toId <= 0 ||
    input.toItem === undefined ||
    input.toParsed === null
  ) {
    throw new Error("Select a target stock item");
  }

  if (fromId === toId) {
    throw new Error("Source and target stock items must be different");
  }

  if (!input.fromParsed.ok) {
    throw new Error(`Source quantity: ${input.fromParsed.error}`);
  }

  if (!input.toParsed.ok) {
    throw new Error(`Target quantity: ${input.toParsed.error}`);
  }

  return {
    fromId,
    toId,
    fromQuantity: input.fromParsed.value,
    toQuantity: input.toParsed.value,
  };
};

const LargeWeightWarningBanner = ({
  warning,
  confirmed,
  onUseGrams,
  onConfirmKg,
}: {
  warning: LargeWeightWarning | null;
  confirmed: boolean;
  onUseGrams: () => void;
  onConfirmKg: () => void;
}) => {
  if (warning === null) {
    return null;
  }

  if (confirmed) {
    return (
      <output className="border-border bg-muted/50 text-foreground flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
        <CheckIcon className="text-primary size-3.5 shrink-0" />
        <span>Confirmed: {warning.kgDisplay} kg.</span>
      </output>
    );
  }

  let warningMessage = `That is ${warning.kgDisplay} kg. Confirm this large entry before saving.`;

  if (warning.kind === "kg_maybe_grams") {
    warningMessage =
      warning.suggestedGrams === null
        ? `That is ${warning.kgDisplay} kg. If you meant grams, switch to g and enter a whole number.`
        : `That is ${warning.kgDisplay} kg. Did you mean ${warning.kgDisplay} g?`;
  }

  return (
    <output className="block space-y-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-600/50 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="flex items-start gap-2 font-medium">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <span>{warningMessage}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {warning.kind === "kg_maybe_grams" ? (
          <Button type="button" size="sm" onClick={onUseGrams}>
            {warning.suggestedGrams === null
              ? "Switch to g"
              : `Use ${warning.kgDisplay} g`}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={onConfirmKg}>
          Yes, {warning.kgDisplay} kg is right
        </Button>
      </div>
    </output>
  );
};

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

const WeightUnitToggle = ({
  value,
  onChange,
  ariaLabel,
}: {
  value: WeightInputUnit;
  onChange: (next: WeightInputUnit) => void;
  ariaLabel: string;
}) => (
  <fieldset
    aria-label={ariaLabel}
    className="border-border bg-muted/70 inline-flex shrink-0 rounded-md border p-0.5"
  >
    {(["g", "kg"] as const).map((unit) => {
      const isActive = value === unit;

      return (
        <button
          key={unit}
          type="button"
          aria-pressed={isActive}
          onClick={() => {
            onChange(unit);
          }}
          className={cn(
            "cursor-pointer rounded-sm px-2.5 py-1 text-xs font-medium transition-colors",
            isActive
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {unit}
        </button>
      );
    })}
  </fieldset>
);

const formatGramConversionHint = (
  grams: number,
  weightUnit: WeightInputUnit
): string => {
  if (weightUnit !== "kg") {
    return "";
  }

  const absGrams = Math.abs(grams).toLocaleString("en-IN");
  const sign = grams < 0 ? "−" : "";

  return `${formatQuantity(grams, "g")} (${sign}${absGrams} g) · `;
};

interface StockQuantityInputProps {
  id: string;
  labelPrefix: string;
  toggleAriaLabel: string;
  selectedItem: StockOnHandItem | undefined;
  weightUnit: WeightInputUnit;
  onWeightUnitChange: (next: WeightInputUnit) => void;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  allowNegative?: boolean;
  parsedResult?: ParsedStockQuantity | null;
}

const StockQuantityInput = ({
  id,
  labelPrefix,
  toggleAriaLabel,
  selectedItem,
  weightUnit,
  onWeightUnitChange,
  value,
  onChange,
  placeholder,
  allowNegative = false,
  parsedResult = null,
}: StockQuantityInputProps) => {
  const isGramItem = selectedItem?.unit === "g";
  const displayUnit = isGramItem ? weightUnit : (selectedItem?.unit ?? "units");

  let inputMode: React.HTMLAttributes<HTMLInputElement>["inputMode"] =
    "numeric";

  if (allowNegative) {
    inputMode = undefined;
  } else if (isGramItem && weightUnit === "kg") {
    inputMode = "decimal";
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>
          {labelPrefix} ({displayUnit})
        </Label>
        {isGramItem ? (
          <WeightUnitToggle
            value={weightUnit}
            onChange={onWeightUnitChange}
            ariaLabel={toggleAriaLabel}
          />
        ) : null}
      </div>
      <Input
        id={id}
        type="text"
        inputMode={inputMode}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        placeholder={placeholder}
        required
      />
      {selectedItem !== undefined && parsedResult?.ok === true ? (
        <p className="text-muted-foreground text-xs tabular-nums">
          {isGramItem
            ? formatGramConversionHint(parsedResult.value, weightUnit)
            : ""}
          On hand: {formatQuantity(selectedItem.onHand, selectedItem.unit)} →{" "}
          <strong className="text-foreground">
            {formatQuantity(
              selectedItem.onHand + parsedResult.value,
              selectedItem.unit
            )}
          </strong>
        </p>
      ) : null}
    </div>
  );
};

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

  const initialIdString = initialId > 0 ? String(initialId) : "";

  const [stockItemId, setStockItemId] = useState(initialIdString);

  const [weightUnit, setWeightUnit] = useState<WeightInputUnit>(() =>
    readStoredBatchUnit(initialIdString)
  );

  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [confirmedLargeKey, setConfirmedLargeKey] = useState<string | null>(
    null
  );

  const selectedItem = items.find((item) => String(item.id) === stockItemId);

  const parsedResult =
    selectedItem === undefined
      ? null
      : parseStockQuantityInput(quantity, selectedItem.unit, weightUnit);

  const largeWarning = getLargeWeightWarning(
    selectedItem?.unit,
    weightUnit,
    parsedResult
  );

  const activeLargeKey = makeLargeConfirmKey(
    stockItemId,
    weightUnit,
    largeWarning
  );

  const isLargeConfirmed =
    activeLargeKey !== null && confirmedLargeKey === activeLargeKey;

  const isBlockedByLargeWarning = largeWarning !== null && !isLargeConfirmed;

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedId = Number(stockItemId);

      if (
        !Number.isInteger(parsedId) ||
        parsedId <= 0 ||
        selectedItem === undefined ||
        parsedResult === null
      ) {
        throw new Error("Select a stock item");
      }

      if (!parsedResult.ok) {
        throw new Error(parsedResult.error);
      }

      const res = await api.api.stock.batch.$post({
        json: {
          stockItemId: parsedId,
          quantity: parsedResult.value,
          note: note.trim() || null,
          confirmLarge: isLargeConfirmed ? true : undefined,
        },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not log batch"));
      }

      return await res.json();
    },
    onSuccess: async () => {
      if (selectedItem?.unit === "g") {
        writeStoredBatchUnit(stockItemId, weightUnit);
      }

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

    if (isBlockedByLargeWarning) {
      return;
    }

    setError(null);
    mutation.mutate();
  };

  let batchPlaceholder = "e.g. 6";

  if (selectedItem?.unit === "g") {
    batchPlaceholder = weightUnit === "kg" ? "e.g. 3.4 or 0.9" : "e.g. 900";
  }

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
                const nextId = event.target.value;
                setStockItemId(nextId);
                setWeightUnit(readStoredBatchUnit(nextId));
                setConfirmedLargeKey(null);
              }}
              required
            >
              <StockItemOptions items={items} />
            </NativeSelect>
          </div>

          <StockQuantityInput
            id="batch-quantity"
            labelPrefix="Quantity"
            toggleAriaLabel="Batch weight unit"
            selectedItem={selectedItem}
            weightUnit={weightUnit}
            onWeightUnitChange={(nextUnit) => {
              setWeightUnit(nextUnit);
              writeStoredBatchUnit(stockItemId, nextUnit);
              setConfirmedLargeKey(null);
            }}
            value={quantity}
            onChange={(nextValue) => {
              setQuantity(nextValue);
              setConfirmedLargeKey(null);
            }}
            placeholder={batchPlaceholder}
            parsedResult={parsedResult}
          />

          <LargeWeightWarningBanner
            warning={largeWarning}
            confirmed={isLargeConfirmed}
            onUseGrams={() => {
              setWeightUnit("g");
              writeStoredBatchUnit(stockItemId, "g");

              if (
                largeWarning !== null &&
                largeWarning.suggestedGrams !== null
              ) {
                setQuantity(String(largeWarning.suggestedGrams));
              }

              setConfirmedLargeKey(null);
            }}
            onConfirmKg={() => {
              setConfirmedLargeKey(activeLargeKey);
            }}
          />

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
            <Button
              type="submit"
              disabled={mutation.isPending || isBlockedByLargeWarning}
            >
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

  const [weightUnit, setWeightUnit] = useState<WeightInputUnit>("g");
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [confirmedLargeKey, setConfirmedLargeKey] = useState<string | null>(
    null
  );

  const selectedItem = items.find((item) => String(item.id) === stockItemId);

  const parsedResult =
    selectedItem === undefined
      ? null
      : parseStockQuantityInput(delta, selectedItem.unit, weightUnit, {
          allowNegative: true,
        });

  const largeWarning = getLargeWeightWarning(
    selectedItem?.unit,
    weightUnit,
    parsedResult
  );

  const activeLargeKey = makeLargeConfirmKey(
    stockItemId,
    weightUnit,
    largeWarning
  );

  const isLargeConfirmed =
    activeLargeKey !== null && confirmedLargeKey === activeLargeKey;

  const isBlockedByLargeWarning = largeWarning !== null && !isLargeConfirmed;

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedId = Number(stockItemId);

      if (
        !Number.isInteger(parsedId) ||
        parsedId <= 0 ||
        selectedItem === undefined ||
        parsedResult === null
      ) {
        throw new Error("Select a stock item");
      }

      if (!parsedResult.ok) {
        throw new Error(parsedResult.error);
      }

      const trimmedNote = note.trim();

      if (trimmedNote.length === 0) {
        throw new Error("Note is required for stock adjustments");
      }

      const res = await api.api.stock.adjust.$post({
        json: {
          stockItemId: parsedId,
          delta: parsedResult.value,
          note: trimmedNote,
          confirmLarge: isLargeConfirmed ? true : undefined,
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

    if (isBlockedByLargeWarning) {
      return;
    }

    setError(null);
    mutation.mutate();
  };

  let adjustPlaceholder = "e.g. -1 or 2";

  if (selectedItem?.unit === "g") {
    adjustPlaceholder =
      weightUnit === "kg" ? "e.g. -0.35 or 1.2" : "e.g. -100 or 250";
  }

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
                setConfirmedLargeKey(null);
              }}
              required
            >
              <StockItemOptions items={items} />
            </NativeSelect>
          </div>

          <StockQuantityInput
            id="adjust-delta"
            labelPrefix="Adjustment"
            toggleAriaLabel="Adjustment weight unit"
            selectedItem={selectedItem}
            weightUnit={weightUnit}
            onWeightUnitChange={(nextUnit) => {
              setWeightUnit(nextUnit);
              setConfirmedLargeKey(null);
            }}
            value={delta}
            onChange={(nextValue) => {
              setDelta(nextValue);
              setConfirmedLargeKey(null);
            }}
            placeholder={adjustPlaceholder}
            allowNegative
            parsedResult={parsedResult}
          />

          <LargeWeightWarningBanner
            warning={largeWarning}
            confirmed={isLargeConfirmed}
            onUseGrams={() => {
              setWeightUnit("g");

              if (
                largeWarning !== null &&
                largeWarning.suggestedGrams !== null
              ) {
                setDelta(String(largeWarning.suggestedGrams));
              }

              setConfirmedLargeKey(null);
            }}
            onConfirmKg={() => {
              setConfirmedLargeKey(activeLargeKey);
            }}
          />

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
            <Button
              type="submit"
              disabled={mutation.isPending || isBlockedByLargeWarning}
            >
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

  const [fromWeightUnit, setFromWeightUnit] = useState<WeightInputUnit>("g");
  const [fromQuantity, setFromQuantity] = useState("1");

  const [toStockItemId, setToStockItemId] = useState(
    defaultTo > 0 ? String(defaultTo) : ""
  );

  const [toWeightUnit, setToWeightUnit] = useState<WeightInputUnit>("g");
  const [toQuantity, setToQuantity] = useState("2");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fromItem = items.find((item) => String(item.id) === fromStockItemId);
  const toItem = items.find((item) => String(item.id) === toStockItemId);

  const fromParsed =
    fromItem === undefined
      ? null
      : parseStockQuantityInput(fromQuantity, fromItem.unit, fromWeightUnit);

  const toParsed =
    toItem === undefined
      ? null
      : parseStockQuantityInput(toQuantity, toItem.unit, toWeightUnit);

  const fromLarge = useLargeWeightConfirm(
    fromStockItemId,
    fromItem?.unit,
    fromWeightUnit,
    fromParsed
  );

  const toLarge = useLargeWeightConfirm(
    toStockItemId,
    toItem?.unit,
    toWeightUnit,
    toParsed
  );

  const isBlockedByLargeWarning = fromLarge.blocked || toLarge.blocked;

  const mutation = useMutation({
    mutationFn: async () => {
      const validated = validateConvertPayload({
        fromStockItemId,
        toStockItemId,
        fromItem,
        toItem,
        fromParsed,
        toParsed,
      });

      const res = await api.api.stock.convert.$post({
        json: {
          fromStockItemId: validated.fromId,
          fromQuantity: validated.fromQuantity,
          toStockItemId: validated.toId,
          toQuantity: validated.toQuantity,
          note: note.trim() || null,
          confirmLarge:
            fromLarge.confirmed || toLarge.confirmed ? true : undefined,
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

    if (isBlockedByLargeWarning) {
      return;
    }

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

          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="convert-from-item">From item (−)</Label>
                <NativeSelect
                  id="convert-from-item"
                  value={fromStockItemId}
                  onChange={(event) => {
                    const nextFrom = event.target.value;
                    setFromStockItemId(nextFrom);
                    fromLarge.reset();

                    if (nextFrom === toStockItemId) {
                      const fallback = items.find(
                        (item) => String(item.id) !== nextFrom
                      );

                      setToStockItemId(
                        fallback === undefined ? "" : String(fallback.id)
                      );
                      toLarge.reset();
                    }
                  }}
                  required
                >
                  <StockItemOptions items={items} />
                </NativeSelect>
              </div>
              <StockQuantityInput
                id="convert-from-qty"
                labelPrefix="Qty"
                toggleAriaLabel="Source weight unit"
                selectedItem={fromItem}
                weightUnit={fromWeightUnit}
                onWeightUnitChange={(nextUnit) => {
                  setFromWeightUnit(nextUnit);
                  fromLarge.reset();
                }}
                value={fromQuantity}
                onChange={(nextValue) => {
                  setFromQuantity(nextValue);
                  fromLarge.reset();
                }}
                placeholder={fromWeightUnit === "kg" ? "e.g. 1.5" : "e.g. 1"}
              />
            </div>
            <LargeWeightWarningBanner
              warning={fromLarge.warning}
              confirmed={fromLarge.confirmed}
              onUseGrams={() => {
                setFromWeightUnit("g");

                if (
                  fromLarge.warning !== null &&
                  fromLarge.warning.suggestedGrams !== null
                ) {
                  setFromQuantity(String(fromLarge.warning.suggestedGrams));
                }

                fromLarge.reset();
              }}
              onConfirmKg={() => {
                fromLarge.confirm();
              }}
            />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="convert-to-item">To item (+)</Label>
                <NativeSelect
                  id="convert-to-item"
                  value={toStockItemId}
                  onChange={(event) => {
                    setToStockItemId(event.target.value);
                    toLarge.reset();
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
              <StockQuantityInput
                id="convert-to-qty"
                labelPrefix="Qty"
                toggleAriaLabel="Target weight unit"
                selectedItem={toItem}
                weightUnit={toWeightUnit}
                onWeightUnitChange={(nextUnit) => {
                  setToWeightUnit(nextUnit);
                  toLarge.reset();
                }}
                value={toQuantity}
                onChange={(nextValue) => {
                  setToQuantity(nextValue);
                  toLarge.reset();
                }}
                placeholder={toWeightUnit === "kg" ? "e.g. 0.85" : "e.g. 2"}
              />
            </div>
            <LargeWeightWarningBanner
              warning={toLarge.warning}
              confirmed={toLarge.confirmed}
              onUseGrams={() => {
                setToWeightUnit("g");

                if (
                  toLarge.warning !== null &&
                  toLarge.warning.suggestedGrams !== null
                ) {
                  setToQuantity(String(toLarge.warning.suggestedGrams));
                }

                toLarge.reset();
              }}
              onConfirmKg={() => {
                toLarge.confirm();
              }}
            />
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
            <Button
              type="submit"
              disabled={mutation.isPending || isBlockedByLargeWarning}
            >
              {mutation.isPending ? "Converting..." : "Convert stock"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
