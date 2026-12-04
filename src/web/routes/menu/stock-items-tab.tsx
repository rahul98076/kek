import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  api,
  menuQueryKeys,
  prepQueryKeys,
  readApiError,
  stockQueryKeys,
} from "@/lib/api";
import type { StockItem } from "@/lib/api";
import { formatQuantity, formatRupees } from "@/lib/format";
import { STOCK_GROUP_LABELS } from "@/lib/labels";

import { STOCK_GROUPS } from "../../../shared/domain";
import { ErrorBanner } from "./form-controls";
import { StockItemDialog } from "./stock-item-dialog";

interface StockItemsTabProps {
  stockItems: StockItem[];
}

export const StockItemsTab = ({ stockItems }: StockItemsTabProps) => {
  const queryClient = useQueryClient();

  const [dialogState, setDialogState] = useState<{
    open: boolean;
    item: StockItem | null;
  }>({ open: false, item: null });

  const [actionError, setActionError] = useState<string | null>(null);

  const byId = new Map(stockItems.map((item) => [item.id, item]));
  const reverseCounterpartById = new Map<number, StockItem>();

  for (const item of stockItems) {
    if (
      item.egglessCounterpartId !== null &&
      !reverseCounterpartById.has(item.egglessCounterpartId)
    ) {
      reverseCounterpartById.set(item.egglessCounterpartId, item);
    }
  }

  const toggleMutation = useMutation({
    mutationFn: async (item: StockItem) => {
      const response = await api.api["stock-items"][":id"].$patch({
        param: { id: String(item.id) },
        json: { isActive: !item.isActive },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not update stock item")
        );
      }
    },
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.stockItems }),
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.products }),
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
      ]);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not update stock item"
      );
    },
  });

  const grouped = STOCK_GROUPS.map((group) => ({
    group,
    label: STOCK_GROUP_LABELS[group],
    items: stockItems.filter((item) => item.group === group),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Kitchen stock items used in variant recipes, prep totals, and
          inventory.
        </p>
        <Button
          type="button"
          onClick={() => {
            setDialogState({ open: true, item: null });
          }}
        >
          <PlusIcon className="size-4" />
          Add stock item
        </Button>
      </div>

      <ErrorBanner message={actionError} />

      {grouped.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center text-sm">
            No stock items yet.
          </CardContent>
        </Card>
      ) : (
        grouped.map((section) => (
          <section key={section.group} className="space-y-2.5">
            <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
              {section.label}
            </h2>

            <Card>
              <CardContent className="divide-border divide-y">
                {section.items.map((item) => {
                  const counterpart =
                    item.egglessCounterpartId === null
                      ? (reverseCounterpartById.get(item.id) ?? null)
                      : (byId.get(item.egglessCounterpartId) ?? null);

                  const counterpartLabel = item.isEggless
                    ? "Regular"
                    : "Eggless";

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{item.name}</span>
                          <Badge variant="outline">{item.unit}</Badge>
                          {item.isEggless && (
                            <Badge variant="secondary">Eggless</Badge>
                          )}
                          {!item.isActive && (
                            <Badge variant="outline">Inactive</Badge>
                          )}
                        </div>

                        <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                          {item.refPrice !== null && item.refQty !== null && (
                            <span>
                              Ref: {formatRupees(item.refPrice)} /{" "}
                              {formatQuantity(item.refQty, item.unit)}
                            </span>
                          )}
                          {counterpart !== null && (
                            <span>
                              {counterpartLabel}: {counterpart.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setDialogState({ open: true, item });
                          }}
                        >
                          <PencilIcon className="size-3.5" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={toggleMutation.isPending}
                          onClick={() => {
                            toggleMutation.mutate(item);
                          }}
                        >
                          {item.isActive ? "Deactivate" : "Reactivate"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </section>
        ))
      )}

      {dialogState.open && (
        <StockItemDialog
          key={dialogState.item?.id ?? "new"}
          open={dialogState.open}
          onOpenChange={(open) => {
            setDialogState((prev) => ({ ...prev, open }));
          }}
          item={dialogState.item}
          allStockItems={stockItems}
        />
      )}
    </div>
  );
};
