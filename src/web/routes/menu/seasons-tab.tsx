import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, ListChecksIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  api,
  menuQueryKeys,
  prepQueryKeys,
  readApiError,
  reportQueryKeys,
} from "@/lib/api";
import type { ProductWithVariants, SeasonWithVariants } from "@/lib/api";
import { formatDateRange } from "@/lib/format";

import { ErrorBanner } from "./form-controls";
import { SeasonDialog } from "./season-dialog";
import { SeasonVariantsDialog } from "./season-variants-dialog";

interface SeasonsTabProps {
  seasons: SeasonWithVariants[];
  products: ProductWithVariants[];
  productsLoaded: boolean;
}

export const SeasonsTab = ({
  seasons,
  products,
  productsLoaded,
}: SeasonsTabProps) => {
  const queryClient = useQueryClient();

  const [seasonDialogState, setSeasonDialogState] = useState<{
    open: boolean;
    season: SeasonWithVariants | null;
  }>({ open: false, season: null });

  const [variantsDialogSeason, setVariantsDialogSeason] =
    useState<SeasonWithVariants | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);

  const activateMutation = useMutation({
    mutationFn: async (seasonId: number) => {
      const response = await api.api.seasons[":id"].$patch({
        param: { id: String(seasonId) },
        json: { isActive: true },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not activate season")
        );
      }
    },
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.seasons }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
      ]);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not activate season"
      );
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Manage baking seasons, order number prefixes, and which variants are
          on each menu.
        </p>
        <Button
          type="button"
          onClick={() => {
            setSeasonDialogState({ open: true, season: null });
          }}
        >
          <PlusIcon className="size-4" />
          Add season
        </Button>
      </div>

      <ErrorBanner message={actionError} />

      {seasons.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center text-sm">
            No seasons yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {seasons.map((season) => (
            <Card key={season.id}>
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-medium">{season.name}</h2>
                    {season.isActive && <Badge>Active</Badge>}
                    <Badge variant="outline">{season.orderPrefix}</Badge>
                  </div>

                  <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                    <span>
                      {formatDateRange(season.startsOn, season.endsOn)}
                    </span>
                    <span>
                      Next order: {season.orderPrefix}-
                      {String(season.nextOrderSeq).padStart(3, "0")}
                    </span>
                    <span>
                      {season.variantIds.length}{" "}
                      {season.variantIds.length === 1 ? "variant" : "variants"}{" "}
                      on menu
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!season.isActive && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={activateMutation.isPending}
                      onClick={() => {
                        activateMutation.mutate(season.id);
                      }}
                    >
                      <CheckIcon className="size-3.5" />
                      Set active
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!productsLoaded}
                    title={
                      productsLoaded
                        ? undefined
                        : "Products failed to load; reload before editing menu variants"
                    }
                    onClick={() => {
                      setVariantsDialogSeason(season);
                    }}
                  >
                    <ListChecksIcon className="size-3.5" />
                    Menu variants
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSeasonDialogState({ open: true, season });
                    }}
                  >
                    <PencilIcon className="size-3.5" />
                    Edit
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {seasonDialogState.open && (
        <SeasonDialog
          key={seasonDialogState.season?.id ?? "new"}
          open={seasonDialogState.open}
          onOpenChange={(open) => {
            setSeasonDialogState((prev) => ({ ...prev, open }));
          }}
          season={seasonDialogState.season}
        />
      )}

      {variantsDialogSeason !== null && (
        <SeasonVariantsDialog
          key={variantsDialogSeason.id}
          open={true}
          onOpenChange={(open) => {
            if (!open) {
              setVariantsDialogSeason(null);
            }
          }}
          season={variantsDialogSeason}
          products={products}
        />
      )}
    </div>
  );
};
