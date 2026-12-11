import type {
  DatesSetArg,
  EventClickArg,
  EventContentArg,
} from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import listPlugin from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon, PrinterIcon } from "lucide-react";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router";
import { z } from "zod";

import { PrintDaySlipsDialog } from "@/components/print-day-slips-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { api, orderQueryKeys, readApiError } from "@/lib/api";
import { DERIVED_ORDER_STATUS_LABELS } from "@/lib/labels";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { DERIVED_ORDER_STATUSES } from "../../../shared/domain";
import {
  addDaysIso,
  nowInKolkataLocalDateTime,
  subtractDaysIso,
  todayInKolkata,
} from "../../../shared/order-logic";
import { CALENDAR_STATUS_CLASS, orderToCalendarEvent } from "./calendar-events";
import type { CalendarEventMeta } from "./calendar-events";
import { MobileCalendarView } from "./mobile-calendar-view";

type CalendarViewType =
  | "dayGridMonth"
  | "timeGridWeek"
  | "timeGridDay"
  | "listWeek";

const CALENDAR_VIEWS: readonly { type: CalendarViewType; label: string }[] = [
  { type: "dayGridMonth", label: "Month" },
  { type: "timeGridWeek", label: "Week" },
  { type: "timeGridDay", label: "Day" },
  { type: "listWeek", label: "List" },
];

const CALENDAR_PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin];
const DESKTOP_CALENDAR_QUERY = "(min-width: 768px)";

const subscribeDesktopCalendar = (onStoreChange: () => void): (() => void) => {
  const mediaQuery = window.matchMedia(DESKTOP_CALENDAR_QUERY);

  mediaQuery.addEventListener("change", onStoreChange);

  return () => {
    mediaQuery.removeEventListener("change", onStoreChange);
  };
};

const getDesktopCalendarSnapshot = (): boolean =>
  window.matchMedia(DESKTOP_CALENDAR_QUERY).matches;

const useIsDesktopCalendar = (): boolean =>
  useSyncExternalStore(
    subscribeDesktopCalendar,
    getDesktopCalendarSnapshot,
    () => true
  );

interface DateRange {
  from: string;
  to: string;
}

const getInitialDateRange = (): DateRange => {
  const today = todayInKolkata();

  return {
    from: subtractDaysIso(today, 7),
    to: addDaysIso(today, 35),
  };
};

const calendarEventMetaSchema = z.object({
  orderId: z.number(),
  orderNo: z.string(),
  customerName: z.string(),
  itemCount: z.number(),
  dueSlot: z.string().nullable(),
  derivedStatus: z.enum(DERIVED_ORDER_STATUSES),
  hasEggless: z.boolean(),
  hasUnpaidBalance: z.boolean(),
  balance: z.number(),
});

const CalendarEventCard = ({ info }: { info: EventContentArg }) => {
  const parsed = calendarEventMetaSchema.safeParse(info.event.extendedProps);

  if (!parsed.success) {
    return <span className="truncate text-xs">{info.event.title}</span>;
  }

  const meta: CalendarEventMeta = parsed.data;

  const isCancelled = meta.derivedStatus === "cancelled";
  const itemLabel = meta.itemCount === 1 ? "1 item" : `${meta.itemCount} items`;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-1 overflow-hidden px-1 py-0.5 text-[11px] leading-tight",
        isCancelled && "line-through"
      )}
    >
      {info.timeText.length > 0 ? (
        <span className="shrink-0 font-semibold">{info.timeText}</span>
      ) : null}
      {meta.dueSlot !== null && meta.dueSlot.length > 0 ? (
        <span className="shrink-0 rounded bg-black/10 px-1 text-[10px] font-medium dark:bg-white/15">
          {meta.dueSlot}
        </span>
      ) : null}
      <span className="shrink-0 font-mono font-semibold">{meta.orderNo}</span>
      <span className="min-w-0 truncate">{meta.customerName}</span>
      <span className={cn("shrink-0", !isCancelled && "opacity-75")}>
        ({itemLabel})
      </span>
      {meta.hasEggless ? (
        <span
          className="shrink-0 rounded border border-emerald-500/50 bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/80 dark:text-emerald-200"
          title="Contains eggless items"
        >
          Eggless
        </span>
      ) : null}
      {meta.hasUnpaidBalance ? (
        <span
          className="shrink-0 rounded border border-red-400/60 bg-red-100 px-1 text-[10px] font-semibold text-red-900 dark:border-red-500/40 dark:bg-red-950/80 dark:text-red-200"
          title="Has unpaid balance"
        >
          Due
        </span>
      ) : null}
    </div>
  );
};

const renderCalendarEventContent = (info: EventContentArg) => (
  <CalendarEventCard info={info} />
);

interface DesktopCalendarViewProps {
  showCancelled: boolean;
  onChangeShowCancelled: (checked: boolean) => void;
}

const DesktopCalendarView = ({
  showCancelled,
  onChangeShowCancelled,
}: DesktopCalendarViewProps) => {
  const navigate = useNavigate();
  const calendarRef = useRef<FullCalendar>(null);

  const [activeView, setActiveView] =
    useState<CalendarViewType>("dayGridMonth");

  const [title, setTitle] = useState("");
  const [printDayOpen, setPrintDayOpen] = useState(false);

  const [visibleRange, setVisibleRange] =
    useState<DateRange>(getInitialDateRange);

  const ordersQuery = useQuery({
    queryKey: [
      ...orderQueryKeys.all,
      "calendar",
      visibleRange.from,
      visibleRange.to,
    ],
    queryFn: async () => {
      const response = await api.api.orders.$get({
        query: {
          dueFrom: visibleRange.from,
          dueTo: visibleRange.to,
        },
      });

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not load orders"));
      }

      const data = await response.json();

      return data.orders;
    },
  });

  const events = useMemo(() => {
    const orders = ordersQuery.data ?? [];

    return orders
      .filter((order) => showCancelled || order.status !== "cancelled")
      .map(orderToCalendarEvent);
  }, [ordersQuery.data, showCancelled]);

  const handleDatesSet = (arg: DatesSetArg) => {
    const nextFrom = arg.startStr.slice(0, 10);
    const nextTo = subtractDaysIso(arg.endStr.slice(0, 10), 1);

    setTitle(arg.view.title);

    const viewType = CALENDAR_VIEWS.find((v) => v.type === arg.view.type)?.type;

    if (viewType !== undefined) {
      setActiveView(viewType);
    }

    setVisibleRange((prev) =>
      prev.from === nextFrom && prev.to === nextTo
        ? prev
        : { from: nextFrom, to: nextTo }
    );
  };

  const handleEventClick = (arg: EventClickArg) => {
    const parsed = calendarEventMetaSchema.safeParse(arg.event.extendedProps);

    if (parsed.success) {
      void navigate(`/orders/${parsed.data.orderId}`);
    }
  };

  const runCalendarAction = (action: "prev" | "next" | "today") => {
    const calApi = calendarRef.current?.getApi();

    if (calApi === undefined) {
      return;
    }

    if (action === "prev") {
      calApi.prev();
    } else if (action === "next") {
      calApi.next();
    } else {
      calApi.gotoDate(todayInKolkata());
    }
  };

  const handleChangeView = (view: CalendarViewType) => {
    setActiveView(view);
    calendarRef.current?.getApi().changeView(view);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
          <p className="text-muted-foreground text-sm">
            Orders scheduled by due date and time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="calendar-show-cancelled"
            className="flex cursor-pointer items-center gap-2 text-sm"
          >
            <Checkbox
              id="calendar-show-cancelled"
              checked={showCancelled}
              onCheckedChange={(checked) => {
                onChangeShowCancelled(checked === true);
              }}
            />
            <span>Show cancelled</span>
          </label>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setPrintDayOpen(true);
            }}
          >
            <PrinterIcon className="size-4" />
            Print day slips
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Previous period"
                onClick={() => {
                  runCalendarAction("prev");
                }}
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  runCalendarAction("today");
                }}
              >
                Today
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Next period"
                onClick={() => {
                  runCalendarAction("next");
                }}
              >
                <ChevronRightIcon className="size-4" />
              </Button>
              {title.length > 0 ? (
                <h2 className="ml-1.5 text-sm font-semibold sm:text-base">
                  {title}
                </h2>
              ) : null}
            </div>

            <fieldset
              className="flex flex-wrap items-center gap-1 border-0 p-0"
              aria-label="Calendar view"
            >
              {CALENDAR_VIEWS.map((view) => (
                <Button
                  key={view.type}
                  type="button"
                  size="sm"
                  variant={activeView === view.type ? "default" : "outline"}
                  aria-pressed={activeView === view.type}
                  onClick={() => {
                    handleChangeView(view.type);
                  }}
                >
                  {view.label}
                </Button>
              ))}
            </fieldset>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {DERIVED_ORDER_STATUSES.map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5">
                <span
                  className={cn(
                    "inline-block size-2.5 rounded-sm border",
                    CALENDAR_STATUS_CLASS[status]
                  )}
                />
                <span className="text-muted-foreground">
                  {DERIVED_ORDER_STATUS_LABELS[status]}
                </span>
              </span>
            ))}
            <span className="text-muted-foreground">·</span>
            <span className="rounded border border-emerald-500/50 bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/80 dark:text-emerald-200">
              Eggless
            </span>
            <span className="rounded border border-red-400/60 bg-red-100 px-1 text-[10px] font-semibold text-red-900 dark:border-red-500/40 dark:bg-red-950/80 dark:text-red-200">
              Due
            </span>
          </div>
        </CardContent>
      </Card>

      {ordersQuery.isError ? (
        <ErrorBanner
          message={
            ordersQuery.error instanceof Error
              ? ordersQuery.error.message
              : "Could not load orders"
          }
        />
      ) : null}

      <div className="kek-calendar border-border bg-card overflow-hidden rounded-lg border p-2 sm:p-3">
        <FullCalendar
          ref={calendarRef}
          plugins={CALENDAR_PLUGINS}
          initialView="dayGridMonth"
          initialDate={todayInKolkata()}
          now={() => nowInKolkataLocalDateTime()}
          headerToolbar={false}
          firstDay={1}
          height="auto"
          eventDisplay="block"
          dayMaxEvents={4}
          scrollTime="08:00:00"
          nowIndicator
          events={events}
          datesSet={handleDatesSet}
          eventClick={handleEventClick}
          eventContent={renderCalendarEventContent}
        />
      </div>

      <PrintDaySlipsDialog open={printDayOpen} onOpenChange={setPrintDayOpen} />
    </div>
  );
};

export const CalendarPage = () => {
  const isDesktop = useIsDesktopCalendar();
  const [showCancelled, setShowCancelled] = useState(false);

  if (!isDesktop) {
    return (
      <MobileCalendarView
        showCancelled={showCancelled}
        onChangeShowCancelled={setShowCancelled}
      />
    );
  }

  return (
    <DesktopCalendarView
      showCancelled={showCancelled}
      onChangeShowCancelled={setShowCancelled}
    />
  );
};
