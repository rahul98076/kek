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
import { Textarea } from "@/components/ui/textarea";
import { api, menuQueryKeys, readApiError } from "@/lib/api";
import type { ProductWithVariants } from "@/lib/api";
import { PRODUCT_CATEGORY_LABELS } from "@/lib/labels";

import { PRODUCT_CATEGORIES } from "../../../shared/domain";
import type { ProductCategory } from "../../../shared/domain";
import { ErrorBanner, NativeSelect } from "./form-controls";

interface ProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductWithVariants | null;
}

const findProductCategory = (value: string): ProductCategory | undefined =>
  PRODUCT_CATEGORIES.find((cat) => cat === value);

const parseSortOrder = (raw: string): number => {
  const parsed = Math.trunc(Number(raw));

  return Number.isNaN(parsed) ? 0 : parsed;
};

export const ProductDialog = ({
  open,
  onOpenChange,
  product,
}: ProductDialogProps) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState(product?.name ?? "");

  const [category, setCategory] = useState<ProductCategory>(
    product?.category ?? "cake"
  );

  const [notes, setNotes] = useState(product?.notes ?? "");
  const [sortOrder, setSortOrder] = useState(String(product?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        category,
        notes: notes.trim() === "" ? null : notes.trim(),
        sortOrder: parseSortOrder(sortOrder),
        isActive,
      };

      const response =
        product === null
          ? await api.api.products.$post({ json: payload })
          : await api.api.products[":id"].$patch({
              param: { id: String(product.id) },
              json: payload,
            });

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not save product"));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: menuQueryKeys.products });
      onOpenChange(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not save product");
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (name.trim() === "") {
      setError("Name is required");

      return;
    }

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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {product === null ? "Add product" : "Edit product"}
          </DialogTitle>
          <DialogDescription>
            Group sellable variants under a product and category.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="space-y-1.5">
            <Label htmlFor="product-name">Name</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder="Dark Fruit Rum Cake"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="product-category">Category</Label>
              <NativeSelect
                id="product-category"
                value={category}
                onChange={(event) => {
                  const matched = findProductCategory(event.target.value);

                  if (matched !== undefined) {
                    setCategory(matched);
                  }
                }}
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {PRODUCT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product-sort">Sort order</Label>
              <Input
                id="product-sort"
                type="number"
                step={1}
                value={sortOrder}
                onChange={(event) => {
                  setSortOrder(event.target.value);
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-notes">Notes (optional)</Label>
            <Textarea
              id="product-notes"
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
              }}
              placeholder="Optional notes shown on the menu"
              rows={2}
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="product-active"
              checked={isActive}
              onCheckedChange={(checked) => {
                setIsActive(checked === true);
              }}
            />
            <Label htmlFor="product-active">Active</Label>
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
              {mutation.isPending ? "Saving..." : "Save product"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
