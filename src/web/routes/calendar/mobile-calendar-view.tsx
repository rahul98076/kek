import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  ChefHatIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  PrinterIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { PrintDaySlipsDialog } from "@/components/print-day-slips-dialog";
import { EgglessBadge, OrderStatusBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { api, orderQueryKeys, readApiError } from "@/lib/api";
import type { OrderSummary } from "@/lib/api";
import { formatRupees } from "@/lib/format";
import { FULFILMENT_LABELS } from "@/lib/labels";
import { ErrorBanner } from "@/routes/menu/form-controls";

import type { DerivedOrderStatus } from "../../../shared/domain";
import { formatTime12h, formatWeekdayShortDate } from "../../../shared/format";
import { todayInKolkata } from "../../../shared/order-logic";
import {
  buildMonthGrid,
  formatCompactOrderItems,
  formatDaySummaryLine,
  formatMonthStartIso,
  formatMonthTitle,
  formatRelativeDayLabel,
  groupOrdersByDate,
  parseIsoMonth,
  shiftCalendarMonth,
  sortDayOrders,
  summarizeDayOrders,
} from "./mobile-calendar-utils";
import type {
  CalendarDateGroup,
  CalendarMonth,
  MonthGrid,
} from "./mobile-calendar-utils";

type MobileCalendarMode = "month" | "upcoming";

const WEEKDAY_HEADERS = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;

const STATUS_BORDER_CLASS: Record<DerivedOrderStatus, string> = {
  confirmed: "border-l-blue-500 dark:border-l-blue-400",
  packed: "border-l-amber-500 dark:border-l-amber-400",
  completed: "border-l-emerald-500 dark:border-l-emerald-400",
  cancelled: "border-l-muted-foreground/40 opacity-75",
};

const getDayHeatClass = (
  count: number,
  maxCount: number,
  inCurrentMonth: boolean
): string => {
  if (count <= 0) {
    return inCurrentMonth
      ? "hover:bg-muted/70"
      : "bg-muted/40 hover:bg-muted/70";
  }

  if (!inCurrentMonth) {
    return "bg-muted/55 hover:bg-muted/80";
  }

  const denominator = Math.max(maxCount, 4);
  const ratio = count / denominator;

  if (ratio <= 0.25) {
    return "bg-primary/10 hover:bg-primary/15 dark:bg-primary/12 dark:hover:bg-primary/18";
  }

  if (ratio <= 0.5) {
    return "bg-primary/18 hover:bg-primary/24 dark:bg-primary/18 dark:hover:bg-primary/24";
  }

  if (ratio <= 0.75) {
    return "bg-primary/26 hover:bg-primary/32 dark:bg-primary/25 dark:hover:bg-primary/31";
  }

  return "bg-primary/34 hover:bg-primary/40 dark:bg-primary/32 dark:hover:bg-primary/38";
};

const formatOrderScheduleMeta = (order: OrderSummary): string => {
  const parts: string[] = [order.orderNo];

  if (order.dueTime !== null && order.dueTime.trim().length > 0) {
    parts.push(formatTime12h(order.dueTime));
  }

  if (order.dueSlot !== null && order.dueSlot.trim().length > 0) {
    parts.push(order.dueSlot.trim());
  }

  parts.push(FULFILMENT_LABELS[order.fulfilment]);

  return parts.join(" · ");
};

const MobileCalendarOrderCard = ({ order }: { order: OrderSummary }) => {
  const isCancelled = order.derivedStatus === "cancelled";
  const hasDueBalance = !isCancelled && order.money.balance > 0;
  const itemsText = formatCompactOrderItems(order.lines, 3);
  const showFooterBadges = order.hasEggless || hasDueBalance;

  return (
    <Link
      to={`/orders/${order.id}`}
      className={cn(
        "border-border bg-card hover:bg-muted/30 focus-visible:ring-ring block rounded-lg border border-l-4 px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:outline-none",
        STATUS_BORDER_CLASS[order.derivedStatus]
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "min-w-0 truncate text-sm font-semibold",
            isCancelled && "text-muted-foreground line-through"
          )}
        >
          {order.customer.name}
        </span>
        <span className="shrink-0">
          <OrderStatusBadge status={order.derivedStatus} />
        </span>
      </div>

      <p className="text-muted-foreground mt-0.5 truncate text-xs">
        {formatOrderScheduleMeta(order)}
      </p>

      {itemsText.length > 0 ? (
        <p className="text-foreground/90 mt-1.5 line-clamp-2 text-xs leading-relaxed">
          {itemsText}
        </p>
      ) : null}

      {showFooterBadges ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {order.hasEggless ? <EgglessBadge /> : null}
          {hasDueBalance ? (
            <Badge
              variant="outline"
              className="border-red-200 bg-red-50 text-red-800 tabular-nums dark:border-red-800/60 dark:bg-red-950/60 dark:text-red-200"
            >
              Due {formatRupees(order.money.balance)}
            </Badge>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
};

interface MobileMonthGridProps {
  grid: MonthGrid;
  today: string;
  selectedDate: string;
  countsByDate: ReadonlyMap<string, number>;
  maxDayCount: number;
  hasData: boolean;
  onSelectDate: (date: string) => void;
  onShiftMonth: (delta: number) => void;
  onJumpToday: () => void;
}

const getDayCountLabel = (count: number): string => {
  if (count === 0) {
    return "no orders";
  }

  return count === 1 ? "1 order" : `${count} orders`;
};

const getTodayRingClass = (isToday: boolean, isSelected: boolean): string => {
  if (!isToday) {
    return "";
  }

  return isSelected
    ? "ring-2 ring-primary/45 ring-offset-1 ring-offset-card"
    : "ring-2 ring-primary/80 ring-inset";
};

const MobileMonthGrid = ({
  grid,
  today,
  selectedDate,
  countsByDate,
  maxDayCount,
  hasData,
  onSelectDate,
  onShiftMonth,
  onJumpToday,
}: MobileMonthGridProps) => (
  <Card>
    <CardContent className="space-y-2.5 p-3">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="size-8"
            aria-label="Previous month"
            onClick={() => {
              onShiftMonth(-1);
            }}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="size-8"
            aria-label="Next month"
            onClick={() => {
              onShiftMonth(1);
            }}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>

        <h2 className="text-sm font-semibold tracking-tight">
          {formatMonthTitle(grid.year, grid.month)}
        </h2>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 px-2.5 text-xs"
          onClick={onJumpToday}
        >
          Today
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_HEADERS.map((weekday) => (
          <div
            key={weekday}
            className="text-muted-foreground py-0.5 text-[11px] font-medium"
          >
            {weekday}
          </div>
        ))}

        {grid.cells.map((cell) => {
          const count = countsByDate.get(cell.date) ?? 0;
          const isToday = cell.date === today;
          const isSelected = cell.date === selectedDate;
          const dateLabel = formatWeekdayShortDate(cell.date);

          const accessibleLabel = hasData
            ? `${dateLabel}, ${getDayCountLabel(count)}`
            : dateLabel;

          const unselectedText = cell.inCurrentMonth
            ? "text-foreground"
            : "text-muted-foreground";

          const cellAppearance = isSelected
            ? "bg-primary text-primary-foreground shadow-xs"
            : cn(
                unselectedText,
                getDayHeatClass(count, maxDayCount, cell.inCurrentMonth)
              );

          const todayRing = getTodayRingClass(isToday, isSelected);

          return (
            <button
              key={cell.date}
              type="button"
              aria-pressed={isSelected}
              aria-label={accessibleLabel}
              className={cn(
                "focus-visible:ring-ring flex h-12 cursor-pointer flex-col items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none",
                cellAppearance,
                todayRing
              )}
              onClick={() => {
                onSelectDate(cell.date);
              }}
            >
              <span className="text-xs leading-none font-semibold tabular-nums">
                {cell.dayNumber}
              </span>
              {count > 0 ? (
                <span
                  className={cn(
                    "mt-1 rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums",
                    isSelected
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-card/85 text-foreground ring-primary/25 dark:bg-card/80 dark:ring-primary/35 ring-1"
                  )}
                >
                  {count}
                </span>
              ) : (
                <span className="mt-1 h-3.5" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </CardContent>
  </Card>
);

interface MobileSelectedDayAgendaProps {
  selectedDate: string;
  orders: readonly OrderSummary[];
  isLoading: boolean;
  isError: boolean;
  hasData: boolean;
  onPrintDate: (date: string) => void;
}

const MobileSelectedDayAgendaBody = ({
  selectedDate,
  orders,
  isLoading,
  isError,
  hasData,
}: {
  selectedDate: string;
  orders: readonly OrderSummary[];
  isLoading: boolean;
  isError: boolean;
  hasData: boolean;
}) => {
  if (isLoading) {
    return (
      <p className="text-muted-foreground py-4 text-sm">Loading orders...</p>
    );
  }

  if (isError && !hasData) {
    return null;
  }

  if (!hasData) {
    return null;
  }

  if (orders.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center">
          <p className="text-muted-foreground text-sm">
            No orders due on {formatWeekdayShortDate(selectedDate)}.
          </p>
          <Button asChild size="sm" variant="outline">
            <Link to="/orders/new">
              <PlusIcon className="size-3.5" />
              New order
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      {orders.map((order) => (
        <MobileCalendarOrderCard key={order.id} order={order} />
      ))}
    </div>
  );
};

const MobileSelectedDayAgenda = ({
  selectedDate,
  orders,
  isLoading,
  isError,
  hasData,
  onPrintDate,
}: MobileSelectedDayAgendaProps) => {
  const summary = useMemo(() => summarizeDayOrders(orders), [orders]);

  const summaryLine = hasData
    ? formatDaySummaryLine(selectedDate, summary)
    : formatWeekdayShortDate(selectedDate);

  return (
    <section className="space-y-3" aria-label="Selected day agenda">
      <div className="space-y-2">
        <p className="text-sm font-semibold tracking-tight">{summaryLine}</p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              onPrintDate(selectedDate);
            }}
          >
            <PrinterIcon className="size-3.5" />
            Print day slips
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link
              to={`/prep?view=by-day&from=${selectedDate}&to=${selectedDate}`}
            >
              <ChefHatIcon className="size-3.5" />
              What to make
            </Link>
          </Button>
        </div>
      </div>

      <MobileSelectedDayAgendaBody
        selectedDate={selectedDate}
        orders={orders}
        isLoading={isLoading}
        isError={isError}
        hasData={hasData}
      />
    </section>
  );
};

interface MobileUpcomingAgendaProps {
  groups: readonly CalendarDateGroup<OrderSummary>[];
  today: string;
  isLoading: boolean;
  isError: boolean;
  hasData: boolean;
  onPrintDate: (date: string) => void;
}

const MobileUpcomingAgenda = ({
  groups,
  today,
  isLoading,
  isError,
  hasData,
  onPrintDate,
}: MobileUpcomingAgendaProps) => {
  if (isLoading) {
    return (
      <p className="text-muted-foreground py-6 text-sm">
        Loading upcoming orders...
      </p>
    );
  }

  if ((isError && !hasData) || !hasData) {
    return null;
  }

  if (groups.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-3 py-10 text-center">
          <p className="text-muted-foreground text-sm">
            No upcoming orders scheduled.
          </p>
          <Button asChild size="sm" variant="outline">
            <Link to="/orders/new">
              <PlusIcon className="size-3.5" />
              New order
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.date} className="space-y-2">
          <div className="bg-background/95 border-border/60 sticky top-[calc(3rem+env(safe-area-inset-top))] z-20 -mx-1 flex items-center justify-between gap-2 border-b px-1 py-2 backdrop-blur-xs">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-sm font-semibold">
                {formatRelativeDayLabel(group.date, today)}
              </h2>
              <Badge variant="secondary" className="shrink-0 tabular-nums">
                {group.orders.length}
              </Badge>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={`Print slips for ${formatWeekdayShortDate(group.date)}`}
                onClick={() => {
                  onPrintDate(group.date);
                }}
              >
                <PrinterIcon className="size-3.5" />
              </Button>
              <Button
                asChild
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={`What to make for ${formatWeekdayShortDate(group.date)}`}
              >
                <Link
                  to={`/prep?view=by-day&from=${group.date}&to=${group.date}`}
                >
                  <ChefHatIcon className="size-3.5" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {group.orders.map((order) => (
              <MobileCalendarOrderCard key={order.id} order={order} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

interface MobileCalendarOptionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showCancelled: boolean;
  onChangeShowCancelled: (checked: boolean) => void;
  onOpenPrintSlips: () => void;
}

const MobileCalendarOptionsDialog = ({
  open,
  onOpenChange,
  showCancelled,
  onChangeShowCancelled,
  onOpenPrintSlips,
}: MobileCalendarOptionsDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogTrigger asChild>
      <Button
        type="button"
        size="icon"
        variant="outline"
        className="relative size-8"
        aria-label="Calendar options"
      >
        <SlidersHorizontalIcon className="size-4" />
        {showCancelled ? (
          <span
            className="bg-primary absolute -top-0.5 -right-0.5 size-2 rounded-full"
            aria-hidden="true"
          />
        ) : null}
      </Button>
    </DialogTrigger>
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>Calendar options</DialogTitle>
        <DialogDescription>
          Filter calendar entries or print packing slips for a day.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 pt-1">
        <label
          htmlFor="mobile-calendar-show-cancelled"
          className="flex cursor-pointer items-center gap-2.5 text-sm"
        >
          <Checkbox
            id="mobile-calendar-show-cancelled"
            checked={showCancelled}
            onCheckedChange={(checked) => {
              onChangeShowCancelled(checked === true);
            }}
          />
          <span>Show cancelled orders</span>
        </label>

        <Button
          type="button"
          variant="outline"
          className="w-full justify-start"
          onClick={() => {
            onOpenChange(false);
            onOpenPrintSlips();
          }}
        >
          <PrinterIcon className="size-4" />
          Print day slips
        </Button>
      </div>
    </DialogContent>
  </Dialog>
);

const resolveInitialMonth = (isoDate: string): CalendarMonth =>
  parseIsoMonth(isoDate) ?? { year: 2026, month: 1 };

interface MobileCalendarViewProps {
  showCancelled: boolean;
  onChangeShowCancelled: (checked: boolean) => void;
}

export const MobileCalendarView = ({
  showCancelled,
  onChangeShowCancelled,
}: MobileCalendarViewProps) => {
  const today = todayInKolkata();
  const todayMonth = resolveInitialMonth(today);
  const [mode, setMode] = useState<MobileCalendarMode>("month");
  const [selectedDate, setSelectedDate] = useState(today);

  const [visibleMonth, setVisibleMonth] = useState<CalendarMonth>(todayMonth);

  const [optionsOpen, setOptionsOpen] = useState(false);
  const [printDate, setPrintDate] = useState(today);
  const [printSessionId, setPrintSessionId] = useState(0);
  const [printDayOpen, setPrintDayOpen] = useState(false);

  const grid = useMemo(
    () => buildMonthGrid(visibleMonth.year, visibleMonth.month),
    [visibleMonth.month, visibleMonth.year]
  );

  const monthOrdersQuery = useQuery({
    queryKey: [...orderQueryKeys.all, "calendar", grid.rangeFrom, grid.rangeTo],
    enabled: mode === "month",
    queryFn: async () => {
      const response = await api.api.orders.$get({
        query: {
          dueFrom: grid.rangeFrom,
          dueTo: grid.rangeTo,
        },
      });

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not load orders"));
      }

      const data = await response.json();

      return data.orders;
    },
  });

  const upcomingOrdersQuery = useQuery({
    queryKey: [...orderQueryKeys.all, "calendar", "upcoming", today],
    enabled: mode === "upcoming",
    queryFn: async () => {
      const response = await api.api.orders.$get({
        query: {
          dueFrom: today,
        },
      });

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not load orders"));
      }

      const data = await response.json();

      return data.orders;
    },
  });

  const visibleMonthOrders = useMemo(() => {
    const orders = monthOrdersQuery.data ?? [];

    return orders.filter(
      (order) => showCancelled || order.status !== "cancelled"
    );
  }, [monthOrdersQuery.data, showCancelled]);

  const { countsByDate, maxDayCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let max = 0;

    for (const order of visibleMonthOrders) {
      const nextCount = (counts.get(order.dueOn) ?? 0) + 1;

      counts.set(order.dueOn, nextCount);

      if (nextCount > max) {
        max = nextCount;
      }
    }

    return { countsByDate: counts, maxDayCount: max };
  }, [visibleMonthOrders]);

  const selectedDayOrders = useMemo(
    () =>
      sortDayOrders(
        visibleMonthOrders.filter((order) => order.dueOn === selectedDate)
      ),
    [selectedDate, visibleMonthOrders]
  );

  const upcomingGroups = useMemo(() => {
    const orders = (upcomingOrdersQuery.data ?? []).filter(
      (order) => showCancelled || order.status !== "cancelled"
    );

    return groupOrdersByDate(orders);
  }, [showCancelled, upcomingOrdersQuery.data]);

  const activeQuery = mode === "month" ? monthOrdersQuery : upcomingOrdersQuery;

  const openPrintDialogForDate = (date: string) => {
    setPrintDate(date);
    setPrintSessionId((current) => current + 1);
    setPrintDayOpen(true);
  };

  const handleSelectDate = (date: string) => {
    setSelectedDate(date);
    const targetMonth = parseIsoMonth(date);

    if (
      targetMonth !== null &&
      (targetMonth.year !== visibleMonth.year ||
        targetMonth.month !== visibleMonth.month)
    ) {
      setVisibleMonth(targetMonth);
    }
  };

  const handleShiftMonth = (delta: number) => {
    const nextMonth = shiftCalendarMonth(visibleMonth, delta);

    setVisibleMonth(nextMonth);

    const isTodayMonth =
      nextMonth.year === todayMonth.year &&
      nextMonth.month === todayMonth.month;

    setSelectedDate(isTodayMonth ? today : formatMonthStartIso(nextMonth));
  };

  const handleJumpToday = () => {
    setVisibleMonth(todayMonth);
    setSelectedDate(today);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">Calendar</h1>

        <div className="flex items-center gap-1.5">
          <fieldset className="bg-muted inline-flex rounded-lg border-0 p-0.5">
            <legend className="sr-only">Mobile calendar view</legend>
            <button
              type="button"
              aria-pressed={mode === "month"}
              className={cn(
                "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "month"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => {
                setMode("month");
              }}
            >
              Month
            </button>
            <button
              type="button"
              aria-pressed={mode === "upcoming"}
              className={cn(
                "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "upcoming"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => {
                setMode("upcoming");
              }}
            >
              Upcoming
            </button>
          </fieldset>

          <MobileCalendarOptionsDialog
            open={optionsOpen}
            onOpenChange={setOptionsOpen}
            showCancelled={showCancelled}
            onChangeShowCancelled={onChangeShowCancelled}
            onOpenPrintSlips={() => {
              openPrintDialogForDate(mode === "month" ? selectedDate : today);
            }}
          />
        </div>
      </div>

      {activeQuery.isError ? (
        <ErrorBanner
          message={
            activeQuery.error instanceof Error
              ? activeQuery.error.message
              : "Could not load orders"
          }
        />
      ) : null}

      {mode === "month" ? (
        <div className="space-y-4">
          <MobileMonthGrid
            grid={grid}
            today={today}
            selectedDate={selectedDate}
            countsByDate={countsByDate}
            maxDayCount={maxDayCount}
            hasData={monthOrdersQuery.data !== undefined}
            onSelectDate={handleSelectDate}
            onShiftMonth={handleShiftMonth}
            onJumpToday={handleJumpToday}
          />

          <MobileSelectedDayAgenda
            selectedDate={selectedDate}
            orders={selectedDayOrders}
            isLoading={monthOrdersQuery.isLoading}
            isError={monthOrdersQuery.isError}
            hasData={monthOrdersQuery.data !== undefined}
            onPrintDate={openPrintDialogForDate}
          />
        </div>
      ) : (
        <MobileUpcomingAgenda
          groups={upcomingGroups}
          today={today}
          isLoading={upcomingOrdersQuery.isLoading}
          isError={upcomingOrdersQuery.isError}
          hasData={upcomingOrdersQuery.data !== undefined}
          onPrintDate={openPrintDialogForDate}
        />
      )}

      <PrintDaySlipsDialog
        key={`${printDate}-${printSessionId}`}
        open={printDayOpen}
        onOpenChange={setPrintDayOpen}
        defaultDate={printDate}
      />
    </div>
  );
};
