import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PrinterIcon,
  RotateCcwIcon,
} from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { EgglessBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, prepQueryKeys, readApiError } from "@/lib/api";
import type { PrepRowData, PrepSummaryResponse } from "@/lib/api";
import { formatCompactDate, formatQuantity } from "@/lib/format";
import { STOCK_GROUP_LABELS } from "@/lib/labels";
import { useBusinessSettings } from "@/lib/use-business-settings";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { STOCK_GROUPS } from "../../../shared/domain";
import type { StockGroup } from "../../../shared/domain";
import { isValidIsoDate } from "../../../shared/menu";
import { addDaysIso, todayInKolkata } from "../../../shared/order-logic";
import {
  collectContributorsUpToDate,
  collectDayOverviewOrders,
  computePrepRunningTotals,
} from "../../../shared/prep";
import { isLargeGramOnHand } from "../../../shared/stock-logic";
import { PrepBoxesCard } from "./prep-boxes-card";
import { PrepByDayView } from "./prep-by-day-view";
import type { PrepByDayCellSelection } from "./prep-by-day-view";
import { PrepByPackView } from "./prep-by-pack-view";
import type { PrepPackTileDrilldownSelection } from "./prep-by-pack-view";
import { PrepDrilldownDialog } from "./prep-drilldown-dialog";
import type { PrepDrilldownTarget } from "./prep-drilldown-dialog";
import { PrepPrintSheets } from "./prep-print-sheets";

type PrepViewMode = "by-item" | "by-day" | "by-pack";

const PREP_VIEW_STORAGE_KEY = "kek-prep-view";

const readStoredPrepView = (): PrepViewMode => {
  try {
    const stored = window.localStorage.getItem(PREP_VIEW_STORAGE_KEY);

    if (stored === "by-day" || stored === "by-pack") {
      return stored;
    }

    return "by-item";
  } catch {
    return "by-item";
  }
};

const writeStoredPrepView = (view: PrepViewMode): void => {
  try {
    window.localStorage.setItem(PREP_VIEW_STORAGE_KEY, view);
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
};

interface CustomRange {
  from: string;
  to: string;
}

const parsePrepViewParam = (raw: string | null): PrepViewMode | null => {
  if (raw === "by-day" || raw === "by-item" || raw === "by-pack") {
    return raw;
  }

  return null;
};

const parsePrepRangeParams = (
  fromRaw: string | null,
  toRaw: string | null
): CustomRange | null => {
  if (fromRaw === null || toRaw === null) {
    return null;
  }

  const from = fromRaw.trim();
  const to = toRaw.trim();

  if (!isValidIsoDate(from) || !isValidIsoDate(to) || from > to) {
    return null;
  }

  return { from, to };
};

type ItemDrilldownScope =
  | { kind: "overdue" }
  | { kind: "needed" }
  | { kind: "date"; date: string }
  | { kind: "upToDate"; date: string };

interface PrepItemDrilldownSelection {
  kind: "item";
  stockItemId: number;
  scope: ItemDrilldownScope;
}

type BoxDrilldownScope =
  | { kind: "overdue" }
  | { kind: "toPack" }
  | { kind: "date"; date: string }
  | { kind: "upToDate"; date: string };

interface PrepBoxDrilldownSelection {
  kind: "box";
  boxKey: string;
  scope: BoxDrilldownScope;
}

interface PrepDayDrilldownSelection {
  kind: "day";
  scope: { kind: "overdue" } | { kind: "date"; date: string };
}

type PrepDrilldownSelection =
  | PrepItemDrilldownSelection
  | PrepBoxDrilldownSelection
  | PrepDayDrilldownSelection
  | PrepPackTileDrilldownSelection;

interface GroupedRows {
  group: StockGroup;
  rows: PrepRowData[];
}

const collectAllContributors = <TContributor,>(
  row: {
    overdueContributors: readonly TContributor[];
    contributorsByDate: Readonly<Record<string, readonly TContributor[]>>;
  },
  dates: readonly string[]
): TContributor[] => {
  const combined: TContributor[] = [...row.overdueContributors];

  for (const date of dates) {
    const entries = row.contributorsByDate[date];

    if (entries !== undefined) {
      combined.push(...entries);
    }
  }

  return combined;
};

const resolveBoxDrilldownTarget = (
  data: PrepSummaryResponse,
  selection: PrepBoxDrilldownSelection
): PrepDrilldownTarget | null => {
  const box = data.boxes.find((item) => item.key === selection.boxKey);

  if (box === undefined) {
    return null;
  }

  if (selection.scope.kind === "overdue") {
    if (box.overdue <= 0) {
      return null;
    }

    return {
      kind: "box",
      box,
      title: "Overdue",
      total: box.overdue,
      contributors: box.overdueContributors,
    };
  }

  if (selection.scope.kind === "toPack") {
    if (box.toPack <= 0) {
      return null;
    }

    return {
      kind: "box",
      box,
      title: "To pack",
      total: box.toPack,
      contributors: collectAllContributors(box, data.dates),
    };
  }

  if (selection.scope.kind === "upToDate") {
    const { date } = selection.scope;
    const running = computePrepRunningTotals(box, data.dates);
    const amount = running.byDate[date] ?? 0;

    if (amount <= 0) {
      return null;
    }

    return {
      kind: "box",
      box,
      title: `Needed by ${formatCompactDate(date)}`,
      total: amount,
      contributors: collectContributorsUpToDate(box, data.dates, date),
    };
  }

  const { date } = selection.scope;
  const amount = box.byDate[date] ?? 0;

  if (amount <= 0) {
    return null;
  }

  return {
    kind: "box",
    box,
    title: `Due ${formatCompactDate(date)}`,
    total: amount,
    contributors: box.contributorsByDate[date] ?? [],
  };
};

const resolvePackDrilldownTarget = (
  data: PrepSummaryResponse,
  selection: PrepPackTileDrilldownSelection
): PrepDrilldownTarget | null => {
  const product = data.packs.find((item) => item.key === selection.productKey);
  const size = product?.sizes.find((item) => item.key === selection.sizeKey);

  if (product === undefined || size === undefined || size.toPack <= 0) {
    return null;
  }

  return {
    kind: "pack",
    product,
    size,
  };
};

const resolveDrilldownTarget = (
  data: PrepSummaryResponse | undefined,
  selection: PrepDrilldownSelection | null
): PrepDrilldownTarget | null => {
  if (data === undefined || selection === null) {
    return null;
  }

  if (selection.kind === "day") {
    const orders = collectDayOverviewOrders(
      data.rows,
      selection.scope,
      data.boxes
    );

    if (orders.length === 0) {
      return null;
    }

    return {
      kind: "day",
      title:
        selection.scope.kind === "overdue"
          ? "Overdue orders"
          : `Orders due ${formatCompactDate(selection.scope.date)}`,
      orders,
    };
  }

  if (selection.kind === "box") {
    return resolveBoxDrilldownTarget(data, selection);
  }

  if (selection.kind === "pack") {
    return resolvePackDrilldownTarget(data, selection);
  }

  const row = data.rows.find(
    (item) => item.stockItemId === selection.stockItemId
  );

  if (row === undefined) {
    return null;
  }

  if (selection.scope.kind === "overdue") {
    if (row.overdue <= 0) {
      return null;
    }

    return {
      kind: "item",
      row,
      title: "Overdue",
      total: row.overdue,
      contributors: row.overdueContributors,
    };
  }

  if (selection.scope.kind === "needed") {
    if (row.needed <= 0) {
      return null;
    }

    return {
      kind: "item",
      row,
      title: "Total needed",
      total: row.needed,
      contributors: collectAllContributors(row, data.dates),
    };
  }

  if (selection.scope.kind === "upToDate") {
    const { date } = selection.scope;
    const running = computePrepRunningTotals(row, data.dates);
    const amount = running.byDate[date] ?? 0;

    if (amount <= 0) {
      return null;
    }

    return {
      kind: "item",
      row,
      title: `Needed by ${formatCompactDate(date)}`,
      total: amount,
      contributors: collectContributorsUpToDate(row, data.dates, date),
    };
  }

  const { date } = selection.scope;
  const amount = row.byDate[date] ?? 0;

  if (amount <= 0) {
    return null;
  }

  return {
    kind: "item",
    row,
    title: formatCompactDate(date),
    total: amount,
    contributors: row.contributorsByDate[date] ?? [],
  };
};

const computeWholeSeasonRange = (
  data: PrepSummaryResponse
): CustomRange | null => {
  if (data.activeSeason === null) {
    return null;
  }

  const from = data.activeSeason.startsOn ?? data.defaultRange.from;
  const seasonEnd = data.activeSeason.endsOn;

  const to =
    seasonEnd !== null && seasonEnd > data.defaultRange.to
      ? seasonEnd
      : data.defaultRange.to;

  return { from, to: to < from ? from : to };
};

interface DesktopPrepTableProps {
  groups: readonly GroupedRows[];
  dates: readonly string[];
  hasOverdue: boolean;
  onOpenDrilldown: (selection: PrepDrilldownSelection) => void;
}

const DesktopPrepTable = ({
  groups,
  dates,
  hasOverdue,
  onOpenDrilldown,
}: DesktopPrepTableProps) => {
  const totalColumnCount = 4 + (hasOverdue ? 1 : 0) + dates.length;

  return (
    <div className="border-border hidden overflow-x-auto rounded-lg border md:block print:hidden">
      <table className="kek-prep-table w-full border-collapse text-left text-sm print:text-sm print:text-black">
        <thead className="bg-muted/50 border-border border-b text-xs print:border-b-2 print:border-black print:bg-white print:text-xs">
          <tr>
            <th className="px-3 py-2.5 font-medium whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:font-bold">
              Item
            </th>
            {hasOverdue ? (
              <th className="bg-amber-50/70 px-3 py-2.5 text-right font-medium whitespace-nowrap text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 print:border print:border-black/40 print:bg-neutral-100 print:px-2 print:py-1.5 print:font-bold print:text-black">
                Overdue
              </th>
            ) : null}
            {dates.map((date) => (
              <th
                key={date}
                className="px-3 py-2.5 text-right font-medium whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:font-bold"
              >
                {formatCompactDate(date)}
              </th>
            ))}
            <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:font-bold">
              Needed
            </th>
            <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:font-bold">
              In stock
            </th>
            <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:font-bold">
              To make
            </th>
          </tr>
        </thead>
        <tbody className="divide-border divide-y print:divide-black/30">
          {groups.map((section) => (
            <Fragment key={section.group}>
              <tr className="bg-muted/30 print:bg-neutral-100">
                <td
                  colSpan={totalColumnCount}
                  className="text-muted-foreground px-3 py-1.5 text-xs font-semibold tracking-wide uppercase print:border print:border-black/40 print:px-2 print:py-1 print:font-bold print:text-black"
                >
                  {STOCK_GROUP_LABELS[section.group]}
                </td>
              </tr>

              {section.rows.map((row) => {
                const isNegativeStock = row.inStock < 0;

                const isVeryLargeStock = isLargeGramOnHand(
                  row.unit,
                  row.inStock
                );

                const needsWork = row.toMake > 0;

                return (
                  <tr
                    key={row.stockItemId}
                    className="hover:bg-muted/20 print:hover:bg-transparent"
                  >
                    <td className="px-3 py-2.5 print:border print:border-black/40 print:px-2 print:py-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium print:font-semibold">
                          {row.name}
                        </span>
                        {row.isEggless ? (
                          <>
                            <span className="print:hidden">
                              <EgglessBadge />
                            </span>
                            <span className="hidden rounded border border-black px-1 text-[10px] font-bold uppercase print:inline-block">
                              Eggless
                            </span>
                          </>
                        ) : null}
                        {row.isActive ? null : (
                          <Badge
                            variant="outline"
                            className="print:border-black print:text-black"
                          >
                            Inactive
                          </Badge>
                        )}
                        <span className="text-muted-foreground text-xs print:text-black">
                          ({row.unit})
                        </span>
                      </div>
                    </td>

                    {hasOverdue ? (
                      <td className="bg-amber-50/40 px-3 py-2.5 text-right font-mono text-xs whitespace-nowrap tabular-nums dark:bg-amber-950/25 print:border print:border-black/40 print:bg-white print:px-2 print:py-1.5 print:text-sm">
                        {row.overdue > 0 ? (
                          <button
                            type="button"
                            className="cursor-pointer rounded px-1.5 py-0.5 font-semibold text-amber-900 underline decoration-amber-400 underline-offset-2 hover:bg-amber-100 dark:text-amber-200 dark:decoration-amber-500/70 dark:hover:bg-amber-900/40 print:p-0 print:text-black print:no-underline"
                            onClick={() => {
                              onOpenDrilldown({
                                kind: "item",
                                stockItemId: row.stockItemId,
                                scope: { kind: "overdue" },
                              });
                            }}
                          >
                            {formatQuantity(row.overdue, row.unit)}
                          </button>
                        ) : (
                          <span className="text-muted-foreground print:text-black/40">
                            —
                          </span>
                        )}
                      </td>
                    ) : null}

                    {dates.map((date) => {
                      const amount = row.byDate[date] ?? 0;

                      return (
                        <td
                          key={date}
                          className="px-3 py-2.5 text-right font-mono text-xs whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:text-sm"
                        >
                          {amount > 0 ? (
                            <button
                              type="button"
                              className="hover:bg-muted cursor-pointer rounded px-1.5 py-0.5 font-medium underline decoration-dotted underline-offset-2 print:p-0 print:text-black print:no-underline"
                              onClick={() => {
                                onOpenDrilldown({
                                  kind: "item",
                                  stockItemId: row.stockItemId,
                                  scope: { kind: "date", date },
                                });
                              }}
                            >
                              {formatQuantity(amount, row.unit)}
                            </button>
                          ) : (
                            <span className="text-muted-foreground print:text-black/40">
                              —
                            </span>
                          )}
                        </td>
                      );
                    })}

                    <td className="px-3 py-2.5 text-right font-mono text-xs whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:text-sm">
                      {row.needed > 0 ? (
                        <button
                          type="button"
                          className="hover:bg-muted cursor-pointer rounded px-1.5 py-0.5 font-semibold underline decoration-dotted underline-offset-2 print:p-0 print:text-black print:no-underline"
                          onClick={() => {
                            onOpenDrilldown({
                              kind: "item",
                              stockItemId: row.stockItemId,
                              scope: { kind: "needed" },
                            });
                          }}
                        >
                          {formatQuantity(row.needed, row.unit)}
                        </button>
                      ) : (
                        <span className="text-muted-foreground print:text-black/60">
                          {formatQuantity(0, row.unit)}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 text-right font-mono text-xs whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:text-sm">
                      <div className="flex flex-col items-end">
                        <span
                          className={
                            isNegativeStock
                              ? "text-destructive font-semibold print:text-black"
                              : "text-muted-foreground print:text-black"
                          }
                          title={
                            isNegativeStock
                              ? "Negative stock (packed before batch was logged); treated as 0 for To make"
                              : undefined
                          }
                        >
                          {formatQuantity(row.inStock, row.unit)}
                        </span>
                        {isNegativeStock ? (
                          <span className="text-destructive font-sans text-[11px] print:text-black">
                            Treated as 0
                          </span>
                        ) : null}
                        {isVeryLargeStock ? (
                          <Badge
                            variant="outline"
                            className="mt-1 h-4 border-amber-300 bg-amber-50 px-1.5 font-sans text-[10px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200 print:border-black print:bg-white print:text-black"
                          >
                            Check: very large
                          </Badge>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 text-right font-mono text-sm whitespace-nowrap print:border print:border-black/40 print:px-2 print:py-1.5 print:text-base">
                      {needsWork ? (
                        <span className="bg-primary/10 text-primary inline-block rounded-md px-2 py-0.5 font-bold print:rounded-none print:border print:border-black print:bg-white print:px-1.5 print:py-0 print:text-black">
                          {formatQuantity(row.toMake, row.unit)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-xs print:text-black/60">
                          {formatQuantity(0, row.unit)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface MobilePrepCardProps {
  row: PrepRowData;
  dates: readonly string[];
  onOpenDrilldown: (selection: PrepDrilldownSelection) => void;
}

const MobilePrepCard = ({
  row,
  dates,
  onOpenDrilldown,
}: MobilePrepCardProps) => {
  const [expanded, setExpanded] = useState(false);

  const dayEntries = dates
    .map((date) => ({ date, amount: row.byDate[date] ?? 0 }))
    .filter((entry) => entry.amount > 0);

  const hasBreakdown = row.overdue > 0 || dayEntries.length > 0;
  const isNegativeStock = row.inStock < 0;
  const isVeryLargeStock = isLargeGramOnHand(row.unit, row.inStock);
  const needsWork = row.toMake > 0;

  return (
    <Card>
      <CardContent className="space-y-3 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">{row.name}</span>
          {row.isEggless ? <EgglessBadge /> : null}
          {row.isActive ? null : <Badge variant="outline">Inactive</Badge>}
          <span className="text-muted-foreground text-xs">({row.unit})</span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-muted/40 rounded-md px-2 py-1.5">
            <div className="text-muted-foreground text-[11px]">Needed</div>
            {row.needed > 0 ? (
              <button
                type="button"
                className="mt-0.5 cursor-pointer font-mono text-sm font-semibold underline decoration-dotted underline-offset-2"
                onClick={() => {
                  onOpenDrilldown({
                    kind: "item",
                    stockItemId: row.stockItemId,
                    scope: { kind: "needed" },
                  });
                }}
              >
                {formatQuantity(row.needed, row.unit)}
              </button>
            ) : (
              <div className="text-muted-foreground mt-0.5 font-mono text-sm">
                {formatQuantity(0, row.unit)}
              </div>
            )}
          </div>

          <div className="bg-muted/40 rounded-md px-2 py-1.5">
            <div className="text-muted-foreground text-[11px]">In stock</div>
            <div
              className={`mt-0.5 font-mono text-sm ${
                isNegativeStock
                  ? "text-destructive font-semibold"
                  : "text-foreground"
              }`}
            >
              {formatQuantity(row.inStock, row.unit)}
            </div>
            {isNegativeStock ? (
              <div className="text-destructive text-[10px]">Treated as 0</div>
            ) : null}
            {isVeryLargeStock ? (
              <div className="mt-1">
                <Badge
                  variant="outline"
                  className="h-4 border-amber-300 bg-amber-50 px-1 text-[10px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                >
                  Check: very large
                </Badge>
              </div>
            ) : null}
          </div>

          <div
            className={
              needsWork
                ? "bg-primary/10 rounded-md px-2 py-1.5"
                : "bg-muted/40 rounded-md px-2 py-1.5"
            }
          >
            <div className="text-muted-foreground text-[11px]">To make</div>
            <div
              className={`mt-0.5 font-mono text-sm ${
                needsWork ? "text-primary font-bold" : "text-muted-foreground"
              }`}
            >
              {formatQuantity(row.toMake, row.unit)}
            </div>
          </div>
        </div>

        {hasBreakdown ? (
          <div className="border-border border-t pt-2">
            <button
              type="button"
              aria-expanded={expanded}
              className="text-muted-foreground hover:text-foreground flex w-full cursor-pointer items-center justify-between text-xs font-medium"
              onClick={() => {
                setExpanded((current) => !current);
              }}
            >
              <span>
                Per-day breakdown (
                {(row.overdue > 0 ? 1 : 0) + dayEntries.length})
              </span>
              {expanded ? (
                <ChevronDownIcon className="size-4" />
              ) : (
                <ChevronRightIcon className="size-4" />
              )}
            </button>

            {expanded ? (
              <div className="mt-2 space-y-1.5">
                {row.overdue > 0 ? (
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center justify-between rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/60"
                    onClick={() => {
                      onOpenDrilldown({
                        kind: "item",
                        stockItemId: row.stockItemId,
                        scope: { kind: "overdue" },
                      });
                    }}
                  >
                    <span className="font-medium">Overdue</span>
                    <span className="font-mono font-semibold">
                      {formatQuantity(row.overdue, row.unit)}
                    </span>
                  </button>
                ) : null}

                {dayEntries.map((entry) => (
                  <button
                    key={entry.date}
                    type="button"
                    className="bg-muted/40 hover:bg-muted flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs"
                    onClick={() => {
                      onOpenDrilldown({
                        kind: "item",
                        stockItemId: row.stockItemId,
                        scope: { kind: "date", date: entry.date },
                      });
                    }}
                  >
                    <span>{formatCompactDate(entry.date)}</span>
                    <span className="font-mono font-semibold">
                      {formatQuantity(entry.amount, row.unit)}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
};

interface MobilePrepListProps {
  groups: readonly GroupedRows[];
  dates: readonly string[];
  onOpenDrilldown: (selection: PrepDrilldownSelection) => void;
}

const MobilePrepList = ({
  groups,
  dates,
  onOpenDrilldown,
}: MobilePrepListProps) => (
  <div className="space-y-4 md:hidden print:hidden">
    {groups.map((section) => (
      <div key={section.group} className="space-y-2">
        <h2 className="text-muted-foreground px-1 text-xs font-semibold tracking-wide uppercase">
          {STOCK_GROUP_LABELS[section.group]}
        </h2>
        <div className="space-y-2.5">
          {section.rows.map((row) => (
            <MobilePrepCard
              key={row.stockItemId}
              row={row}
              dates={dates}
              onOpenDrilldown={onOpenDrilldown}
            />
          ))}
        </div>
      </div>
    ))}
  </div>
);

interface PrepControlsCardProps {
  data: PrepSummaryResponse | undefined;
  viewMode: PrepViewMode;
  effectiveFrom: string;
  effectiveTo: string;
  hasCustomRange: boolean;
  isDefaultRange: boolean;
  showNoDemand: boolean;
  wholeSeasonRange: CustomRange | null;
  onChangeViewMode: (view: PrepViewMode) => void;
  onChangeRange: (range: CustomRange | null) => void;
  onChangeShowNoDemand: (checked: boolean) => void;
}

const PrepControlsCard = ({
  data,
  viewMode,
  effectiveFrom,
  effectiveTo,
  hasCustomRange,
  isDefaultRange,
  showNoDemand,
  wholeSeasonRange,
  onChangeViewMode,
  onChangeRange,
  onChangeShowNoDemand,
}: PrepControlsCardProps) => (
  <Card className="print:hidden">
    <CardContent className="space-y-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <fieldset className="bg-muted inline-flex rounded-lg border-0 p-0.5">
          <legend className="sr-only">Prep view</legend>
          <button
            type="button"
            aria-pressed={viewMode === "by-item"}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              viewMode === "by-item"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              onChangeViewMode("by-item");
            }}
          >
            By item
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "by-day"}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              viewMode === "by-day"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              onChangeViewMode("by-day");
            }}
          >
            By day
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "by-pack"}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              viewMode === "by-pack"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              onChangeViewMode("by-pack");
            }}
          >
            By pack
          </button>
        </fieldset>

        {data === undefined ? null : (
          <span className="text-muted-foreground text-xs">
            Showing {formatCompactDate(data.range.from)} –{" "}
            {formatCompactDate(data.range.to)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="prep-from-date" className="text-xs">
            From date
          </Label>
          <Input
            id="prep-from-date"
            type="date"
            value={effectiveFrom}
            onChange={(event) => {
              const nextFrom = event.target.value;

              if (nextFrom.length === 0) {
                return;
              }

              const currentTo = effectiveTo.length > 0 ? effectiveTo : nextFrom;

              onChangeRange({
                from: nextFrom,
                to: nextFrom > currentTo ? nextFrom : currentTo,
              });
            }}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="prep-to-date" className="text-xs">
            To date
          </Label>
          <Input
            id="prep-to-date"
            type="date"
            value={effectiveTo}
            onChange={(event) => {
              const nextTo = event.target.value;

              if (nextTo.length === 0) {
                return;
              }

              const currentFrom =
                effectiveFrom.length > 0 ? effectiveFrom : nextTo;

              onChangeRange({
                from: nextTo < currentFrom ? nextTo : currentFrom,
                to: nextTo,
              });
            }}
          />
        </div>

        <div className="flex flex-wrap items-end gap-1.5 sm:col-span-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              const today = todayInKolkata();

              onChangeRange({ from: today, to: today });
            }}
          >
            Today
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              const today = todayInKolkata();

              onChangeRange({
                from: today,
                to: addDaysIso(today, 6),
              });
            }}
          >
            Next 7 days
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={wholeSeasonRange === null}
            onClick={() => {
              if (wholeSeasonRange !== null) {
                onChangeRange(wholeSeasonRange);
              }
            }}
          >
            Whole season
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!hasCustomRange || isDefaultRange}
            onClick={() => {
              onChangeRange(null);
            }}
          >
            <RotateCcwIcon className="size-3.5" />
            Reset to default
          </Button>
        </div>
      </div>

      {viewMode === "by-item" ? (
        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <label
            htmlFor="prep-show-no-demand"
            className="flex cursor-pointer items-center gap-2 text-sm"
          >
            <Checkbox
              id="prep-show-no-demand"
              checked={showNoDemand}
              onCheckedChange={(checked) => {
                onChangeShowNoDemand(checked === true);
              }}
            />
            <span>Show items with no demand</span>
          </label>
        </div>
      ) : null}
    </CardContent>
  </Card>
);

interface PrepStatusBannersProps {
  data: PrepSummaryResponse | undefined;
  negativeStockCount: number;
}

const PrepStatusBanners = ({
  data,
  negativeStockCount,
}: PrepStatusBannersProps) => (
  <>
    {data !== undefined && data.hasOverdue ? (
      <output className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 print:rounded-none print:border-black print:bg-white print:px-2 print:py-1 print:text-xs print:text-black">
        <AlertTriangleIcon className="size-4 shrink-0 print:size-3.5" />
        <span>
          Unpacked lines due before {formatCompactDate(data.range.from)} are
          shown in the Overdue column and included in Needed.
        </span>
      </output>
    ) : null}

    {data !== undefined && data.unlinkedLines.length > 0 ? (
      <output className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 print:rounded-none print:border-black print:bg-white print:px-2 print:py-1 print:text-xs print:text-black">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 print:size-3.5" />
        <span>
          <strong>
            {data.unlinkedLines.length}{" "}
            {data.unlinkedLines.length === 1 ? "item" : "items"} not counted:
          </strong>{" "}
          {data.unlinkedLines.map((item, index) => (
            <Fragment key={item.lineId}>
              {index > 0 ? ", " : null}
              {item.quantity > 1
                ? `${item.quantity} × ${item.nameSnapshot}`
                : item.nameSnapshot}{" "}
              (
              <Link
                to={`/orders/${item.orderId}`}
                className="font-mono text-xs font-semibold underline underline-offset-2"
              >
                {item.orderNo}
              </Link>
              )
            </Fragment>
          ))}
          . Link a stock item.
        </span>
      </output>
    ) : null}

    {negativeStockCount > 0 ? (
      <output className="border-destructive/30 bg-destructive/10 text-destructive flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm print:rounded-none print:border-black print:bg-white print:px-2 print:py-1 print:text-xs print:text-black">
        <AlertTriangleIcon className="size-4 shrink-0 print:size-3.5" />
        <span>
          <strong>{negativeStockCount}</strong>{" "}
          {negativeStockCount === 1 ? "item has" : "items have"} negative stock
          on hand (treated as 0 when calculating To make).
        </span>
      </output>
    ) : null}
  </>
);

interface PrepHeaderProps {
  data: PrepSummaryResponse | undefined;
  itemsToMakeCount: number;
  hasRows: boolean;
  settingsReady: boolean;
  onPrint: () => void;
}

const PrepHeader = ({
  data,
  itemsToMakeCount,
  hasRows,
  settingsReady,
  onPrint,
}: PrepHeaderProps) => (
  <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Prep</h1>
      <p className="text-muted-foreground text-sm">
        What the kitchen needs to make for open unpacked orders, with boxes
        broken down into components.
      </p>
    </div>

    <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
      {data === undefined ? null : (
        <div className="text-muted-foreground flex max-w-full min-w-0 flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline" className="shrink-0">
            {itemsToMakeCount} {itemsToMakeCount === 1 ? "item" : "items"} to
            make
          </Badge>
          {data.activeSeason === null ? null : (
            <Badge
              variant="secondary"
              className="block max-w-full truncate"
              title={data.activeSeason.name}
            >
              {data.activeSeason.name}
            </Badge>
          )}
        </div>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!hasRows || !settingsReady}
        onClick={onPrint}
      >
        <PrinterIcon className="size-4" />
        Print
      </Button>
    </div>
  </div>
);

interface PrepBodyProps {
  viewMode: PrepViewMode;
  isLoading: boolean;
  errorMessage: string | null;
  data: PrepSummaryResponse | undefined;
  groupedRows: readonly GroupedRows[];
  showNoDemand: boolean;
  onShowAllItems: () => void;
  onOpenDrilldown: (selection: PrepDrilldownSelection) => void;
}

const PrepBody = ({
  viewMode,
  isLoading,
  errorMessage,
  data,
  groupedRows,
  showNoDemand,
  onShowAllItems,
  onOpenDrilldown,
}: PrepBodyProps) => {
  if (errorMessage !== null) {
    return <ErrorBanner message={errorMessage} />;
  }

  if (isLoading) {
    return (
      <p className="text-muted-foreground text-sm">Loading prep view...</p>
    );
  }

  if (data === undefined) {
    return null;
  }

  if (viewMode === "by-day") {
    return (
      <PrepByDayView
        data={data}
        onSelect={(selection: PrepByDayCellSelection) => {
          onOpenDrilldown(selection);
        }}
      />
    );
  }

  if (viewMode === "by-pack") {
    return (
      <PrepByPackView
        packs={data.packs}
        containerTotals={data.containerTotals}
        onOpenDrilldown={onOpenDrilldown}
      />
    );
  }

  if (groupedRows.length === 0) {
    return (
      <>
        <PrepBoxesCard
          boxes={data.boxes}
          boxSummary={data.boxSummary}
          onOpenDrilldown={onOpenDrilldown}
        />
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-muted-foreground text-sm">
              Nothing is needed in this date range.
            </p>
            {!showNoDemand && data.rows.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onShowAllItems}
              >
                Show all stock items ({data.rows.length})
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </>
    );
  }

  return (
    <>
      <PrepBoxesCard
        boxes={data.boxes}
        boxSummary={data.boxSummary}
        onOpenDrilldown={onOpenDrilldown}
      />
      <DesktopPrepTable
        groups={groupedRows}
        dates={data.dates}
        hasOverdue={data.hasOverdue}
        onOpenDrilldown={onOpenDrilldown}
      />
      <MobilePrepList
        groups={groupedRows}
        dates={data.dates}
        onOpenDrilldown={onOpenDrilldown}
      />
    </>
  );
};

const getPrepErrorMessage = (
  isError: boolean,
  error: Error | null,
  fallback = "Could not load prep table"
): string | null => {
  if (!isError) {
    return null;
  }

  return error?.message ?? fallback;
};

const isPrepPrintReady = (
  prepSuccess: boolean,
  prepFetchStatus: string,
  settingsReady: boolean
): boolean => prepSuccess && prepFetchStatus === "idle" && settingsReady;

const usePrepUrlState = () => {
  const [searchParams] = useSearchParams();
  const currentSearchKey = searchParams.toString();

  const [appliedSearchKey, setAppliedSearchKey] = useState(currentSearchKey);

  const [viewMode, setViewMode] = useState<PrepViewMode>(
    () => parsePrepViewParam(searchParams.get("view")) ?? readStoredPrepView()
  );

  const [customRange, setCustomRange] = useState<CustomRange | null>(() =>
    parsePrepRangeParams(searchParams.get("from"), searchParams.get("to"))
  );

  const [drilldownSelection, setDrilldownSelection] =
    useState<PrepDrilldownSelection | null>(null);

  if (appliedSearchKey !== currentSearchKey) {
    setAppliedSearchKey(currentSearchKey);

    const viewRaw = searchParams.get("view");
    const fromRaw = searchParams.get("from");
    const toRaw = searchParams.get("to");

    if (viewRaw === null) {
      setViewMode(readStoredPrepView());
    } else {
      const nextView = parsePrepViewParam(viewRaw);

      if (nextView !== null) {
        setViewMode(nextView);
      }
    }

    if (fromRaw === null && toRaw === null) {
      setCustomRange(null);
    } else {
      const nextRange = parsePrepRangeParams(fromRaw, toRaw);

      if (nextRange !== null) {
        setCustomRange(nextRange);
      }
    }

    setDrilldownSelection(null);
  }

  return {
    viewMode,
    setViewMode,
    customRange,
    setCustomRange,
    drilldownSelection,
    setDrilldownSelection,
  };
};

export const PrepPage = () => {
  const {
    viewMode,
    setViewMode,
    customRange,
    setCustomRange,
    drilldownSelection,
    setDrilldownSelection,
  } = usePrepUrlState();

  const [showNoDemand, setShowNoDemand] = useState(false);

  const handleChangeViewMode = (nextView: PrepViewMode) => {
    setViewMode(nextView);
    writeStoredPrepView(nextView);
    setDrilldownSelection(null);
  };

  const settingsQuery = useBusinessSettings();

  const prepQuery = useQuery({
    queryKey: prepQueryKeys.table(
      customRange?.from ?? null,
      customRange?.to ?? null
    ),
    queryFn: async () => {
      const res = await api.api.prep.$get({
        query:
          customRange === null
            ? {}
            : { from: customRange.from, to: customRange.to },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load prep table"));
      }

      return await res.json();
    },
  });

  const { data } = prepQuery;
  const effectiveFrom = customRange?.from ?? data?.range.from ?? "";
  const effectiveTo = customRange?.to ?? data?.range.to ?? "";

  const isDefaultRange =
    data !== undefined &&
    effectiveFrom === data.defaultRange.from &&
    effectiveTo === data.defaultRange.to;

  const visibleRows = useMemo(() => {
    if (data === undefined) {
      return [];
    }

    return showNoDemand ? data.rows : data.rows.filter((row) => row.needed > 0);
  }, [data, showNoDemand]);

  const groupedRows = useMemo(
    (): GroupedRows[] =>
      STOCK_GROUPS.map((group) => ({
        group,
        rows: visibleRows.filter((row) => row.group === group),
      })).filter((section) => section.rows.length > 0),
    [visibleRows]
  );

  const itemsToMakeCount = useMemo(
    () => (data?.rows ?? []).filter((row) => row.toMake > 0).length,
    [data]
  );

  const negativeStockCount = useMemo(
    () => visibleRows.filter((row) => row.inStock < 0).length,
    [visibleRows]
  );

  const wholeSeasonRange =
    data === undefined ? null : computeWholeSeasonRange(data);

  const drilldownTarget = useMemo(
    () => resolveDrilldownTarget(data, drilldownSelection),
    [data, drilldownSelection]
  );

  if (
    data !== undefined &&
    drilldownSelection !== null &&
    drilldownTarget === null
  ) {
    setDrilldownSelection(null);
  }

  const handleChangeRange = (nextRange: CustomRange | null) => {
    setCustomRange(nextRange);
    setDrilldownSelection(null);
  };

  const errorMessage = getPrepErrorMessage(prepQuery.isError, prepQuery.error);

  const settingsErrorMessage = getPrepErrorMessage(
    settingsQuery.isError,
    settingsQuery.error,
    "Could not load business settings"
  );

  const printReady = isPrepPrintReady(
    prepQuery.isSuccess,
    prepQuery.fetchStatus,
    settingsQuery.isReady
  );

  return (
    <div className="space-y-5 print:space-y-3">
      <PrepHeader
        data={data}
        itemsToMakeCount={itemsToMakeCount}
        hasRows={groupedRows.length > 0}
        settingsReady={printReady}
        onPrint={() => {
          window.print();
        }}
      />

      <ErrorBanner message={settingsErrorMessage} />

      <PrepControlsCard
        data={data}
        viewMode={viewMode}
        effectiveFrom={effectiveFrom}
        effectiveTo={effectiveTo}
        hasCustomRange={customRange !== null}
        isDefaultRange={isDefaultRange}
        showNoDemand={showNoDemand}
        wholeSeasonRange={wholeSeasonRange}
        onChangeViewMode={handleChangeViewMode}
        onChangeRange={handleChangeRange}
        onChangeShowNoDemand={setShowNoDemand}
      />

      <PrepStatusBanners data={data} negativeStockCount={negativeStockCount} />

      <PrepBody
        viewMode={viewMode}
        isLoading={prepQuery.isLoading}
        errorMessage={errorMessage}
        data={data}
        groupedRows={groupedRows}
        showNoDemand={showNoDemand}
        onShowAllItems={() => {
          setShowNoDemand(true);
        }}
        onOpenDrilldown={setDrilldownSelection}
      />

      <PrepPrintSheets
        ready={printReady}
        businessName={settingsQuery.settings?.businessName}
        data={data}
        groups={groupedRows}
      />

      <PrepDrilldownDialog
        target={drilldownTarget}
        rangeFrom={effectiveFrom}
        onClose={() => {
          setDrilldownSelection(null);
        }}
      />
    </div>
  );
};
