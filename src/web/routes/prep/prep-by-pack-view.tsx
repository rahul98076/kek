import { BoxesIcon, PackageIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type {
  PrepContainerTotalData,
  PrepPackProductRowData,
  PrepPackSizeRowData,
} from "@/lib/api";
import { PRODUCT_CATEGORY_LABELS } from "@/lib/labels";

import { PRODUCT_CATEGORIES } from "../../../shared/domain";
import type { ProductCategory } from "../../../shared/domain";

export interface PrepPackTileDrilldownSelection {
  kind: "pack";
  productKey: string;
  sizeKey: string;
}

interface PrepByPackViewProps {
  packs: readonly PrepPackProductRowData[];
  containerTotals: readonly PrepContainerTotalData[];
  onOpenDrilldown: (selection: PrepPackTileDrilldownSelection) => void;
}

type CategoryFilter = ProductCategory | "all";

interface ContainerBucketGroup {
  bucket: PrepContainerTotalData["bucket"];
  bucketLabel: string;
  items: PrepContainerTotalData[];
}

interface PackCategorySection {
  category: ProductCategory;
  products: PrepPackProductRowData[];
}

const formatOrderCount = (count: number): string =>
  `${count} ${count === 1 ? "order" : "orders"}`;

const groupContainerTotals = (
  containerTotals: readonly PrepContainerTotalData[]
): ContainerBucketGroup[] => {
  const byBucket = new Map<
    PrepContainerTotalData["bucket"],
    ContainerBucketGroup
  >();

  for (const item of containerTotals) {
    const existing = byBucket.get(item.bucket);

    if (existing === undefined) {
      byBucket.set(item.bucket, {
        bucket: item.bucket,
        bucketLabel: item.bucketLabel,
        items: [item],
      });
    } else {
      existing.items.push(item);
    }
  }

  return [...byBucket.values()];
};

const ContainerTotalsCard = ({
  groups,
}: {
  groups: readonly ContainerBucketGroup[];
}) => {
  if (groups.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center gap-2">
          <BoxesIcon className="text-primary size-4 shrink-0" />
          <h2 className="text-sm font-semibold">Containers needed</h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <div
              key={group.bucket}
              className="border-border bg-muted/25 space-y-2 rounded-lg border p-3"
            >
              <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                {group.bucketLabel}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {group.items.map((item) => {
                  const hasToPack = item.toPack > 0;
                  const showSeasonTotal = item.seasonTotal !== item.toPack;

                  return (
                    <div
                      key={`${item.bucket}::${item.sizeLabel}`}
                      className={`bg-card flex flex-col rounded-md border px-2.5 py-1.5 ${
                        hasToPack
                          ? "border-border"
                          : "border-border/60 opacity-70"
                      }`}
                    >
                      <div className="flex items-baseline gap-1">
                        <span
                          className={`font-mono text-base font-bold tabular-nums ${
                            hasToPack
                              ? "text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {item.toPack}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          × {item.sizeLabel}
                        </span>
                      </div>

                      {showSeasonTotal ? (
                        <span className="text-muted-foreground text-[11px] tabular-nums">
                          {item.seasonTotal} total
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

interface PackSizeTileProps {
  productKey: string;
  isBoxCategory: boolean;
  size: PrepPackSizeRowData;
  onOpenDrilldown: (selection: PrepPackTileDrilldownSelection) => void;
}

const PackSizeTile = ({
  productKey,
  isBoxCategory,
  size,
  onOpenDrilldown,
}: PackSizeTileProps) => {
  const isInteractive = size.toPack > 0;
  const showSeasonTotal = size.seasonTotal !== size.toPack;

  const showBoxModeSplit =
    isBoxCategory && (size.egglessToPack > 0 || size.mixedToPack > 0);

  return (
    <button
      type="button"
      disabled={!isInteractive}
      className={`border-border flex min-w-0 flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors ${
        isInteractive
          ? "bg-card hover:border-primary/50 hover:bg-muted/30 cursor-pointer"
          : "bg-muted/20 cursor-default opacity-65"
      }`}
      onClick={() => {
        onOpenDrilldown({
          kind: "pack",
          productKey,
          sizeKey: size.key,
        });
      }}
    >
      <div className="flex w-full items-start justify-between gap-1.5">
        <span className="text-foreground min-w-0 text-xs leading-snug font-medium break-words">
          {size.sizeLabel}
        </span>

        {size.overdue > 0 ? (
          <Badge
            variant="outline"
            className="h-4 shrink-0 border-amber-300 bg-amber-50 px-1 text-[10px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
          >
            {size.overdue} late
          </Badge>
        ) : null}
      </div>

      <div className="flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span
          className={`font-mono text-xl leading-none font-bold tabular-nums ${
            isInteractive ? "text-primary" : "text-muted-foreground"
          }`}
        >
          {size.toPack}
        </span>

        <span className="text-muted-foreground text-[11px] whitespace-nowrap">
          {isInteractive
            ? formatOrderCount(size.orderCount)
            : "None due in range"}
        </span>
      </div>

      {showSeasonTotal ? (
        <span className="text-muted-foreground text-[11px] tabular-nums">
          {size.seasonTotal} total
        </span>
      ) : null}

      {showBoxModeSplit ? (
        <div className="mt-0.5 flex flex-wrap gap-1">
          {size.regularToPack > 0 ? (
            <Badge
              variant="outline"
              className="h-4 px-1 text-[10px] font-normal"
            >
              {size.regularToPack} reg
            </Badge>
          ) : null}
          {size.egglessToPack > 0 ? (
            <Badge
              variant="outline"
              className="h-4 border-emerald-300/80 bg-emerald-50 px-1 text-[10px] font-normal text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              {size.egglessToPack} eggless
            </Badge>
          ) : null}
          {size.mixedToPack > 0 ? (
            <Badge
              variant="outline"
              className="h-4 border-amber-300/80 bg-amber-50 px-1 text-[10px] font-normal text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {size.mixedToPack} mixed
            </Badge>
          ) : null}
        </div>
      ) : null}
    </button>
  );
};

export const PrepByPackView = ({
  packs,
  containerTotals,
  onOpenDrilldown,
}: PrepByPackViewProps) => {
  const [selectedCategory, setSelectedCategory] =
    useState<CategoryFilter>("all");

  const containerGroups = useMemo(
    () => groupContainerTotals(containerTotals),
    [containerTotals]
  );

  const availableCategories = useMemo(() => {
    const present = new Set(packs.map((product) => product.category));

    return PRODUCT_CATEGORIES.filter((category) => present.has(category));
  }, [packs]);

  const effectiveCategory: CategoryFilter =
    selectedCategory === "all" || availableCategories.includes(selectedCategory)
      ? selectedCategory
      : "all";

  const sections = useMemo((): PackCategorySection[] => {
    const filteredPacks =
      effectiveCategory === "all"
        ? packs
        : packs.filter((product) => product.category === effectiveCategory);

    return PRODUCT_CATEGORIES.map((category) => ({
      category,
      products: filteredPacks.filter(
        (product) => product.category === category
      ),
    })).filter((section) => section.products.length > 0);
  }, [packs, effectiveCategory]);

  if (packs.length === 0) {
    return (
      <Card className="print:hidden">
        <CardContent className="space-y-2 py-10 text-center">
          <PackageIcon className="text-muted-foreground mx-auto size-6" />
          <p className="text-muted-foreground text-sm">
            No packs to show for this date range.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4 print:hidden">
      <ContainerTotalsCard groups={containerGroups} />

      {availableCategories.length > 1 ? (
        <fieldset className="flex flex-wrap items-center gap-1.5 border-0 p-0">
          <legend className="sr-only">Filter by category</legend>
          <button
            type="button"
            aria-pressed={effectiveCategory === "all"}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              effectiveCategory === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setSelectedCategory("all");
            }}
          >
            All
          </button>

          {availableCategories.map((category) => {
            const isActive = effectiveCategory === category;

            return (
              <button
                key={category}
                type="button"
                aria-pressed={isActive}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => {
                  setSelectedCategory(category);
                }}
              >
                {PRODUCT_CATEGORY_LABELS[category]}
              </button>
            );
          })}
        </fieldset>
      ) : null}

      <div className="space-y-4">
        {sections.map((section) => (
          <section key={section.category} className="space-y-2">
            <h2 className="text-muted-foreground px-1 text-xs font-semibold tracking-wide uppercase">
              {PRODUCT_CATEGORY_LABELS[section.category]}
            </h2>

            <Card>
              <CardContent className="divide-border divide-y p-0">
                {section.products.map((product) => {
                  const showSeasonBadge =
                    product.totalSeason !== product.totalToPack;

                  return (
                    <div key={product.key} className="space-y-2.5 p-3 sm:p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="font-medium">
                            {product.productName}
                          </span>
                          {product.egglessMode === "eggless" ? (
                            <EgglessBadge />
                          ) : null}
                          {product.egglessMode === "mixed" ? (
                            <Badge
                              variant="outline"
                              className="border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                            >
                              Mixed
                            </Badge>
                          ) : null}
                          {product.isCustomBox ? (
                            <Badge variant="outline" className="text-[10px]">
                              Custom
                            </Badge>
                          ) : null}
                        </div>

                        <div className="text-muted-foreground flex items-center gap-2 text-xs tabular-nums">
                          <span>{product.totalToPack} to pack</span>
                          {showSeasonBadge ? (
                            <span>· {product.totalSeason} total</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {product.sizes.map((size) => (
                          <PackSizeTile
                            key={size.key}
                            productKey={product.key}
                            isBoxCategory={product.category === "box"}
                            size={size}
                            onOpenDrilldown={onOpenDrilldown}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
};
