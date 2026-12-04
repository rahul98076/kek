import { PAYMENT_METHODS } from "./domain";
import type {
  DeliveryFeeMode,
  DerivedOrderStatus,
  FulfilmentType,
  OrderStatus,
  PaymentMethod,
} from "./domain";
import { computeOrderMoney } from "./money";
import type { OrderMoneySummary } from "./money";
import { deriveOrderStatus } from "./order-logic";
import type { WhatsAppOrderComponent, WhatsAppOrderLine } from "./whatsapp";

export interface ReportOrderComponentInput extends WhatsAppOrderComponent {
  stockItemHasEgglessCounterpart?: boolean;
}

export interface ReportOrderLineInput extends Omit<
  WhatsAppOrderLine,
  "components"
> {
  packedAt: Date | number | string | null;
  components: readonly ReportOrderComponentInput[];
}

export interface ReportOrderPaymentInput {
  amount: number;
  method: PaymentMethod;
}

export interface ReportOrderInput {
  id: number;
  orderNo: string;
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  fulfilment: FulfilmentType;
  deliveryFee: number | null;
  deliveryFeeMode: DeliveryFeeMode | null;
  discount: number | null;
  status: OrderStatus;
  customer: {
    id: number;
    name: string;
    phone: string | null;
  };
  lines: readonly ReportOrderLineInput[];
  payments: readonly ReportOrderPaymentInput[];
}

export interface ReportSummary {
  billed: number;
  collected: number;
  outstanding: number;
  overpaid: number;
  paymentsOnCancelled: number;
  itemsSubtotal: number;
  totalDiscounts: number;
  totalDeliveryFeesOnBill: number;
}

export interface ReportStatusCounts {
  total: number;
  confirmed: number;
  packed: number;
  completed: number;
  cancelled: number;
}

export type ReportEgglessMode = "regular" | "eggless" | "mixed";

export interface ReportItemRow {
  key: string;
  name: string;
  isEggless: boolean;
  egglessMode: ReportEgglessMode;
  isBox: boolean;
  quantity: number;
  revenue: number;
}

export interface ReportPaymentMethodRow {
  method: PaymentMethod;
  total: number;
  count: number;
}

export interface ReportCancelledPaymentOrder {
  id: number;
  orderNo: string;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  dueOn: string;
  paid: number;
  paymentCount: number;
}

export interface ReportOutstandingOrderLine {
  nameSnapshot: string;
  quantity: number;
  unitPrice: number;
  isEggless: boolean;
  isCustomBox: boolean;
  isBox: boolean;
  components: WhatsAppOrderComponent[];
}

export interface ReportOutstandingOrder {
  id: number;
  orderNo: string;
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  fulfilment: FulfilmentType;
  deliveryFee: number | null;
  deliveryFeeMode: DeliveryFeeMode | null;
  derivedStatus: DerivedOrderStatus;
  customer: {
    id: number;
    name: string;
    phone: string | null;
  };
  money: OrderMoneySummary;
  lines: ReportOutstandingOrderLine[];
}

export interface ReportData {
  summary: ReportSummary;
  counts: ReportStatusCounts;
  byItem: ReportItemRow[];
  byPaymentMethod: ReportPaymentMethodRow[];
  cancelledWithPayments: ReportCancelledPaymentOrder[];
  outstandingOrders: ReportOutstandingOrder[];
}

const compareByDueOnThenOrderNo = (
  a: { dueOn: string; orderNo: string },
  b: { dueOn: string; orderNo: string }
): number => {
  const dateCmp = a.dueOn.localeCompare(b.dueOn);

  if (dateCmp !== 0) {
    return dateCmp;
  }

  return a.orderNo.localeCompare(b.orderNo);
};

const compareItemRows = (a: ReportItemRow, b: ReportItemRow): number => {
  if (b.revenue !== a.revenue) {
    return b.revenue - a.revenue;
  }

  if (b.quantity !== a.quantity) {
    return b.quantity - a.quantity;
  }

  return a.name.localeCompare(b.name);
};

const classifyLineEgglessMode = (
  line: ReportOrderLineInput
): ReportEgglessMode => {
  const hasEgglessComponent = line.components.some(
    (component) => component.stockItemIsEggless === true
  );

  const hasRegularEggComponent = line.components.some(
    (component) =>
      component.stockItemIsEggless !== true &&
      component.stockItemHasEgglessCounterpart === true
  );

  if (hasRegularEggComponent && (hasEgglessComponent || line.isEggless)) {
    return "mixed";
  }

  if (line.isEggless || hasEgglessComponent) {
    return "eggless";
  }

  return "regular";
};

/**
 * Computes financial, status, item, payment-method, cancelled-advance, and
 * outstanding-order reports from a filtered list of orders (DESIGN.md 7.8).
 *
 * All money values are integer rupees.
 */
export const computeReports = (
  orders: readonly ReportOrderInput[]
): ReportData => {
  let billed = 0;
  let collected = 0;
  let outstanding = 0;
  let overpaid = 0;
  let paymentsOnCancelled = 0;
  let itemsSubtotal = 0;
  let totalDiscounts = 0;
  let totalDeliveryFeesOnBill = 0;

  const counts: ReportStatusCounts = {
    total: orders.length,
    confirmed: 0,
    packed: 0,
    completed: 0,
    cancelled: 0,
  };

  const itemMap = new Map<string, ReportItemRow>();
  const paymentMethodMap = new Map<PaymentMethod, ReportPaymentMethodRow>();

  for (const method of PAYMENT_METHODS) {
    paymentMethodMap.set(method, { method, total: 0, count: 0 });
  }

  const cancelledWithPayments: ReportCancelledPaymentOrder[] = [];
  const outstandingOrders: ReportOutstandingOrder[] = [];

  for (const order of orders) {
    const derivedStatus = deriveOrderStatus(order.status, order.lines);
    counts[derivedStatus] += 1;

    const money = computeOrderMoney({
      lines: order.lines,
      discount: order.discount,
      deliveryFee: order.deliveryFee,
      deliveryFeeMode: order.deliveryFeeMode,
      payments: order.payments,
    });

    if (order.status === "cancelled") {
      if (money.paid > 0) {
        paymentsOnCancelled += money.paid;
        cancelledWithPayments.push({
          id: order.id,
          orderNo: order.orderNo,
          customerId: order.customer.id,
          customerName: order.customer.name,
          customerPhone: order.customer.phone,
          dueOn: order.dueOn,
          paid: money.paid,
          paymentCount: order.payments.length,
        });
      }

      continue;
    }

    billed += money.total;
    collected += money.paid;
    itemsSubtotal += money.subtotal;
    totalDiscounts += money.discount;
    totalDeliveryFeesOnBill += money.deliveryFeeInTotal;

    if (money.balance > 0) {
      outstanding += money.balance;
      outstandingOrders.push({
        id: order.id,
        orderNo: order.orderNo,
        dueOn: order.dueOn,
        dueTime: order.dueTime,
        dueSlot: order.dueSlot,
        fulfilment: order.fulfilment,
        deliveryFee: order.deliveryFee,
        deliveryFeeMode: order.deliveryFeeMode,
        derivedStatus,
        customer: {
          id: order.customer.id,
          name: order.customer.name,
          phone: order.customer.phone,
        },
        money,
        lines: order.lines.map((line) => ({
          nameSnapshot: line.nameSnapshot,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          isEggless: line.isEggless,
          isCustomBox: line.isCustomBox,
          isBox: line.isBox === true || line.isCustomBox,
          components: [...line.components],
        })),
      });
    } else if (money.balance < 0) {
      overpaid += money.overpaidBy;
    }

    for (const line of order.lines) {
      const name = line.nameSnapshot.trim();
      const isBox = line.isBox === true || line.isCustomBox;
      const egglessMode = classifyLineEgglessMode(line);
      const isEggless = egglessMode === "eggless";
      const key = `${name}::${egglessMode}::${isBox ? "box" : "item"}`;
      const revenue = line.quantity * line.unitPrice;
      const existing = itemMap.get(key);

      if (existing === undefined) {
        itemMap.set(key, {
          key,
          name,
          isEggless,
          egglessMode,
          isBox,
          quantity: line.quantity,
          revenue,
        });
      } else {
        existing.quantity += line.quantity;
        existing.revenue += revenue;
      }
    }

    for (const payment of order.payments) {
      const entry = paymentMethodMap.get(payment.method);

      if (entry !== undefined) {
        entry.total += payment.amount;
        entry.count += 1;
      }
    }
  }

  const byItem = [...itemMap.values()].toSorted(compareItemRows);

  const byPaymentMethod = PAYMENT_METHODS.map(
    (method) => paymentMethodMap.get(method) ?? { method, total: 0, count: 0 }
  );

  cancelledWithPayments.sort(compareByDueOnThenOrderNo);
  outstandingOrders.sort(compareByDueOnThenOrderNo);

  return {
    summary: {
      billed,
      collected,
      outstanding,
      overpaid,
      paymentsOnCancelled,
      itemsSubtotal,
      totalDiscounts,
      totalDeliveryFeesOnBill,
    },
    counts,
    byItem,
    byPaymentMethod,
    cancelledWithPayments,
    outstandingOrders,
  };
};
