import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, menuQueryKeys, readApiError } from "@/lib/api";
import type {
  ProductWithVariants,
  SeasonWithVariants,
  StockItem,
  VariantWithComponents,
} from "@/lib/api";
import { formatComponent, formatRupees } from "@/lib/format";
import { PRODUCT_CATEGORY_LABELS } from "@/lib/labels";

import { PRODUCT_CATEGORIES } from "../../../shared/domain";
import { ErrorBanner } from "./form-controls";
import { ProductDialog } from "./product-dialog";
import { VariantDialog } from "./variant-dialog";

interface ProductsTabProps {
  products: ProductWithVariants[];
  stockItems: StockItem[];
  activeSeason: SeasonWithVariants | null;
}

export const ProductsTab = ({
  products,
  stockItems,
  activeSeason,
}: ProductsTabProps) => {
  const queryClient = useQueryClient();
  const activeSeasonVariantIds = new Set(activeSeason?.variantIds);

  const [productDialogState, setProductDialogState] = useState<{
    open: boolean;
    product: ProductWithVariants | null;
  }>({ open: false, product: null });

  const [variantDialogState, setVariantDialogState] = useState<{
    open: boolean;
    product: ProductWithVariants | null;
    variant: VariantWithComponents | null;
  }>({ open: false, product: null, variant: null });

  const [actionError, setActionError] = useState<string | null>(null);

  const toggleProductMutation = useMutation({
    mutationFn: async (product: ProductWithVariants) => {
      const response = await api.api.products[":id"].$patch({
        param: { id: String(product.id) },
        json: { isActive: !product.isActive },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not update product")
        );
      }
    },
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: menuQueryKeys.products });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not update product"
      );
    },
  });

  const toggleVariantMutation = useMutation({
    mutationFn: async (variant: VariantWithComponents) => {
      const response = await api.api.variants[":id"].$patch({
        param: { id: String(variant.id) },
        json: { isActive: !variant.isActive },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not update variant")
        );
      }
    },
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: menuQueryKeys.products });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not update variant"
      );
    },
  });

  const grouped = PRODUCT_CATEGORIES.map((category) => ({
    category,
    label: PRODUCT_CATEGORY_LABELS[category],
    items: products.filter((product) => product.category === category),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Manage sellable products, variants, prices, and kitchen components.
        </p>
        <Button
          type="button"
          onClick={() => {
            setProductDialogState({ open: true, product: null });
          }}
        >
          <PlusIcon className="size-4" />
          Add product
        </Button>
      </div>

      <ErrorBanner message={actionError} />

      {grouped.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center text-sm">
            No products yet. Add your first product to build the menu.
          </CardContent>
        </Card>
      ) : (
        grouped.map((group) => (
          <section key={group.category} className="space-y-3">
            <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
              {group.label}
            </h2>

            <div className="space-y-3">
              {group.items.map((product) => (
                <Card
                  key={product.id}
                  className={product.isActive ? undefined : "opacity-65"}
                >
                  <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>{product.name}</CardTitle>
                        {!product.isActive && (
                          <Badge variant="outline">Inactive</Badge>
                        )}
                      </div>
                      {product.notes !== null && product.notes !== "" && (
                        <p className="text-muted-foreground text-xs">
                          {product.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setVariantDialogState({
                            open: true,
                            product,
                            variant: null,
                          });
                        }}
                      >
                        <PlusIcon className="size-3.5" />
                        Add variant
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setProductDialogState({ open: true, product });
                        }}
                      >
                        <PencilIcon className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={toggleProductMutation.isPending}
                        onClick={() => {
                          toggleProductMutation.mutate(product);
                        }}
                      >
                        {product.isActive ? "Deactivate" : "Reactivate"}
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent>
                    {product.variants.length === 0 ? (
                      <p className="text-muted-foreground text-sm">
                        No variants yet.
                      </p>
                    ) : (
                      <div className="divide-border divide-y">
                        {product.variants.map((variant) => (
                          <div
                            key={variant.id}
                            className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium">
                                  {variant.label}
                                </span>
                                <span className="font-semibold tabular-nums">
                                  {formatRupees(variant.price)}
                                </span>
                                {variant.isEggless && (
                                  <Badge variant="secondary">Eggless</Badge>
                                )}
                                {!variant.isActive && (
                                  <Badge variant="outline">Inactive</Badge>
                                )}
                                {variant.isActive &&
                                  activeSeason !== null &&
                                  !activeSeasonVariantIds.has(variant.id) && (
                                    <Badge variant="outline">
                                      Not in {activeSeason.name}
                                    </Badge>
                                  )}
                              </div>

                              <p className="text-muted-foreground text-xs">
                                {variant.components
                                  .map((comp) =>
                                    formatComponent(
                                      comp.quantity,
                                      comp.stockItemUnit,
                                      comp.stockItemName
                                    )
                                  )
                                  .join(", ")}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setVariantDialogState({
                                    open: true,
                                    product,
                                    variant,
                                  });
                                }}
                              >
                                <PencilIcon className="size-3.5" />
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={toggleVariantMutation.isPending}
                                onClick={() => {
                                  toggleVariantMutation.mutate(variant);
                                }}
                              >
                                {variant.isActive ? "Deactivate" : "Reactivate"}
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ))
      )}

      {productDialogState.open && (
        <ProductDialog
          key={productDialogState.product?.id ?? "new"}
          open={productDialogState.open}
          onOpenChange={(open) => {
            setProductDialogState((prev) => ({ ...prev, open }));
          }}
          product={productDialogState.product}
        />
      )}

      {variantDialogState.open && variantDialogState.product !== null && (
        <VariantDialog
          key={`${variantDialogState.product.id}-${variantDialogState.variant?.id ?? "new"}`}
          open={variantDialogState.open}
          onOpenChange={(open) => {
            setVariantDialogState((prev) => ({ ...prev, open }));
          }}
          product={variantDialogState.product}
          variant={variantDialogState.variant}
          stockItems={stockItems}
          activeSeason={activeSeason}
        />
      )}
    </div>
  );
};
