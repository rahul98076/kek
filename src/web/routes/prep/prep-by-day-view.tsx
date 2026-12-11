import { useMemo, useState } from "react";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { PrepRowData, PrepSummaryResponse } from "@/lib/api";
import { formatQuantity } from "@/lib/format";
import { STOCK_GROUP_LABELS } from "@/lib/labels";

import { STOCK_GROUPS } from "../../../shared/domain";
import type { StockGroup } from "../../../shared/domain";
import { computePrepRunningTotals } from "../../../shared/prep";

export type PrepByDayMode = "per-day" | "running-total";

export type PrepByDayCellSelection =
  | {
      kind: "item";
      stockItemId: number;
      scope:
        | { kind: "overdue" }
        | { kind: "needed" }
        | { kind: "date"; date: string }
        | { kind: "upToDate"; date: string };
    }
  | {
      kind: "day";
      scope: { kind: "overdue" } | { kind: "date"; date: string };
    };

interface ColumnGroup {
  group: StockGroup;
  rows: PrepRowData[];
}

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

const weekdayDateFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const formatWeekdayCompactDate = (isoDate: string): string => {
  const match = ISO_DATE_RE.exec(isoDate);

  if (match?.groups === undefined) {
    return isoDate;
  }

  const date = new Date(
    Date.UTC(
      Number(match.groups.year),
      Number(match.groups.month) - 1,
      Number(match.groups.day)
    )
  );

  return weekdayDateFormatter.format(date);
};

const getHeatCellClass = (value: number, maxValue: number): string => {
  if (value <= 0 || maxValue <= 0) {
    return "";
  }

  const ratio = value / maxValue;

  if (ratio <= 0.25) {
    return "bg-primary/10 dark:bg-primary/15";
  }

  if (ratio <= 0.5) {
    return "bg-primary/18 dark:bg-primary/25";
  }

  if (ratio <= 0.75) {
    return "bg-primary/26 dark:bg-primary/35";
  }

  return "bg-primary/35 dark:bg-primary/45";
};

interface PrepByDayViewProps {
  data: PrepSummaryResponse;
  onSelect: (selection: PrepByDayCellSelection) => void;
}

export const PrepByDayView = ({ data, onSelect }: PrepByDayViewProps) => {
  const [mode, setMode] = useState<PrepByDayMode>("per-day");
  const [selectedGroup, setSelectedGroup] = useState<StockGroup | "all">("all");

  const demandRows = useMemo(
    () => data.rows.filter((row) => row.needed > 0),
    [data.rows]
  );

  const activeGroups = useMemo(() => {
    const present = new Set(demandRows.map((row) => row.group));

    return STOCK_GROUPS.filter((group) => present.has(group));
  }, [demandRows]);

  const effectiveGroup: StockGroup | "all" =
    selectedGroup === "all" || activeGroups.includes(selectedGroup)
      ? selectedGroup
      : "all";

  const columnGroups = useMemo((): ColumnGroup[] => {
    const targetGroups =
      effectiveGroup === "all" ? activeGroups : [effectiveGroup];

    return targetGroups
      .map((group) => ({
        group,
        rows: demandRows.filter((row) => row.group === group),
      }))
      .filter((section) => section.rows.length > 0);
  }, [activeGroups, demandRows, effectiveGroup]);

  const columns = useMemo(
    () => columnGroups.flatMap((section) => section.rows),
    [columnGroups]
  );

  const runningTotalsByItem = useMemo(() => {
    const map = new Map<
      number,
      { overdue: number; byDate: Record<string, number> }
    >();

    for (const row of columns) {
      map.set(row.stockItemId, computePrepRunningTotals(row, data.dates));
    }

    return map;
  }, [columns, data.dates]);

  const maxByItem = useMemo(() => {
    const map = new Map<number, number>();

    for (const row of columns) {
      let maxVal = row.overdue;

      for (const date of data.dates) {
        const value =
          mode === "running-total"
            ? (runningTotalsByItem.get(row.stockItemId)?.byDate[date] ?? 0)
            : (row.byDate[date] ?? 0);

        if (value > maxVal) {
          maxVal = value;
        }
      }

      map.set(row.stockItemId, maxVal);
    }

    return map;
  }, [columns, data.dates, mode, runningTotalsByItem]);

  if (demandRows.length === 0) {
    return (
      <Card className="print:hidden">
        <CardContent className="py-10 text-center">
          <p className="text-muted-foreground text-sm">
            Nothing is needed in this date range.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <fieldset className="bg-muted inline-flex rounded-lg border-0 p-0.5">
          <legend className="sr-only">By day display mode</legend>
          <button
            type="button"
            aria-pressed={mode === "per-day"}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === "per-day"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setMode("per-day");
            }}
          >
            Per day
          </button>
          <button
            type="button"
            aria-pressed={mode === "running-total"}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === "running-total"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setMode("running-total");
            }}
          >
            Running total
          </button>
        </fieldset>

        <p className="text-muted-foreground text-xs">
          {mode === "running-total"
            ? "Cumulative demand ready by each date. Tap any date or cell for order details."
            : "Demand per due date. Tap any date or cell for order details."}
        </p>
      </div>

      {activeGroups.length > 1 ? (
        <fieldset className="flex flex-wrap items-center gap-1.5 border-0 p-0">
          <legend className="sr-only">Filter by stock group</legend>
          <button
            type="button"
            aria-pressed={effectiveGroup === "all"}
            className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              effectiveGroup === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
            onClick={() => {
              setSelectedGroup("all");
            }}
          >
            All ({demandRows.length})
          </button>

          {activeGroups.map((group) => {
            const isSelected = effectiveGroup === group;

            return (
              <button
                key={group}
                type="button"
                aria-pressed={isSelected}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
                onClick={() => {
                  setSelectedGroup(group);
                }}
              >
                {STOCK_GROUP_LABELS[group]}
              </button>
            );
          })}
        </fieldset>
      ) : null}

      <div className="border-border bg-card max-h-[70vh] overflow-auto rounded-lg border">
        <table className="w-full border-separate border-spacing-0 text-left text-xs">
          <thead>
            <tr>
              <th
                rowSpan={2}
                className="border-border bg-muted text-foreground sticky top-0 left-0 z-30 min-w-[7.5rem] border-r border-b px-3 py-2 align-bottom font-semibold whitespace-nowrap"
              >
                Date
              </th>
              {columnGroups.map((section) => (
                <th
                  key={section.group}
                  colSpan={section.rows.length}
                  className="border-border bg-muted text-muted-foreground sticky top-0 z-20 h-8 border-r border-b px-2.5 py-1.5 text-center text-[11px] font-semibold tracking-wide whitespace-nowrap uppercase last:border-r-0"
                >
                  {STOCK_GROUP_LABELS[section.group]}
                </th>
              ))}
            </tr>
            <tr>
              {columns.map((row) => {
                const colAccessibleLabel = [
                  row.name,
                  row.isEggless ? "Eggless" : null,
                  row.isActive ? null : "Inactive",
                  `(${row.unit})`,
                ]
                  .filter((part): part is string => part !== null)
                  .join(" ");

                return (
                  <th
                    key={row.stockItemId}
                    scope="col"
                    aria-label={colAccessibleLabel}
                    className="border-border bg-card text-foreground sticky top-8 z-20 min-w-[6.5rem] border-r border-b px-2.5 py-2 align-bottom font-medium last:border-r-0"
                  >
                    <div className="flex flex-col items-end gap-0.5 text-right">
                      <span className="leading-tight font-semibold">
                        {row.name}
                      </span>
                      <div className="flex items-center justify-end gap-1">
                        {row.isEggless ? <EgglessBadge /> : null}
                        {row.isActive ? null : (
                          <Badge
                            variant="outline"
                            className="h-4 px-1 text-[10px]"
                          >
                            Inactive
                          </Badge>
                        )}
                        <span className="text-muted-foreground text-[11px] font-normal">
                          ({row.unit})
                        </span>
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {data.hasOverdue ? (
              <tr>
                <th
                  scope="row"
                  className="border-border sticky left-0 z-10 border-r border-b bg-amber-50 px-3 py-2 font-semibold whitespace-nowrap text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                >
                  <button
                    type="button"
                    className="cursor-pointer text-left underline decoration-amber-400 underline-offset-2 hover:opacity-80"
                    onClick={() => {
                      onSelect({ kind: "day", scope: { kind: "overdue" } });
                    }}
                  >
                    Overdue
                  </button>
                </th>

                {columns.map((row) => {
                  const value = row.overdue;

                  return (
                    <td
                      key={row.stockItemId}
                      className={`border-border border-r border-b px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums last:border-r-0 ${
                        value > 0
                          ? "bg-amber-50/70 dark:bg-amber-950/50"
                          : "bg-card"
                      }`}
                    >
                      {value > 0 ? (
                        <button
                          type="button"
                          className="cursor-pointer rounded px-1.5 py-0.5 font-semibold text-amber-900 underline decoration-amber-400 underline-offset-2 hover:bg-amber-100/80 dark:text-amber-200 dark:hover:bg-amber-900/50"
                          onClick={() => {
                            onSelect({
                              kind: "item",
                              stockItemId: row.stockItemId,
                              scope: { kind: "overdue" },
                            });
                          }}
                        >
                          {formatQuantity(value, row.unit)}
                        </button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ) : null}

            {data.dates.map((date) => (
              <tr key={date}>
                <th
                  scope="row"
                  className="border-border bg-card text-foreground sticky left-0 z-10 border-r border-b px-3 py-2 font-medium whitespace-nowrap"
                >
                  <button
                    type="button"
                    className="hover:text-primary cursor-pointer text-left underline decoration-dotted underline-offset-2"
                    onClick={() => {
                      onSelect({ kind: "day", scope: { kind: "date", date } });
                    }}
                  >
                    {formatWeekdayCompactDate(date)}
                  </button>
                </th>

                {columns.map((row) => {
                  const value =
                    mode === "running-total"
                      ? (runningTotalsByItem.get(row.stockItemId)?.byDate[
                          date
                        ] ?? 0)
                      : (row.byDate[date] ?? 0);

                  const maxVal = maxByItem.get(row.stockItemId) ?? 0;
                  const heatClass = getHeatCellClass(value, maxVal);

                  return (
                    <td
                      key={row.stockItemId}
                      className={`border-border border-r border-b px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums last:border-r-0 ${heatClass}`}
                    >
                      {value > 0 ? (
                        <button
                          type="button"
                          className="text-foreground cursor-pointer rounded px-1.5 py-0.5 font-semibold underline decoration-dotted underline-offset-2 hover:opacity-80"
                          onClick={() => {
                            onSelect({
                              kind: "item",
                              stockItemId: row.stockItemId,
                              scope:
                                mode === "running-total"
                                  ? { kind: "upToDate", date }
                                  : { kind: "date", date },
                            });
                          }}
                        >
                          {formatQuantity(value, row.unit)}
                        </button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>

          <tfoot>
            {mode === "per-day" ? (
              <tr>
                <th
                  scope="row"
                  className="border-border bg-muted text-foreground sticky left-0 z-10 border-t-2 border-r border-b px-3 py-2 font-semibold whitespace-nowrap"
                >
                  Total
                </th>
                {columns.map((row) => (
                  <td
                    key={row.stockItemId}
                    className="border-border bg-muted/60 border-t-2 border-r border-b px-2.5 py-2 text-right font-mono font-semibold whitespace-nowrap tabular-nums last:border-r-0"
                  >
                    {row.needed > 0 ? (
                      <button
                        type="button"
                        className="cursor-pointer rounded px-1.5 py-0.5 underline decoration-dotted underline-offset-2 hover:opacity-80"
                        onClick={() => {
                          onSelect({
                            kind: "item",
                            stockItemId: row.stockItemId,
                            scope: { kind: "needed" },
                          });
                        }}
                      >
                        {formatQuantity(row.needed, row.unit)}
                      </button>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                ))}
              </tr>
            ) : null}

            <tr>
              <th
                scope="row"
                className={`border-border bg-muted text-muted-foreground sticky left-0 z-10 border-r border-b px-3 py-2 font-medium whitespace-nowrap ${
                  mode === "running-total" ? "border-t-2" : ""
                }`}
              >
                In stock
              </th>
              {columns.map((row) => {
                const isNegative = row.inStock < 0;

                return (
                  <td
                    key={row.stockItemId}
                    className={`border-border bg-muted/40 border-r border-b px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums last:border-r-0 ${
                      mode === "running-total" ? "border-t-2" : ""
                    }`}
                  >
                    <span
                      className={
                        isNegative
                          ? "text-destructive font-semibold"
                          : "text-muted-foreground"
                      }
                      title={
                        isNegative
                          ? "Negative stock (packed before batch was logged); treated as 0 for To make"
                          : undefined
                      }
                    >
                      {formatQuantity(row.inStock, row.unit)}
                    </span>
                  </td>
                );
              })}
            </tr>

            <tr>
              <th
                scope="row"
                className="border-border bg-muted text-foreground sticky left-0 z-10 border-r px-3 py-2 font-semibold whitespace-nowrap"
              >
                To make
              </th>
              {columns.map((row) => {
                const needsWork = row.toMake > 0;

                return (
                  <td
                    key={row.stockItemId}
                    className="border-border bg-muted/40 border-r px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums last:border-r-0"
                  >
                    {needsWork ? (
                      <span className="bg-primary/12 text-primary inline-block rounded px-1.5 py-0.5 font-bold">
                        {formatQuantity(row.toMake, row.unit)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        {formatQuantity(0, row.unit)}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
