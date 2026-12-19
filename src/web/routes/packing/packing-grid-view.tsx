import { CheckIcon } from "lucide-react";
import { Link } from "react-router";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompactDate } from "@/lib/format";
import { PRODUCT_CATEGORY_LABELS } from "@/lib/labels";

import type { PackingGridData } from "../../../shared/packing";

interface PackingGridViewProps {
  grid: PackingGridData;
  highlightItemKey: string | null;
}

export const PackingGridView = ({
  grid,
  highlightItemKey,
}: PackingGridViewProps) => {
  if (grid.rows.length === 0 || grid.columns.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-muted-foreground text-sm">
            No orders match the current filters.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="border-border bg-card max-h-[70vh] overflow-auto rounded-lg border print:max-h-none print:overflow-visible print:rounded-none print:border-0">
      <table className="kek-prep-table w-max min-w-full border-collapse text-left text-sm print:w-full print:text-xs print:text-black">
        <thead className="bg-muted/95 border-border sticky top-0 z-20 border-b backdrop-blur-xs print:static print:border-b-2 print:border-black print:bg-white">
          <tr className="border-border/70 border-b text-[11px] tracking-wide uppercase">
            <th
              rowSpan={2}
              className="bg-muted/95 border-border sticky left-0 z-30 min-w-[11rem] border-r px-3 py-2 align-bottom font-semibold print:static print:min-w-0 print:border print:border-black/40 print:bg-neutral-100 print:px-2 print:py-1"
            >
              Order
            </th>
            {grid.categoryGroups.map((group) => (
              <th
                key={group.category}
                colSpan={group.columns.length}
                className="border-border text-muted-foreground border-r px-2 py-1 text-center font-semibold last:border-r-0 print:border print:border-black/40 print:bg-neutral-100 print:text-black"
              >
                {PRODUCT_CATEGORY_LABELS[group.category]}
              </th>
            ))}
          </tr>
          <tr className="text-xs">
            {grid.columns.map((column) => {
              const isHighlighted =
                highlightItemKey !== null &&
                column.packKey === highlightItemKey;

              return (
                <th
                  key={column.key}
                  className={`border-border/60 min-w-[4.75rem] border-r px-2 py-2 text-center leading-tight font-medium last:border-r-0 print:min-w-0 print:border print:border-black/40 print:px-1.5 print:py-1 print:font-bold ${
                    isHighlighted ? "bg-primary/15 text-primary" : ""
                  }`}
                >
                  <span>{column.shortLabel}</span>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-border divide-y print:divide-black/30">
          {grid.rows.map((row) => (
            <tr
              key={row.order.id}
              className="hover:bg-muted/25 print:hover:bg-transparent"
            >
              <th
                scope="row"
                className="bg-card border-border sticky left-0 z-10 border-r px-3 py-2 text-left font-normal print:static print:border print:border-black/40 print:px-2 print:py-1"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link
                    to={`/orders/${row.order.id}`}
                    className="text-primary font-mono text-xs font-semibold hover:underline print:text-black print:no-underline"
                  >
                    {row.order.orderNo}
                  </Link>
                  <span className="max-w-[9rem] truncate font-medium print:max-w-none print:whitespace-normal">
                    {row.order.customerName}
                  </span>
                </div>
                <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] print:text-black">
                  <span>{formatCompactDate(row.order.dueOn)}</span>
                  <span>
                    · {row.packedLineCount}/{row.totalLineCount}
                  </span>
                  {row.isOverdue ? (
                    <Badge
                      variant="outline"
                      className="h-4 border-amber-300 bg-amber-50 px-1 text-[10px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200 print:border-black print:bg-white print:text-black"
                    >
                      Overdue
                    </Badge>
                  ) : null}
                  {row.order.hasEggless ? (
                    <span className="print:hidden">
                      <EgglessBadge />
                    </span>
                  ) : null}
                </div>
              </th>

              {grid.columns.map((column) => {
                const cell = row.cells[column.key];

                const isHighlighted =
                  highlightItemKey !== null &&
                  column.packKey === highlightItemKey;

                const isPartiallyPacked =
                  cell !== undefined &&
                  cell.packedQuantity > 0 &&
                  cell.unpackedQuantity > 0;

                return (
                  <td
                    key={column.key}
                    className={`border-border/50 border-r px-2 py-2 text-center font-mono text-sm tabular-nums last:border-r-0 print:border print:border-black/40 print:px-1.5 print:py-1 print:text-xs ${
                      isHighlighted ? "bg-primary/5" : ""
                    }`}
                  >
                    {cell === undefined ? (
                      <span className="text-muted-foreground/40 print:text-black/25">
                        ·
                      </span>
                    ) : (
                      <Link
                        to={`/orders/${row.order.id}`}
                        title={
                          isPartiallyPacked
                            ? `Open ${row.order.orderNo} (${cell.packedQuantity} of ${cell.totalQuantity} packed)`
                            : `Open ${row.order.orderNo} (${row.order.customerName})`
                        }
                        className={`inline-flex flex-col items-center justify-center rounded px-1.5 py-0.5 transition-colors hover:underline print:p-0 print:no-underline ${
                          cell.allPacked
                            ? "text-muted-foreground line-through print:text-black/60"
                            : "text-foreground font-semibold"
                        }`}
                      >
                        <span className="inline-flex items-center gap-0.5">
                          <span>
                            {cell.allPacked
                              ? cell.totalQuantity
                              : cell.unpackedQuantity}
                          </span>
                          {cell.allPacked ? (
                            <CheckIcon
                              aria-label="Packed"
                              className="text-primary size-3.5 shrink-0 print:size-3"
                            />
                          ) : null}
                        </span>
                        {isPartiallyPacked ? (
                          <span className="text-muted-foreground text-[10px] leading-tight font-normal print:text-black/70">
                            {cell.packedQuantity}/{cell.totalQuantity} packed
                          </span>
                        ) : null}
                      </Link>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>

        <tfoot className="bg-muted/95 border-border sticky bottom-0 z-20 border-t-2 font-semibold backdrop-blur-xs print:static print:border-t-2 print:border-black print:bg-neutral-100">
          <tr>
            <th
              scope="row"
              className="bg-muted/95 border-border sticky left-0 z-30 border-r px-3 py-2 text-left text-xs uppercase print:static print:border print:border-black/40 print:bg-neutral-100 print:px-2 print:py-1"
            >
              To pack
            </th>
            {grid.columns.map((column) => (
              <td
                key={column.key}
                className="border-border/60 border-r px-2 py-2 text-center font-mono text-sm tabular-nums last:border-r-0 print:border print:border-black/40 print:px-1.5 print:py-1 print:text-xs"
              >
                {column.toPackTotal}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
};
