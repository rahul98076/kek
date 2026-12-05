import { AlertTriangleIcon } from "lucide-react";
import { Link } from "react-router";

import { OrderStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DuplicateCheckMatch } from "@/lib/api";
import { formatRupees, formatShortDate } from "@/lib/format";

interface DuplicateCheckDialogProps {
  open: boolean;
  matches: readonly DuplicateCheckMatch[];
  isSaving: boolean;
  onGoBack: () => void;
  onSaveAnyway: () => void;
}

const formatReasons = (reasons: readonly ("same_day" | "same_items")[]) =>
  reasons
    .map((reason) =>
      reason === "same_day"
        ? "Same customer, same due date"
        : "Same items placed within last 3 days"
    )
    .join(" · ");

export const DuplicateCheckDialog = ({
  open,
  matches,
  isSaving,
  onGoBack,
  onSaveAnyway,
}: DuplicateCheckDialogProps) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen) {
        onGoBack();
      }
    }}
  >
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <AlertTriangleIcon className="size-5 text-amber-600 dark:text-amber-400" />
          Possible duplicate order
        </DialogTitle>
        <DialogDescription>
          This looks similar to an existing order. You can open the existing
          order, save this as a separate order, or go back and edit.
        </DialogDescription>
      </DialogHeader>

      <div className="max-h-72 space-y-2 overflow-y-auto">
        {matches.map((match) => (
          <div
            key={match.id}
            className="border-border space-y-1.5 rounded-lg border p-3 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold">{match.orderNo}</span>
                <OrderStatusBadge status={match.derivedStatus} />
              </div>
              <span className="font-medium tabular-nums">
                {formatRupees(match.total)}
              </span>
            </div>
            <div className="text-muted-foreground text-xs">
              {match.customerName} · Due {formatShortDate(match.dueOn)} · Placed{" "}
              {formatShortDate(match.placedOn)}
            </div>
            <div className="text-xs">{match.itemsSummary}</div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                {formatReasons(match.reasons)}
              </span>
              <Button asChild size="sm" variant="outline">
                <Link to={`/orders/${match.id}`}>Open existing order</Link>
              </Button>
            </div>
          </div>
        ))}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onGoBack}>
          Go back
        </Button>
        <Button type="button" disabled={isSaving} onClick={onSaveAnyway}>
          {isSaving ? "Saving..." : "Save as separate order"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
