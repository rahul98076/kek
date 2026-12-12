import { useQuery } from "@tanstack/react-query";
import { PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { Link } from "react-router";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, readApiError, stockQueryKeys } from "@/lib/api";
import type { StockItemHistoryEntry, StockOnHandItem } from "@/lib/api";
import {
  formatQuantity,
  formatSignedQuantity,
  formatTimestamp,
} from "@/lib/format";
import { STOCK_UNIT_LABELS } from "@/lib/labels";
import { ErrorBanner } from "@/routes/menu/form-controls";

import type { MovementReason, StockUnit } from "../../../shared/domain";

export const NEGATIVE_STOCK_HINT =
  "Packed more than logged. Log the batch or adjust.";

export const REASON_BADGE_CLASS: Record<MovementReason, string> = {
  batch:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-200",
  pack: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200",
  unpack:
    "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-200",
  adjust:
    "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800/60 dark:bg-purple-950/60 dark:text-purple-200",
  convert:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/60 dark:text-sky-200",
  restock_cancel:
    "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700/70 dark:bg-slate-900/60 dark:text-slate-300",
};

const HISTORY_REASON_LABELS: Record<MovementReason, string> = {
  batch: "Batch",
  pack: "Packed",
  unpack: "Unpacked",
  adjust: "Adjusted",
  convert: "Converted",
  restock_cancel: "Cancelled",
};

const getVisibleNote = (entry: StockItemHistoryEntry): string | null => {
  if (entry.note === null) {
    return null;
  }

  const trimmed = entry.note.trim();

  if (trimmed.length === 0) {
    return null;
  }

  if (entry.orderNo !== null && trimmed === entry.orderNo) {
    return null;
  }

  return trimmed;
};

interface SummaryPillProps {
  label: string;
  value: string;
  valueClass?: string;
}

const SummaryPill = ({ label, value, valueClass }: SummaryPillProps) => (
  <div className="border-border bg-muted/40 rounded-lg border px-3 py-2">
    <div className="text-muted-foreground text-xs">{label}</div>
    <div
      className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${valueClass ?? "text-foreground"}`}
    >
      {value}
    </div>
  </div>
);

interface TimelineRowProps {
  entry: StockItemHistoryEntry;
  unit: StockUnit;
}

const TimelineRow = ({ entry, unit }: TimelineRowProps) => {
  const visibleNote = getVisibleNote(entry);

  const deltaClass =
    entry.delta > 0
      ? "text-emerald-700 dark:text-emerald-400"
      : "text-destructive";

  const balanceClass =
    entry.balanceAfter < 0
      ? "text-destructive font-semibold"
      : "text-foreground";

  return (
    <div className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Badge variant="outline" className={REASON_BADGE_CLASS[entry.reason]}>
            {HISTORY_REASON_LABELS[entry.reason]}
          </Badge>
          {entry.orderId !== null && entry.orderNo !== null ? (
            <Link
              to={`/orders/${entry.orderId}`}
              className="text-primary font-mono text-xs font-semibold hover:underline"
            >
              {entry.orderNo}
            </Link>
          ) : null}
          <span className="text-muted-foreground text-xs">
            {formatTimestamp(entry.createdAt)}
          </span>
        </div>

        <div className="shrink-0 text-right font-mono tabular-nums">
          <div className={`text-sm font-semibold ${deltaClass}`}>
            {formatSignedQuantity(entry.delta, unit)}
          </div>
          <div className="text-muted-foreground text-xs">
            Bal:{" "}
            <span className={balanceClass}>
              {formatQuantity(entry.balanceAfter, unit)}
            </span>
          </div>
        </div>
      </div>

      {visibleNote === null ? null : (
        <p className="text-muted-foreground text-xs break-words">
          {visibleNote}
        </p>
      )}
    </div>
  );
};

const getOnHandClass = (onHand: number): string => {
  if (onHand < 0) {
    return "text-destructive";
  }

  if (onHand === 0) {
    return "text-muted-foreground";
  }

  return "text-foreground";
};

const getAdjustedClass = (adjustedNet: number): string => {
  if (adjustedNet > 0) {
    return "text-emerald-700 dark:text-emerald-400";
  }

  if (adjustedNet < 0) {
    return "text-destructive";
  }

  return "text-foreground";
};

interface StockItemHistoryBodyProps {
  item: StockOnHandItem;
  summary: {
    madeTotal: number;
    packedNet: number;
    adjustedNet: number;
  };
  entries: readonly StockItemHistoryEntry[];
  totalCount: number;
  onLogBatch: (item: StockOnHandItem) => void;
  onAdjust: (item: StockOnHandItem) => void;
}

const StockItemHistoryBody = ({
  item,
  summary,
  entries,
  totalCount,
  onLogBatch,
  onAdjust,
}: StockItemHistoryBodyProps) => {
  const isNegative = item.onHand < 0;

  return (
    <div className="space-y-4">
      <div
        className={
          isNegative
            ? "rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 dark:border-red-900/60 dark:bg-red-950/30"
            : "border-border bg-muted/30 rounded-lg border px-3.5 py-2.5"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-muted-foreground text-xs">On hand</div>
            <div
              className={`font-mono text-lg font-semibold tabular-nums ${getOnHandClass(item.onHand)}`}
            >
              {formatQuantity(item.onHand, item.unit)}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onLogBatch(item);
              }}
            >
              <PlusIcon className="size-3.5" />
              Log batch
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onAdjust(item);
              }}
            >
              <SlidersHorizontalIcon className="size-3.5" />
              Adjust
            </Button>
          </div>
        </div>

        {isNegative ? (
          <p className="text-destructive mt-1.5 text-xs">
            {NEGATIVE_STOCK_HINT}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <SummaryPill
          label="Made"
          value={formatQuantity(summary.madeTotal, item.unit)}
          valueClass="text-emerald-700 dark:text-emerald-400"
        />
        <SummaryPill
          label="Packed out"
          value={formatQuantity(summary.packedNet, item.unit)}
        />
        <SummaryPill
          label="Adjusted"
          value={
            summary.adjustedNet === 0
              ? formatQuantity(0, item.unit)
              : formatSignedQuantity(summary.adjustedNet, item.unit)
          }
          valueClass={getAdjustedClass(summary.adjustedNet)}
        />
      </div>

      {entries.length === 0 ? (
        <div className="border-border rounded-lg border border-dashed py-8 text-center">
          <p className="text-muted-foreground text-sm">
            No movements logged for this item yet.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-muted-foreground flex items-center justify-between text-xs">
            <span>Movement timeline (newest first)</span>
            <span>
              {totalCount} {totalCount === 1 ? "entry" : "entries"}
            </span>
          </div>
          <div className="border-border divide-border max-h-[55dvh] divide-y overflow-y-auto rounded-lg border px-3 py-2.5">
            {entries.map((entry) => (
              <TimelineRow key={entry.id} entry={entry} unit={item.unit} />
            ))}
          </div>
          {totalCount > entries.length ? (
            <p className="text-muted-foreground text-center text-xs">
              Showing latest {entries.length} of {totalCount} movements.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
};

interface StockItemHistoryDialogProps {
  stockItemId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLogBatch: (item: StockOnHandItem) => void;
  onAdjust: (item: StockOnHandItem) => void;
}

export const StockItemHistoryDialog = ({
  stockItemId,
  open,
  onOpenChange,
  onLogBatch,
  onAdjust,
}: StockItemHistoryDialogProps) => {
  const historyQuery = useQuery({
    queryKey: stockQueryKeys.itemHistory(stockItemId),
    queryFn: async () => {
      const res = await api.api.stock[":id"].history.$get({
        param: { id: String(stockItemId) },
      });

      if (!res.ok) {
        throw new Error(
          await readApiError(res, "Could not load stock item history")
        );
      }

      return await res.json();
    },
    enabled: open,
  });

  const { data } = historyQuery;
  const item = data?.item;

  let description = "Loading item ledger...";

  if (item !== undefined) {
    description = `Unit: ${STOCK_UNIT_LABELS[item.unit]}`;
  } else if (historyQuery.isError) {
    description = "Could not load item details.";
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader className="pr-7">
          <div className="flex flex-wrap items-center gap-1.5">
            <DialogTitle>{item?.name ?? "Stock history"}</DialogTitle>
            {item?.isEggless === true ? <EgglessBadge /> : null}
            {item !== undefined && !item.isActive ? (
              <Badge variant="outline">Inactive</Badge>
            ) : null}
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {historyQuery.isError ? (
          <ErrorBanner
            message={
              historyQuery.error instanceof Error
                ? historyQuery.error.message
                : "Could not load stock item history"
            }
          />
        ) : null}

        {historyQuery.isLoading ? (
          <p className="text-muted-foreground py-6 text-center text-sm">
            Loading history...
          </p>
        ) : null}

        {data === undefined ? null : (
          <StockItemHistoryBody
            item={data.item}
            summary={data.summary}
            entries={data.entries}
            totalCount={data.totalCount}
            onLogBatch={onLogBatch}
            onAdjust={onAdjust}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
