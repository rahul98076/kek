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
import {
  api,
  menuQueryKeys,
  prepQueryKeys,
  readApiError,
  reportQueryKeys,
} from "@/lib/api";
import type { SeasonWithVariants } from "@/lib/api";

import type { UpdateSeasonInput } from "../../../shared/menu";
import { ErrorBanner } from "./form-controls";

interface SeasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  season: SeasonWithVariants | null;
}

const buildSeasonPatch = (
  season: SeasonWithVariants,
  fields: {
    name: string;
    orderPrefix: string;
    startsOn: string | null;
    endsOn: string | null;
    isActive: boolean;
  }
): UpdateSeasonInput => {
  const patch: UpdateSeasonInput = {};

  if (fields.name !== season.name) {
    patch.name = fields.name;
  }

  if (fields.orderPrefix !== season.orderPrefix) {
    patch.orderPrefix = fields.orderPrefix;
  }

  if (fields.startsOn !== season.startsOn) {
    patch.startsOn = fields.startsOn;
  }

  if (fields.endsOn !== season.endsOn) {
    patch.endsOn = fields.endsOn;
  }

  if (fields.isActive !== season.isActive) {
    patch.isActive = fields.isActive;
  }

  return patch;
};

export const SeasonDialog = ({
  open,
  onOpenChange,
  season,
}: SeasonDialogProps) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState(season?.name ?? "");
  const [orderPrefix, setOrderPrefix] = useState(season?.orderPrefix ?? "");
  const [startsOn, setStartsOn] = useState(season?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(season?.endsOn ?? "");
  const [isActive, setIsActive] = useState(season?.isActive ?? false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      const normalizedPrefix = orderPrefix.trim().toUpperCase();
      const nextStartsOn = startsOn === "" ? null : startsOn;
      const nextEndsOn = endsOn === "" ? null : endsOn;

      const response =
        season === null
          ? await api.api.seasons.$post({
              json: {
                name: trimmedName,
                orderPrefix: normalizedPrefix,
                startsOn: nextStartsOn,
                endsOn: nextEndsOn,
                isActive,
              },
            })
          : await api.api.seasons[":id"].$patch({
              param: { id: String(season.id) },
              json: buildSeasonPatch(season, {
                name: trimmedName,
                orderPrefix: normalizedPrefix,
                startsOn: nextStartsOn,
                endsOn: nextEndsOn,
                isActive,
              }),
            });

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not save season"));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: menuQueryKeys.seasons }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
      ]);
      onOpenChange(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not save season");
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (name.trim() === "") {
      setError("Name is required");

      return;
    }

    if (orderPrefix.trim() === "") {
      setError("Order prefix is required");

      return;
    }

    if (startsOn !== "" && endsOn !== "" && startsOn > endsOn) {
      setError("Start date must be on or before end date");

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
            {season === null ? "Add season" : "Edit season"}
          </DialogTitle>
          <DialogDescription>
            Seasons group orders, order number prefixes, and menu items.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="space-y-1.5">
            <Label htmlFor="season-name">Name</Label>
            <Input
              id="season-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder="Easter 2027"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="season-prefix">Order prefix</Label>
            <Input
              id="season-prefix"
              value={orderPrefix}
              onChange={(event) => {
                setOrderPrefix(event.target.value.toUpperCase());
              }}
              placeholder="EAST27"
              required
            />
            <p className="text-muted-foreground text-xs">
              Uppercase letters and digits only. Changing it only affects future
              order numbers.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="season-starts">Start date (optional)</Label>
              <Input
                id="season-starts"
                type="date"
                value={startsOn}
                onChange={(event) => {
                  setStartsOn(event.target.value);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="season-ends">End date (optional)</Label>
              <Input
                id="season-ends"
                type="date"
                value={endsOn}
                onChange={(event) => {
                  setEndsOn(event.target.value);
                }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Checkbox
                id="season-active"
                checked={isActive}
                disabled={season?.isActive === true}
                onCheckedChange={(checked) => {
                  setIsActive(checked === true);
                }}
              />
              <Label htmlFor="season-active">Active season</Label>
            </div>
            {season?.isActive === true && (
              <p className="text-muted-foreground text-xs">
                Activate another season to switch away from this one.
              </p>
            )}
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
              {mutation.isPending ? "Saving..." : "Save season"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
