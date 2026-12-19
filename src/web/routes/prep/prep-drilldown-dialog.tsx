import { PackageCheckIcon } from "lucide-react";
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
import type {
  PrepBoxContributorData,
  PrepBoxRowData,
  PrepContributorData,
  PrepPackProductRowData,
  PrepPackSizeRowData,
  PrepRowData,
} from "@/lib/api";
import { formatCompactDate, formatQuantity } from "@/lib/format";

import { summarizeContributorSources } from "../../../shared/prep";
import type { PrepDayOverviewOrder } from "../../../shared/prep";

export interface PrepItemDrilldownTarget {
  kind: "item";
  row: PrepRowData;
  title: string;
  total: number;
  contributors: readonly PrepContributorData[];
}

export interface PrepBoxDrilldownTarget {
  kind: "box";
  box: PrepBoxRowData;
  title: string;
  total: number;
  contributors: readonly PrepBoxContributorData[];
}

export interface PrepDayDrilldownTarget {
  kind: "day";
  title: string;
  orders: readonly PrepDayOverviewOrder[];
}

export interface PrepPackDrilldownTarget {
  kind: "pack";
  product: PrepPackProductRowData;
  size: PrepPackSizeRowData;
}

export type PrepDrilldownTarget =
  | PrepItemDrilldownTarget
  | PrepBoxDrilldownTarget
  | PrepDayDrilldownTarget
  | PrepPackDrilldownTarget;

const formatBoxCount = (count: number): string =>
  `${count} ${count === 1 ? "box" : "boxes"}`;

const formatPackCount = (count: number): string =>
  `${count} ${count === 1 ? "pack" : "packs"}`;

const summarizeBoxContributors = (
  contributors: readonly PrepBoxContributorData[]
) => {
  let regular = 0;
  let eggless = 0;
  let mixed = 0;

  for (const contributor of contributors) {
    regular += contributor.regularQuantity;
    eggless += contributor.egglessQuantity;
    mixed += contributor.mixedQuantity;
  }

  return { regular, eggless, mixed };
};

const formatBoxModeBreakdown = (counts: {
  regularQuantity: number;
  egglessQuantity: number;
  mixedQuantity: number;
}): string | null => {
  const modeCount =
    Number(counts.regularQuantity > 0) +
    Number(counts.egglessQuantity > 0) +
    Number(counts.mixedQuantity > 0);

  if (modeCount <= 1) {
    return null;
  }

  return [
    counts.regularQuantity > 0 ? `${counts.regularQuantity} regular` : null,
    counts.egglessQuantity > 0 ? `${counts.egglessQuantity} eggless` : null,
    counts.mixedQuantity > 0 ? `${counts.mixedQuantity} mixed` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
};

const MixedBoxBadge = () => (
  <Badge
    variant="outline"
    className="border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200"
  >
    Mixed
  </Badge>
);

interface PrepDrilldownDialogProps {
  target: PrepDrilldownTarget | null;
  rangeFrom: string;
  rangeTo: string;
  onClose: () => void;
}

const ItemDrilldownContent = ({
  target,
  rangeFrom,
  onClose,
}: {
  target: PrepItemDrilldownTarget;
  rangeFrom: string;
  onClose: () => void;
}) => {
  const { directQuantity, boxQuantity } = summarizeContributorSources(
    target.contributors
  );

  return (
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

      {boxQuantity > 0 ? (
        <div className="bg-muted/50 border-border flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-xs">
          <span>
            <span className="text-muted-foreground">Direct: </span>
            <span className="font-mono font-semibold">
              {formatQuantity(directQuantity, target.row.unit)}
            </span>
          </span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <span>
            <span className="text-muted-foreground">From boxes: </span>
            <span className="font-mono font-semibold">
              {formatQuantity(boxQuantity, target.row.unit)}
            </span>
          </span>
        </div>
      ) : null}

      <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {target.contributors.map((contributor) => {
          const isOverdue = contributor.dueOn < rangeFrom;

          return (
            <div
              key={`${contributor.orderId}-${contributor.dueOn}`}
              className="border-border space-y-2 rounded-md border px-3 py-2 text-sm"
            >
              <div className="flex items-start justify-between gap-3">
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

              {contributor.lines.length > 0 ? (
                <ul className="border-border/60 space-y-1 border-t pt-1.5 text-xs">
                  {contributor.lines.map((line) => (
                    <li
                      key={line.lineId}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="text-muted-foreground truncate">
                          {line.lineName} × {line.lineQuantity}
                        </span>
                        {line.isBox ? (
                          <Badge
                            variant="secondary"
                            className="h-4 px-1.5 text-[10px] font-medium"
                          >
                            Box
                          </Badge>
                        ) : null}
                      </div>
                      <span className="text-muted-foreground shrink-0 font-mono">
                        → {formatQuantity(line.quantity, target.row.unit)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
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
  );
};

const BoxDrilldownContent = ({
  target,
  rangeFrom,
  onClose,
}: {
  target: PrepBoxDrilldownTarget;
  rangeFrom: string;
  onClose: () => void;
}) => {
  const breakdown = summarizeBoxContributors(target.contributors);
  const showBreakdown = breakdown.eggless > 0 || breakdown.mixed > 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <span>{target.box.name}</span>
          {target.box.isCustomBox ? (
            <Badge variant="outline">Custom box</Badge>
          ) : null}
        </DialogTitle>
        <DialogDescription>
          {target.title} · {formatBoxCount(target.total)} across{" "}
          {target.contributors.length}{" "}
          {target.contributors.length === 1 ? "order" : "orders"}
        </DialogDescription>
      </DialogHeader>

      {showBreakdown ? (
        <div className="bg-muted/50 border-border flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-xs">
          <span>
            <span className="text-muted-foreground">Regular: </span>
            <span className="font-mono font-semibold">{breakdown.regular}</span>
          </span>
          {breakdown.eggless > 0 ? (
            <>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                <span className="text-muted-foreground">Eggless: </span>
                <span className="font-mono font-semibold">
                  {breakdown.eggless}
                </span>
              </span>
            </>
          ) : null}
          {breakdown.mixed > 0 ? (
            <>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                <span className="text-muted-foreground">Mixed: </span>
                <span className="font-mono font-semibold">
                  {breakdown.mixed}
                </span>
              </span>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {target.contributors.map((contributor) => {
          const isOverdue = contributor.dueOn < rangeFrom;
          const modeBreakdown = formatBoxModeBreakdown(contributor);

          return (
            <div
              key={`${contributor.orderId}-${contributor.dueOn}`}
              className="border-border flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm"
            >
              <div className="min-w-0 flex-1 space-y-1">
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
                  {contributor.egglessQuantity > 0 ? <EgglessBadge /> : null}
                  {contributor.mixedQuantity > 0 ? <MixedBoxBadge /> : null}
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
                  {modeBreakdown === null ? null : (
                    <span>· {modeBreakdown}</span>
                  )}
                </div>
              </div>

              <span className="shrink-0 font-mono text-sm font-semibold">
                {formatBoxCount(contributor.quantity)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="border-border flex items-center justify-between border-t pt-3 text-sm font-semibold">
        <span>Total</span>
        <span className="font-mono">{formatBoxCount(target.total)}</span>
      </div>
    </>
  );
};

const DayDrilldownContent = ({
  target,
  rangeFrom,
  onClose,
}: {
  target: PrepDayDrilldownTarget;
  rangeFrom: string;
  onClose: () => void;
}) => (
  <>
    <DialogHeader>
      <DialogTitle>{target.title}</DialogTitle>
      <DialogDescription>
        {target.orders.length} open unpacked{" "}
        {target.orders.length === 1 ? "order" : "orders"}
      </DialogDescription>
    </DialogHeader>

    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
      {target.orders.map((order) => {
        const isOverdue = order.dueOn < rangeFrom;

        return (
          <div
            key={order.orderId}
            className="border-border space-y-2 rounded-md border px-3 py-2.5 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Link
                  to={`/orders/${order.orderId}`}
                  onClick={onClose}
                  className="text-primary font-mono text-xs font-semibold hover:underline"
                >
                  {order.orderNo}
                </Link>
                <span className="truncate font-medium">
                  {order.customerName}
                </span>
              </div>

              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <span>Due {formatCompactDate(order.dueOn)}</span>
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

            {order.boxes.length > 0 ? (
              <div className="border-border/60 space-y-1 border-t pt-1.5 text-xs">
                <div className="text-muted-foreground text-[11px] font-medium uppercase">
                  Boxes
                </div>
                <ul className="space-y-1">
                  {order.boxes.map((box) => {
                    const modeBreakdown = formatBoxModeBreakdown(box);

                    return (
                      <li
                        key={box.key}
                        className="flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium">
                              {box.name}
                            </span>
                            {box.egglessQuantity > 0 ? <EgglessBadge /> : null}
                            {box.mixedQuantity > 0 ? <MixedBoxBadge /> : null}
                          </div>
                          {modeBreakdown === null ? null : (
                            <div className="text-muted-foreground text-[11px]">
                              {modeBreakdown}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 font-mono font-semibold">
                          {formatBoxCount(box.quantity)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {order.items.length > 0 ? (
              <ul className="border-border/60 space-y-1 border-t pt-1.5 text-xs">
                {order.items.map((item) => (
                  <li
                    key={item.stockItemId}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="truncate">{item.name}</span>
                      {item.isEggless ? <EgglessBadge /> : null}
                    </div>
                    <span className="shrink-0 font-mono font-semibold">
                      {formatQuantity(item.quantity, item.unit)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  </>
);

const PackDrilldownContent = ({
  target,
  rangeFrom,
  rangeTo,
  onClose,
}: {
  target: PrepPackDrilldownTarget;
  rangeFrom: string;
  rangeTo: string;
  onClose: () => void;
}) => {
  const { product, size } = target;
  const isBox = product.category === "box";

  const showBreakdown =
    isBox && (size.egglessToPack > 0 || size.mixedToPack > 0);

  const showSeasonTotal = size.seasonTotal !== size.toPack;

  const packingParams = new URLSearchParams();

  if (rangeFrom.length > 0 && rangeTo.length > 0) {
    packingParams.set("from", rangeFrom);
    packingParams.set("to", rangeTo);
  }

  packingParams.set("item", size.key);
  const packingUrl = `/packing?${packingParams.toString()}`;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <span>
            {product.productName} · {size.sizeLabel}
          </span>
          {product.egglessMode === "eggless" ? <EgglessBadge /> : null}
          {product.egglessMode === "mixed" ? <MixedBoxBadge /> : null}
          {product.isCustomBox ? (
            <Badge variant="outline">Custom box</Badge>
          ) : null}
        </DialogTitle>
        <DialogDescription>
          {formatPackCount(size.toPack)} across {size.orderCount}{" "}
          {size.orderCount === 1 ? "order" : "orders"}
          {showSeasonTotal ? ` · ${size.seasonTotal} season total` : ""}
        </DialogDescription>
      </DialogHeader>

      {showBreakdown ? (
        <div className="bg-muted/50 border-border flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-xs">
          <span>
            <span className="text-muted-foreground">Regular: </span>
            <span className="font-mono font-semibold">
              {size.regularToPack}
            </span>
          </span>
          {size.egglessToPack > 0 ? (
            <>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                <span className="text-muted-foreground">Eggless: </span>
                <span className="font-mono font-semibold">
                  {size.egglessToPack}
                </span>
              </span>
            </>
          ) : null}
          {size.mixedToPack > 0 ? (
            <>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                <span className="text-muted-foreground">Mixed: </span>
                <span className="font-mono font-semibold">
                  {size.mixedToPack}
                </span>
              </span>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {size.contributors.map((contributor) => {
          const isOverdue = contributor.dueOn < rangeFrom;

          const modeBreakdown = isBox
            ? formatBoxModeBreakdown(contributor)
            : null;

          return (
            <div
              key={`${contributor.orderId}-${contributor.dueOn}`}
              className="border-border flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm"
            >
              <div className="min-w-0 flex-1 space-y-1">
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
                  {isBox && contributor.egglessQuantity > 0 ? (
                    <EgglessBadge />
                  ) : null}
                  {isBox && contributor.mixedQuantity > 0 ? (
                    <MixedBoxBadge />
                  ) : null}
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
                  {modeBreakdown === null ? null : (
                    <span>· {modeBreakdown}</span>
                  )}
                </div>
              </div>

              <span className="shrink-0 font-mono text-sm font-semibold">
                {formatPackCount(contributor.quantity)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm font-semibold">
        <div className="flex items-center gap-2">
          <span>Total:</span>
          <span className="font-mono">{formatPackCount(size.toPack)}</span>
        </div>
        <Button size="sm" variant="outline" asChild>
          <Link to={packingUrl} onClick={onClose}>
            <PackageCheckIcon className="size-3.5" />
            Open in Packing
          </Link>
        </Button>
      </div>
    </>
  );
};

export const PrepDrilldownDialog = ({
  target,
  rangeFrom,
  rangeTo,
  onClose,
}: PrepDrilldownDialogProps) => {
  const renderContent = () => {
    if (target === null) {
      return null;
    }

    if (target.kind === "item") {
      return (
        <ItemDrilldownContent
          target={target}
          rangeFrom={rangeFrom}
          onClose={onClose}
        />
      );
    }

    if (target.kind === "box") {
      return (
        <BoxDrilldownContent
          target={target}
          rangeFrom={rangeFrom}
          onClose={onClose}
        />
      );
    }

    if (target.kind === "pack") {
      return (
        <PackDrilldownContent
          target={target}
          rangeFrom={rangeFrom}
          rangeTo={rangeTo}
          onClose={onClose}
        />
      );
    }

    return (
      <DayDrilldownContent
        target={target}
        rangeFrom={rangeFrom}
        onClose={onClose}
      />
    );
  };

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-lg">{renderContent()}</DialogContent>
    </Dialog>
  );
};
