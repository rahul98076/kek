import { MinusIcon, PackagePlusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useMemo, useState } from "react";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  ProductWithVariants,
  StockItem,
  VariantWithComponents,
} from "@/lib/api";
import { formatRupees } from "@/lib/format";
import { PRODUCT_CATEGORY_LABELS } from "@/lib/labels";
import { NativeSelect } from "@/routes/menu/form-controls";

import { PRODUCT_CATEGORIES } from "../../../shared/domain";
import type { ProductCategory } from "../../../shared/domain";
import { formatLineWeightSummary } from "../../../shared/format";
import { formatVariantSnapshotName } from "../../../shared/order-logic";
import { BoxBuilder } from "./box-builder";
import {
  createCustomBoxFromTemplate,
  createCustomBoxLine,
  createCustomItemLine,
  createLineFromVariant,
  parseOptionalNonNegInt,
  parsePositiveInt,
} from "./order-form-types";
import type { DraftLine } from "./order-form-types";

interface LineItemEditorProps {
  lines: readonly DraftLine[];
  products: readonly ProductWithVariants[];
  stockItems: readonly StockItem[];
  hasSelectedSeason: boolean;
  seasonVariantIds: ReadonlySet<number>;
  lockItems: boolean;
  lockPrices: boolean;
  lockNotes: boolean;
  onChangeLines: (next: DraftLine[]) => void;
}

interface VariantOption {
  variantId: number;
  label: string;
  product: ProductWithVariants;
  variant: VariantWithComponents;
}

interface VariantOptionGroup {
  category: ProductCategory;
  label: string;
  options: VariantOption[];
}

interface GroupedVariantOptions {
  seasonGroups: VariantOptionGroup[];
  otherGroups: VariantOptionGroup[];
  hasOffSeasonVariants: boolean;
  boxTemplates: VariantOption[];
  variantLookup: Map<
    number,
    { product: ProductWithVariants; variant: VariantWithComponents }
  >;
}

const buildGroupedVariantOptions = (
  products: readonly ProductWithVariants[],
  hasSelectedSeason: boolean,
  seasonVariantIds: ReadonlySet<number>,
  includeOffSeason: boolean
): GroupedVariantOptions => {
  const seasonByCategory = new Map<ProductCategory, VariantOption[]>();
  const otherByCategory = new Map<ProductCategory, VariantOption[]>();

  const variantLookup = new Map<
    number,
    { product: ProductWithVariants; variant: VariantWithComponents }
  >();

  const boxTemplates: VariantOption[] = [];
  let hasOffSeasonVariants = false;

  for (const product of products) {
    if (!product.isActive) {
      continue;
    }

    for (const variant of product.variants) {
      if (!variant.isActive) {
        continue;
      }

      variantLookup.set(variant.id, { product, variant });

      const option: VariantOption = {
        variantId: variant.id,
        label: `${formatVariantSnapshotName(product.name, variant.label, variant.isEggless)} — ${formatRupees(variant.price)}`,
        product,
        variant,
      };

      if (product.category === "box" && variant.components.length > 0) {
        boxTemplates.push(option);
      }

      const isOnSeason = !hasSelectedSeason || seasonVariantIds.has(variant.id);

      if (isOnSeason) {
        const list = seasonByCategory.get(product.category) ?? [];
        list.push(option);
        seasonByCategory.set(product.category, list);
      } else {
        hasOffSeasonVariants = true;

        if (includeOffSeason) {
          const list = otherByCategory.get(product.category) ?? [];
          list.push(option);
          otherByCategory.set(product.category, list);
        }
      }
    }
  }

  const seasonGroups: VariantOptionGroup[] = [];
  const otherGroups: VariantOptionGroup[] = [];

  for (const category of PRODUCT_CATEGORIES) {
    const seasonOptions = seasonByCategory.get(category);

    if (seasonOptions !== undefined && seasonOptions.length > 0) {
      seasonGroups.push({
        category,
        label: PRODUCT_CATEGORY_LABELS[category],
        options: seasonOptions,
      });
    }

    const otherOptions = otherByCategory.get(category);

    if (otherOptions !== undefined && otherOptions.length > 0) {
      otherGroups.push({
        category,
        label: `${PRODUCT_CATEGORY_LABELS[category]} (other active)`,
        options: otherOptions,
      });
    }
  }

  return {
    seasonGroups,
    otherGroups,
    hasOffSeasonVariants,
    boxTemplates,
    variantLookup,
  };
};

const findEgglessToggleCounterpart = (
  line: DraftLine,
  products: readonly ProductWithVariants[]
): { product: ProductWithVariants; variant: VariantWithComponents } | null => {
  if (line.variantId === null) {
    return null;
  }

  for (const product of products) {
    const current = product.variants.find((item) => item.id === line.variantId);

    if (current === undefined) {
      continue;
    }

    const counterpart = product.variants.find(
      (item) =>
        item.isActive &&
        item.label === current.label &&
        item.isEggless !== current.isEggless
    );

    if (counterpart !== undefined) {
      return { product, variant: counterpart };
    }

    return null;
  }

  return null;
};

interface LineQuantityFieldProps {
  line: DraftLine;
  lockItems: boolean;
  weightSummary: string | null;
  onUpdate: (next: DraftLine) => void;
}

const LineQuantityField = ({
  line,
  lockItems,
  weightSummary,
  onUpdate,
}: LineQuantityFieldProps) => {
  const parsedQuantity = parsePositiveInt(line.quantityText);
  const currentForStep = parsedQuantity ?? line.quantity;

  const setStepQuantity = (next: number) => {
    onUpdate({ ...line, quantity: next, quantityText: String(next) });
  };

  return (
    <div className="space-y-1">
      <Label htmlFor={`${line.key}-qty`} className="text-xs">
        Quantity
      </Label>
      <div className="flex items-center gap-1">
        {lockItems ? null : (
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="shrink-0"
            aria-label={`Decrease quantity for ${line.nameSnapshot || "item"}`}
            disabled={currentForStep <= 1}
            onClick={() => {
              setStepQuantity(Math.max(1, currentForStep - 1));
            }}
          >
            <MinusIcon className="size-3.5" />
          </Button>
        )}
        <Input
          id={`${line.key}-qty`}
          type="text"
          inputMode="numeric"
          disabled={lockItems}
          className="text-center tabular-nums"
          value={line.quantityText}
          onChange={(event) => {
            const raw = event.target.value;
            const parsed = parsePositiveInt(raw);

            onUpdate({
              ...line,
              quantityText: raw,
              quantity: parsed ?? 0,
            });
          }}
        />
        {lockItems ? null : (
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="shrink-0"
            aria-label={`Increase quantity for ${line.nameSnapshot || "item"}`}
            onClick={() => {
              setStepQuantity((parsedQuantity ?? 0) + 1);
            }}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        )}
      </div>
      {parsedQuantity === null ? (
        <p className="text-destructive text-xs">Enter 1 or more</p>
      ) : null}
      {weightSummary === null ? null : (
        <p className="text-muted-foreground text-xs font-medium tabular-nums">
          {weightSummary}
        </p>
      )}
    </div>
  );
};

interface SingleLineCardProps {
  line: DraftLine;
  products: readonly ProductWithVariants[];
  stockItems: readonly StockItem[];
  lockItems: boolean;
  lockPrices: boolean;
  lockNotes: boolean;
  onUpdate: (next: DraftLine) => void;
  onRemove: () => void;
}

interface LineHeaderControlsProps {
  line: DraftLine;
  counterpart: {
    product: ProductWithVariants;
    variant: VariantWithComponents;
  } | null;
  isCustomOneOff: boolean;
  showBoxBuilder: boolean;
  lockItems: boolean;
  onUpdate: (next: DraftLine) => void;
  onExpandComponents: () => void;
}

const LineHeaderControls = ({
  line,
  counterpart,
  isCustomOneOff,
  showBoxBuilder,
  lockItems,
  onUpdate,
  onExpandComponents,
}: LineHeaderControlsProps) => (
  <div className="flex flex-wrap items-center gap-2">
    {line.isCustomBox ? <Badge variant="secondary">Custom box</Badge> : null}
    {isCustomOneOff ? <Badge variant="outline">Custom item</Badge> : null}

    {counterpart !== null && !lockItems ? (
      <label
        htmlFor={`${line.key}-eggless`}
        className="flex cursor-pointer items-center gap-1.5 text-xs"
      >
        <Checkbox
          id={`${line.key}-eggless`}
          checked={line.isEggless}
          onCheckedChange={() => {
            onUpdate({
              ...line,
              variantId: counterpart.variant.id,
              isEggless: counterpart.variant.isEggless,
              nameSnapshot: formatVariantSnapshotName(
                counterpart.product.name,
                counterpart.variant.label,
                counterpart.variant.isEggless
              ),
              components: counterpart.variant.components.map((component) => ({
                stockItemId: component.stockItemId,
                quantityPerUnit: component.quantity,
              })),
            });
          }}
        />
        <span>Eggless</span>
      </label>
    ) : null}

    {line.variantId === null && !lockItems ? (
      <label
        htmlFor={`${line.key}-custom-eggless`}
        className="flex cursor-pointer items-center gap-1.5 text-xs"
      >
        <Checkbox
          id={`${line.key}-custom-eggless`}
          checked={line.isEggless}
          onCheckedChange={(checked) => {
            onUpdate({ ...line, isEggless: checked === true });
          }}
        />
        <span>Eggless</span>
      </label>
    ) : null}

    {isCustomOneOff && !lockItems && !showBoxBuilder ? (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 px-2 text-xs"
        onClick={onExpandComponents}
      >
        + Add stock components
      </Button>
    ) : null}
  </div>
);

const SingleLineCard = ({
  line,
  products,
  stockItems,
  lockItems,
  lockPrices,
  lockNotes,
  onUpdate,
  onRemove,
}: SingleLineCardProps) => {
  const [componentsExpanded, setComponentsExpanded] = useState(
    line.components.length > 0
  );

  const counterpart = useMemo(
    () => findEgglessToggleCounterpart(line, products),
    [line, products]
  );

  const isCustomOneOff = line.variantId === null && !line.isCustomBox;

  const showBoxBuilder =
    line.isCustomBox ||
    line.category === "box" ||
    line.components.length > 1 ||
    (isCustomOneOff && (componentsExpanded || line.components.length > 0));

  const isCustomNameEditable = line.variantId === null;

  const weightSummary = useMemo(() => {
    const resolvedComponents = line.components.flatMap((component) => {
      const stockItem = stockItems.find(
        (item) => item.id === component.stockItemId
      );

      if (stockItem === undefined) {
        return [];
      }

      return [
        {
          quantityPerUnit: component.quantityPerUnit,
          unit: stockItem.unit,
          group: stockItem.group,
        },
      ];
    });

    if (resolvedComponents.length !== line.components.length) {
      return null;
    }

    return formatLineWeightSummary({
      quantity: line.quantity,
      isBox: line.category === "box",
      isCustomBox: line.isCustomBox,
      components: resolvedComponents,
    });
  }, [
    line.category,
    line.components,
    line.isCustomBox,
    line.quantity,
    stockItems,
  ]);

  return (
    <div className="border-border space-y-3 rounded-lg border p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-[200px] flex-1 space-y-1.5">
          {isCustomNameEditable ? (
            <div className="space-y-1">
              <Label htmlFor={`${line.key}-name`} className="text-xs">
                {line.isCustomBox ? "Custom box name" : "Custom item name"}
              </Label>
              <Input
                id={`${line.key}-name`}
                disabled={lockItems}
                value={line.nameSnapshot}
                onChange={(event) => {
                  onUpdate({ ...line, nameSnapshot: event.target.value });
                }}
                placeholder="e.g. Custom 1.5 kg Gift Box"
                required
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{line.nameSnapshot}</span>
              {line.isEggless ? <EgglessBadge /> : null}
            </div>
          )}

          <LineHeaderControls
            line={line}
            counterpart={counterpart}
            isCustomOneOff={isCustomOneOff}
            showBoxBuilder={showBoxBuilder}
            lockItems={lockItems}
            onUpdate={onUpdate}
            onExpandComponents={() => {
              setComponentsExpanded(true);
            }}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">
            {formatRupees(line.quantity * line.unitPrice)}
          </span>
          {lockItems ? null : (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Remove ${line.nameSnapshot || "item"}`}
              onClick={onRemove}
            >
              <Trash2Icon className="size-4" />
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <LineQuantityField
          line={line}
          lockItems={lockItems}
          weightSummary={weightSummary}
          onUpdate={onUpdate}
        />

        <div className="space-y-1">
          <Label htmlFor={`${line.key}-price`} className="text-xs">
            Unit price (Rs.)
          </Label>
          <Input
            id={`${line.key}-price`}
            type="text"
            inputMode="numeric"
            disabled={lockPrices}
            value={line.unitPriceText}
            onChange={(event) => {
              const raw = event.target.value;
              const parsed = parseOptionalNonNegInt(raw);
              onUpdate({
                ...line,
                unitPriceText: raw,
                unitPrice: parsed ?? 0,
              });
            }}
          />
          {parseOptionalNonNegInt(line.unitPriceText) === null ? (
            <p className="text-destructive text-xs">
              Enter a whole number of rupees
            </p>
          ) : null}
        </div>

        <div className="col-span-2 space-y-1">
          <Label htmlFor={`${line.key}-notes`} className="text-xs">
            Line note (optional)
          </Label>
          <Input
            id={`${line.key}-notes`}
            disabled={lockNotes}
            value={line.notes}
            onChange={(event) => {
              onUpdate({ ...line, notes: event.target.value });
            }}
            placeholder="e.g. No rum, gift wrap, message on cake"
          />
        </div>
      </div>

      {showBoxBuilder ? (
        <BoxBuilder
          lineKey={line.key}
          components={line.components}
          stockItems={stockItems}
          disabled={lockItems}
          onChangeComponents={(nextComponents) => {
            onUpdate({ ...line, components: nextComponents });
          }}
          onApplySuggestedPrice={(suggestedPrice) => {
            if (!lockPrices) {
              onUpdate({
                ...line,
                unitPrice: suggestedPrice,
                unitPriceText: String(suggestedPrice),
              });
            }
          }}
        />
      ) : null}
    </div>
  );
};

export const LineItemEditor = ({
  lines,
  products,
  stockItems,
  hasSelectedSeason,
  seasonVariantIds,
  lockItems,
  lockPrices,
  lockNotes,
  onChangeLines,
}: LineItemEditorProps) => {
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [showOtherActive, setShowOtherActive] = useState(false);

  const {
    seasonGroups,
    otherGroups,
    hasOffSeasonVariants,
    boxTemplates,
    variantLookup,
  } = useMemo(
    () =>
      buildGroupedVariantOptions(
        products,
        hasSelectedSeason,
        seasonVariantIds,
        showOtherActive
      ),
    [products, hasSelectedSeason, seasonVariantIds, showOtherActive]
  );

  const visibleVariantIds = useMemo(() => {
    const ids = new Set<number>();

    for (const group of seasonGroups) {
      for (const option of group.options) {
        ids.add(option.variantId);
      }
    }

    for (const group of otherGroups) {
      for (const option of group.options) {
        ids.add(option.variantId);
      }
    }

    return ids;
  }, [seasonGroups, otherGroups]);

  const effectiveSelectedVariantId =
    selectedVariantId.length > 0 &&
    visibleVariantIds.has(Number(selectedVariantId))
      ? selectedVariantId
      : "";

  const handleAddVariant = () => {
    const id = Number(effectiveSelectedVariantId);

    if (!visibleVariantIds.has(id)) {
      return;
    }

    const entry = variantLookup.get(id);

    if (entry === undefined) {
      return;
    }

    onChangeLines([
      ...lines,
      createLineFromVariant(entry.product, entry.variant),
    ]);
    setSelectedVariantId("");
  };

  const handleAddCustomBoxFromTemplate = () => {
    const id = Number(selectedTemplateId);
    const entry = variantLookup.get(id);

    if (entry === undefined) {
      return;
    }

    onChangeLines([
      ...lines,
      createCustomBoxFromTemplate(entry.product, entry.variant),
    ]);
    setSelectedTemplateId("");
  };

  return (
    <div className="space-y-4">
      {lockItems ? null : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[240px] flex-1 space-y-1">
              <Label htmlFor="add-variant-select" className="text-xs">
                Add menu item
              </Label>
              <NativeSelect
                id="add-variant-select"
                value={effectiveSelectedVariantId}
                onChange={(event) => {
                  setSelectedVariantId(event.target.value);
                }}
              >
                <option value="">Choose an item from the menu...</option>
                {seasonGroups.map((group) => (
                  <optgroup
                    key={`season-${group.category}`}
                    label={group.label}
                  >
                    {group.options.map((option) => (
                      <option
                        key={option.variantId}
                        value={String(option.variantId)}
                      >
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {otherGroups.map((group) => (
                  <optgroup key={`other-${group.category}`} label={group.label}>
                    {group.options.map((option) => (
                      <option
                        key={option.variantId}
                        value={String(option.variantId)}
                      >
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </NativeSelect>
            </div>

            <Button
              type="button"
              disabled={effectiveSelectedVariantId.length === 0}
              onClick={handleAddVariant}
            >
              <PlusIcon className="size-4" />
              Add item
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onChangeLines([...lines, createCustomBoxLine()]);
                }}
              >
                <PackagePlusIcon className="size-3.5" />
                Add empty custom box
              </Button>

              {boxTemplates.length > 0 ? (
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="custom-box-template" className="sr-only">
                    Custom box template
                  </Label>
                  <NativeSelect
                    id="custom-box-template"
                    className="h-8 w-auto min-w-[180px] text-xs"
                    value={selectedTemplateId}
                    onChange={(event) => {
                      setSelectedTemplateId(event.target.value);
                    }}
                  >
                    <option value="">Custom box from template...</option>
                    {boxTemplates.map((template) => (
                      <option
                        key={template.variantId}
                        value={String(template.variantId)}
                      >
                        {template.label}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={selectedTemplateId.length === 0}
                    onClick={handleAddCustomBoxFromTemplate}
                  >
                    Use template
                  </Button>
                </div>
              ) : null}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onChangeLines([...lines, createCustomItemLine()]);
                }}
              >
                <PlusIcon className="size-3.5" />
                Add custom one-off item
              </Button>
            </div>

            {hasOffSeasonVariants ? (
              <label
                htmlFor="show-other-active-variants"
                className="flex cursor-pointer items-center gap-2 text-xs"
              >
                <Checkbox
                  id="show-other-active-variants"
                  checked={showOtherActive}
                  onCheckedChange={(checked) => {
                    setShowOtherActive(checked === true);
                  }}
                />
                <span>Show other active variants</span>
              </label>
            ) : null}
          </div>
        </div>
      )}

      {lines.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed py-6 text-center text-sm">
          No items added yet. Pick a menu item, custom box, or custom one-off
          item above.
        </p>
      ) : (
        <div className="space-y-3">
          {lines.map((line, index) => (
            <SingleLineCard
              key={line.key}
              line={line}
              products={products}
              stockItems={stockItems}
              lockItems={lockItems}
              lockPrices={lockPrices}
              lockNotes={lockNotes}
              onUpdate={(nextLine) => {
                onChangeLines(
                  lines.map((entry, idx) => (idx === index ? nextLine : entry))
                );
              }}
              onRemove={() => {
                onChangeLines(lines.filter((_, idx) => idx !== index));
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
