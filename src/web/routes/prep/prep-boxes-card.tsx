import { PackageIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { PrepBoxRowData, PrepBoxSummaryData } from "@/lib/api";

export interface PrepBoxCardDrilldownSelection {
  kind: "box";
  boxKey: string;
  scope: { kind: "toPack" };
}

interface PrepBoxesCardProps {
  boxes: readonly PrepBoxRowData[];
  boxSummary: PrepBoxSummaryData;
  onOpenDrilldown: (selection: PrepBoxCardDrilldownSelection) => void;
}

const formatBoxCount = (count: number): string =>
  `${count} ${count === 1 ? "box" : "boxes"}`;

const formatOrderCount = (count: number): string =>
  `${count} ${count === 1 ? "order" : "orders"}`;

export const PrepBoxesCard = ({
  boxes,
  boxSummary,
  onOpenDrilldown,
}: PrepBoxesCardProps) => {
  if (boxes.length === 0) {
    return null;
  }

  const showSeasonHeader =
    boxSummary.totalSeasonBoxes !== boxSummary.totalBoxesToPack;

  return (
    <Card className="print:hidden">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <PackageIcon className="text-primary size-4 shrink-0" />
            <h2 className="text-sm font-semibold">Boxes to pack</h2>
            <Badge variant="secondary" className="font-mono text-xs">
              {boxSummary.totalBoxesToPack} to pack across{" "}
              {formatOrderCount(boxSummary.totalOrdersToPack)}
            </Badge>
          </div>

          {showSeasonHeader ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {boxSummary.totalSeasonBoxes} total this season
            </span>
          ) : null}
        </div>

        <div className="divide-border divide-y rounded-md border">
          {boxes.map((box) => {
            const hasBreakdown = box.egglessToPack > 0 || box.mixedToPack > 0;

            const showSeasonNote = box.seasonTotal !== box.toPack;

            return (
              <div
                key={box.key}
                className="flex items-start justify-between gap-3 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium">{box.name}</span>
                    {box.isCustomBox ? (
                      <Badge variant="outline" className="text-[10px]">
                        Custom
                      </Badge>
                    ) : null}
                  </div>

                  <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span>
                      {box.toPack > 0
                        ? formatOrderCount(box.orderCount)
                        : "None to pack in this range"}
                    </span>

                    {hasBreakdown ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {box.regularToPack > 0 ? (
                          <Badge
                            variant="outline"
                            className="h-5 px-1.5 text-[11px] font-normal"
                          >
                            {box.regularToPack} regular
                          </Badge>
                        ) : null}
                        {box.egglessToPack > 0 ? (
                          <Badge
                            variant="outline"
                            className="h-5 border-emerald-300/80 bg-emerald-50 px-1.5 text-[11px] font-normal text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-200"
                          >
                            {box.egglessToPack} eggless
                          </Badge>
                        ) : null}
                        {box.mixedToPack > 0 ? (
                          <Badge
                            variant="outline"
                            className="h-5 border-amber-300/80 bg-amber-50 px-1.5 text-[11px] font-normal text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
                          >
                            {box.mixedToPack} mixed
                          </Badge>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                  {box.toPack > 0 ? (
                    <button
                      type="button"
                      className="bg-primary/10 text-primary hover:bg-primary/18 cursor-pointer rounded-md px-2.5 py-1 font-mono text-sm font-bold whitespace-nowrap tabular-nums transition-colors"
                      onClick={() => {
                        onOpenDrilldown({
                          kind: "box",
                          boxKey: box.key,
                          scope: { kind: "toPack" },
                        });
                      }}
                    >
                      {formatBoxCount(box.toPack)}
                    </button>
                  ) : (
                    <span className="text-muted-foreground font-mono text-xs whitespace-nowrap tabular-nums">
                      0 to pack
                    </span>
                  )}

                  {showSeasonNote ? (
                    <span className="text-muted-foreground text-[11px] whitespace-nowrap tabular-nums">
                      {box.seasonTotal} season total
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};
