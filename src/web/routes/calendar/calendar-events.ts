import type { EventInput } from "@fullcalendar/core";

import type { OrderSummary } from "@/lib/api";

import type { DerivedOrderStatus } from "../../../shared/domain";
import { addDaysIso } from "../../../shared/order-logic";

const TIME_24H_RE = /^(?<hour>[01]\d|2[0-3]):(?<minute>[0-5]\d)$/u;

export interface CalendarEventColors {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
}

export const CALENDAR_STATUS_COLORS: Record<
  DerivedOrderStatus,
  CalendarEventColors
> = {
  confirmed: {
    backgroundColor: "#dbeafe",
    borderColor: "#93c5fd",
    textColor: "#1e40af",
  },
  packed: {
    backgroundColor: "#fef3c7",
    borderColor: "#fcd34d",
    textColor: "#92400e",
  },
  completed: {
    backgroundColor: "#d1fae5",
    borderColor: "#6ee7b7",
    textColor: "#065f46",
  },
  cancelled: {
    backgroundColor: "#f4f4f5",
    borderColor: "#d4d4d8",
    textColor: "#71717a",
  },
};

export interface CalendarEventMeta {
  orderId: number;
  orderNo: string;
  customerName: string;
  itemCount: number;
  dueSlot: string | null;
  derivedStatus: DerivedOrderStatus;
  hasEggless: boolean;
  hasUnpaidBalance: boolean;
  balance: number;
}

const addMinutesToIsoDateTime = (
  dueOn: string,
  dueTime: string,
  minutesToAdd: number
): string => {
  const match = TIME_24H_RE.exec(dueTime);

  if (match?.groups === undefined) {
    return `${dueOn}T${dueTime}:00`;
  }

  const totalMinutes =
    Number(match.groups.hour) * 60 + Number(match.groups.minute) + minutesToAdd;

  const dayOffset = Math.floor(totalMinutes / (24 * 60));
  const minuteInDay = totalMinutes % (24 * 60);
  const endHour = String(Math.floor(minuteInDay / 60)).padStart(2, "0");
  const endMinute = String(minuteInDay % 60).padStart(2, "0");
  const endDate = dayOffset > 0 ? addDaysIso(dueOn, dayOffset) : dueOn;

  return `${endDate}T${endHour}:${endMinute}:00`;
};

const countOrderItems = (order: OrderSummary): number => {
  let total = 0;

  for (const line of order.lines) {
    total += line.quantity;
  }

  return total;
};

export const orderToCalendarEvent = (order: OrderSummary): EventInput => {
  const itemCount = countOrderItems(order);
  const colors = CALENDAR_STATUS_COLORS[order.derivedStatus];
  const itemLabel = itemCount === 1 ? "1 item" : `${itemCount} items`;

  const slotPrefix =
    order.dueSlot !== null && order.dueSlot.trim().length > 0
      ? `[${order.dueSlot.trim()}] `
      : "";

  const title = `${slotPrefix}${order.orderNo} · ${order.customer.name} (${itemLabel})`;

  const hasTime =
    order.dueTime !== null && TIME_24H_RE.test(order.dueTime.trim());

  const extendedProps: CalendarEventMeta = {
    orderId: order.id,
    orderNo: order.orderNo,
    customerName: order.customer.name,
    itemCount,
    dueSlot: order.dueSlot,
    derivedStatus: order.derivedStatus,
    hasEggless: order.hasEggless,
    hasUnpaidBalance: order.money.balance > 0,
    balance: order.money.balance,
  };

  if (hasTime && order.dueTime !== null) {
    const trimmedTime = order.dueTime.trim();

    return {
      id: String(order.id),
      title,
      start: `${order.dueOn}T${trimmedTime}:00`,
      end: addMinutesToIsoDateTime(order.dueOn, trimmedTime, 30),
      allDay: false,
      backgroundColor: colors.backgroundColor,
      borderColor: colors.borderColor,
      textColor: colors.textColor,
      extendedProps,
    };
  }

  return {
    id: String(order.id),
    title,
    start: order.dueOn,
    allDay: true,
    backgroundColor: colors.backgroundColor,
    borderColor: colors.borderColor,
    textColor: colors.textColor,
    extendedProps,
  };
};
