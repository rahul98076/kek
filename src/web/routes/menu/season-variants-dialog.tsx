import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type * as React from "react";

import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { api, menuQueryKeys, readApiError } from "@/lib/api";
import type { ProductWithVariants, SeasonWithVariants } from "@/lib/api";
import { formatRupees } from "@/lib/format";

import { ErrorBanner } from "./form-controls";

interface SeasonVariantsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  season: SeasonWithVariants;
  products: ProductWithVariants[];
}

export const SeasonVariantsDialog = ({
  open,
  onOpenChange,
  season,
  products,
}: SeasonVariantsDialogProps) => {
  const queryClient = useQueryClient();

  const [selectedIds, setSelectedIds] = useState<Set<number>>(
    () => new Set(season.variantIds)
  );

  const [error, setError] = useState<string | null>(null);

  const productsWithVariants = products.filter(
    (product) => product.variants.length > 0
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const response = await api.api.seasons[":id"].variants.$put({
        param: { id: String(season.id) },
        json: { variantIds: [...selectedIds] },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not update season menu")
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: menuQueryKeys.seasons });
      onOpenChange(false);
    },
    onError: (err) => {
      setError(
        err instanceof Error ? err.message : "Could not update season menu"
      );
    },
  });

  const toggleVariant = (variantId: number, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);

      if (checked) {
        next.add(variantId);
      } else {
        next.delete(variantId);
      }

      return next;
    });
  };

  const selectAllActive = () => {
    const activeIds = new Set<number>();

    for (const product of products) {
      if (!product.isActive) {
        continue;
      }

      for (const variant of product.variants) {
        if (variant.isActive) {
          activeIds.add(variant.id);
        }
      }
    }

    setSelectedIds(activeIds);
  };

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    mutation.mutate();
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
          <DialogTitle>Menu variants — {season.name}</DialogTitle>
          <DialogDescription>
            Choose which variants appear on this season&apos;s menu (
            {selectedIds.size} selected).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={selectAllActive}
            >
              Select all active
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedIds(new Set());
              }}
            >
              Clear all
            </Button>
          </div>

          <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1">
            {productsWithVariants.map((product) => (
              <div key={product.id} className="space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium">{product.name}</h3>
                  {!product.isActive && (
                    <Badge variant="outline">Inactive</Badge>
                  )}
                </div>

                <div className="space-y-1.5 pl-1">
                  {product.variants.map((variant) => {
                    const inputId = `season-var-${variant.id}`;
                    const checked = selectedIds.has(variant.id);

                    return (
                      <div
                        key={variant.id}
                        className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={inputId}
                            checked={checked}
                            onCheckedChange={(value) => {
                              toggleVariant(variant.id, value === true);
                            }}
                          />
                          <Label htmlFor={inputId} className="font-normal">
                            <span>{variant.label}</span>
                            {variant.isEggless && (
                              <Badge variant="secondary">Eggless</Badge>
                            )}
                            {!variant.isActive && (
                              <Badge variant="outline">Inactive</Badge>
                            )}
                          </Label>
                        </div>
                        <span className="text-muted-foreground text-xs font-medium tabular-nums">
                          {formatRupees(variant.price)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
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
              {mutation.isPending ? "Saving..." : "Save menu"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
