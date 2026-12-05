import { Link } from "react-router";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PrepContributorData, PrepRowData } from "@/lib/api";
import { formatCompactDate, formatQuantity } from "@/lib/format";

export interface PrepDrilldownTarget {
  row: PrepRowData;
  title: string;
  total: number;
  contributors: readonly PrepContributorData[];
}

interface PrepDrilldownDialogProps {
  target: PrepDrilldownTarget | null;
  rangeFrom: string;
  onClose: () => void;
}

export const PrepDrilldownDialog = ({
  target,
  rangeFrom,
  onClose,
}: PrepDrilldownDialogProps) => (
  <Dialog
    open={target !== null}
    onOpenChange={(open) => {
      if (!open) {
        onClose();
      }
    }}
  >
    <DialogContent className="max-w-lg">
      {target === null ? null : (
        <>
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>{target.row.name}</span>
              {target.row.isEggless ? <EgglessBadge /> : null}
            </DialogTitle>
            <DialogDescription>
              {target.title} · {formatQuantity(target.total, target.row.unit)}{" "}
              across {target.contributors.length}{" "}
              {target.contributors.length === 1 ? "order" : "orders"}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {target.contributors.map((contributor) => {
              const isOverdue = contributor.dueOn < rangeFrom;

              return (
                <div
                  key={`${contributor.orderId}-${contributor.dueOn}`}
                  className="border-border flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/orders/${contributor.orderId}`}
                        onClick={onClose}
                        className="text-primary font-mono text-xs font-semibold hover:underline"
                      >
                        {contributor.orderNo}
                      </Link>
                      <span className="truncate font-medium">
                        {contributor.customerName}
                      </span>
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                      <span>Due {formatCompactDate(contributor.dueOn)}</span>
                      {isOverdue ? (
                        <Badge
                          variant="outline"
                          className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                        >
                          Overdue
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <span className="shrink-0 font-mono text-sm font-semibold">
                    {formatQuantity(contributor.quantity, target.row.unit)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="border-border flex items-center justify-between border-t pt-3 text-sm font-semibold">
            <span>Total</span>
            <span className="font-mono">
              {formatQuantity(target.total, target.row.unit)}
            </span>
          </div>
        </>
      )}
    </DialogContent>
  </Dialog>
);
