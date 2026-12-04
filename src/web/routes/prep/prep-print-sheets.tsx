import { Fragment } from "react";

import type { PrepRowData, PrepSummaryResponse } from "@/lib/api";
import { formatCompactDate, formatQuantity } from "@/lib/format";
import { STOCK_GROUP_LABELS } from "@/lib/labels";

import type { StockGroup } from "../../../shared/domain";
import { todayInKolkata } from "../../../shared/order-logic";

const MAX_DATES_PER_PRINT_SHEET = 7;

interface GroupedRows {
  group: StockGroup;
  rows: PrepRowData[];
}

interface DateChunk {
  dates: string[];
  includeOverdue: boolean;
  pageIndex: number;
}

const chunkDatesForPrint = (
  dates: readonly string[],
  hasOverdue: boolean
): DateChunk[] => {
  if (dates.length === 0) {
    return [{ dates: [], includeOverdue: hasOverdue, pageIndex: 0 }];
  }

  const chunks: DateChunk[] = [];
  let offset = 0;
  let pageIndex = 0;

  while (offset < dates.length) {
    const includeOverdue = pageIndex === 0 && hasOverdue;

    const capacity = includeOverdue
      ? MAX_DATES_PER_PRINT_SHEET - 1
      : MAX_DATES_PER_PRINT_SHEET;

    chunks.push({
      dates: dates.slice(offset, offset + capacity),
      includeOverdue,
      pageIndex,
    });

    offset += capacity;
    pageIndex += 1;
  }

  return chunks;
};

interface PrepPrintSheetsProps {
  ready: boolean;
  businessName: string | undefined;
  data: PrepSummaryResponse | undefined;
  groups: readonly GroupedRows[];
}

export const PrepPrintSheets = ({
  ready,
  businessName,
  data,
  groups,
}: PrepPrintSheetsProps) => {
  if (
    !ready ||
    businessName === undefined ||
    data === undefined ||
    groups.length === 0
  ) {
    return null;
  }

  const chunks = chunkDatesForPrint(data.dates, data.hasOverdue);
  const totalPages = chunks.length;
  const useLandscape = data.dates.length + (data.hasOverdue ? 1 : 0) > 4;

  return (
    <div className="hidden text-black print:block">
      {useLandscape ? (
        <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } }`}</style>
      ) : null}
      {chunks.map((chunk) => {
        const totalColumns =
          4 + (chunk.includeOverdue ? 1 : 0) + chunk.dates.length;

        const chunkRangeLabel =
          chunk.dates.length > 0
            ? `${formatCompactDate(chunk.dates[0] ?? data.range.from)} – ${formatCompactDate(chunk.dates.at(-1) ?? data.range.to)}`
            : `${formatCompactDate(data.range.from)} – ${formatCompactDate(data.range.to)}`;

        return (
          <section
            key={chunk.pageIndex}
            className={
              chunk.pageIndex > 0 ? "break-before-page space-y-3" : "space-y-3"
            }
          >
            <header className="border-b-2 border-black pb-2">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <div className="text-lg font-bold tracking-tight">
                    {businessName} — Kitchen Prep Sheet
                  </div>
                  <div className="text-sm">
                    Range: {formatCompactDate(data.range.from)} –{" "}
                    {formatCompactDate(data.range.to)}
                    {data.activeSeason === null
                      ? ""
                      : ` · ${data.activeSeason.name}`}
                    {totalPages > 1
                      ? ` · Dates ${chunkRangeLabel} (Sheet ${chunk.pageIndex + 1} of ${totalPages})`
                      : ""}
                  </div>
                </div>
                <div className="text-right text-xs">
                  Printed {formatCompactDate(todayInKolkata())}
                </div>
              </div>
            </header>

            <table className="kek-prep-table w-full border-collapse border border-black text-left text-sm">
              <thead className="border-b-2 border-black bg-white text-xs">
                <tr>
                  <th className="border border-black/40 px-2 py-1.5 font-bold">
                    Item
                  </th>
                  {chunk.includeOverdue ? (
                    <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-right font-bold whitespace-nowrap">
                      Overdue
                    </th>
                  ) : null}
                  {chunk.dates.map((date) => (
                    <th
                      key={date}
                      className="border border-black/40 px-2 py-1.5 text-right font-bold whitespace-nowrap"
                    >
                      {formatCompactDate(date)}
                    </th>
                  ))}
                  <th className="border border-black/40 px-2 py-1.5 text-right font-bold whitespace-nowrap">
                    Needed
                  </th>
                  <th className="border border-black/40 px-2 py-1.5 text-right font-bold whitespace-nowrap">
                    In stock
                  </th>
                  <th className="border border-black/40 px-2 py-1.5 text-right font-bold whitespace-nowrap">
                    To make
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((section) => (
                  <Fragment key={section.group}>
                    <tr className="bg-neutral-100">
                      <td
                        colSpan={totalColumns}
                        className="border border-black/40 px-2 py-1 text-xs font-bold tracking-wide uppercase"
                      >
                        {STOCK_GROUP_LABELS[section.group]}
                      </td>
                    </tr>

                    {section.rows.map((row) => {
                      const isNegativeStock = row.inStock < 0;
                      const needsWork = row.toMake > 0;

                      return (
                        <tr key={row.stockItemId}>
                          <td className="border border-black/40 px-2 py-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold">{row.name}</span>
                              {row.isEggless ? (
                                <span className="inline-block rounded border border-black px-1 text-[10px] font-bold uppercase">
                                  Eggless
                                </span>
                              ) : null}
                              {row.isActive ? null : (
                                <span className="inline-block rounded border border-black px-1 text-[10px] uppercase">
                                  Inactive
                                </span>
                              )}
                              <span className="text-xs">({row.unit})</span>
                            </div>
                          </td>

                          {chunk.includeOverdue ? (
                            <td className="border border-black/40 px-2 py-1.5 text-right font-mono text-sm whitespace-nowrap">
                              {row.overdue > 0 ? (
                                <span className="font-semibold">
                                  {formatQuantity(row.overdue, row.unit)}
                                </span>
                              ) : (
                                <span className="text-black/40">—</span>
                              )}
                            </td>
                          ) : null}

                          {chunk.dates.map((date) => {
                            const amount = row.byDate[date] ?? 0;

                            return (
                              <td
                                key={date}
                                className="border border-black/40 px-2 py-1.5 text-right font-mono text-sm whitespace-nowrap"
                              >
                                {amount > 0 ? (
                                  <span>
                                    {formatQuantity(amount, row.unit)}
                                  </span>
                                ) : (
                                  <span className="text-black/40">—</span>
                                )}
                              </td>
                            );
                          })}

                          <td className="border border-black/40 px-2 py-1.5 text-right font-mono text-sm font-semibold whitespace-nowrap">
                            {formatQuantity(row.needed, row.unit)}
                          </td>

                          <td className="border border-black/40 px-2 py-1.5 text-right font-mono text-sm whitespace-nowrap">
                            <div>{formatQuantity(row.inStock, row.unit)}</div>
                            {isNegativeStock ? (
                              <div className="font-sans text-[11px]">
                                Treated as 0
                              </div>
                            ) : null}
                          </td>

                          <td className="border border-black/40 px-2 py-1.5 text-right font-mono text-base whitespace-nowrap">
                            {needsWork ? (
                              <span className="inline-block border border-black px-1.5 py-0 font-bold">
                                {formatQuantity(row.toMake, row.unit)}
                              </span>
                            ) : (
                              <span className="text-xs text-black/60">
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
          </section>
        );
      })}
    </div>
  );
};
