import { asc, eq } from "drizzle-orm";

import { buildCsv, csvBool, csvNumber, csvText } from "../../shared/csv";
import type { CsvCell } from "../../shared/csv";
import { computeOrderMoney } from "../../shared/money";
import { deriveOrderStatus, todayInKolkata } from "../../shared/order-logic";
import type { Db } from "../db/client";
import {
  customers,
  orderLineComponents,
  orderLines,
  orders,
  payments,
  seasons,
  stockItems,
} from "../db/schema";

export type CsvExportKind = "orders" | "order-lines" | "payments";

export interface CsvExportPayload {
  filename: string;
  csv: string;
}

const SLUG_NON_ALNUM_RE = /[^a-z0-9]+/gu;
const EDGE_HYPHENS_RE = /^-+|-+$/gu;

const slugify = (value: string): string => {
  const cleaned = value
    .toLowerCase()
    .replaceAll(SLUG_NON_ALNUM_RE, "-")
    .replaceAll(EDGE_HYPHENS_RE, "");

  return cleaned.length > 0 ? cleaned : "season";
};

const resolveSeasonSlug = (
  db: Db,
  seasonId: number | null
):
  | { ok: true; seasonSlug: string }
  | { ok: false; status: 404; error: string } => {
  if (seasonId === null) {
    return { ok: true, seasonSlug: "all-seasons" };
  }

  const season = db
    .select({
      id: seasons.id,
      name: seasons.name,
      orderPrefix: seasons.orderPrefix,
    })
    .from(seasons)
    .where(eq(seasons.id, seasonId))
    .get();

  if (season === undefined) {
    return { ok: false, status: 404, error: "Season not found" };
  }

  return {
    ok: true,
    seasonSlug: slugify(season.orderPrefix || season.name),
  };
};

const buildOrdersCsvDirect = (db: Db, seasonId: number | null): string => {
  const baseOrdersQuery = db
    .select({
      id: orders.id,
      orderNo: orders.orderNo,
      seasonName: seasons.name,
      customerName: customers.name,
      customerPhone: customers.phone,
      placedOn: orders.placedOn,
      dueOn: orders.dueOn,
      dueTime: orders.dueTime,
      dueSlot: orders.dueSlot,
      status: orders.status,
      fulfilment: orders.fulfilment,
      discount: orders.discount,
      deliveryFee: orders.deliveryFee,
      deliveryFeeMode: orders.deliveryFeeMode,
      remarks: orders.remarks,
      specialRequests: orders.specialRequests,
    })
    .from(orders)
    .innerJoin(seasons, eq(orders.seasonId, seasons.id))
    .innerJoin(customers, eq(orders.customerId, customers.id));

  const orderRows = (
    seasonId === null
      ? baseOrdersQuery
      : baseOrdersQuery.where(eq(orders.seasonId, seasonId))
  )
    .orderBy(asc(orders.dueOn), asc(orders.orderNo), asc(orders.id))
    .all();

  const baseLinesQuery = db
    .select({
      orderId: orderLines.orderId,
      quantity: orderLines.quantity,
      unitPrice: orderLines.unitPrice,
      packedAt: orderLines.packedAt,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orderLines.orderId, orders.id));

  const lineRows = (
    seasonId === null
      ? baseLinesQuery
      : baseLinesQuery.where(eq(orders.seasonId, seasonId))
  ).all();

  const basePaymentsQuery = db
    .select({
      orderId: payments.orderId,
      amount: payments.amount,
    })
    .from(payments)
    .innerJoin(orders, eq(payments.orderId, orders.id));

  const paymentRows = (
    seasonId === null
      ? basePaymentsQuery
      : basePaymentsQuery.where(eq(orders.seasonId, seasonId))
  ).all();

  const linesByOrder = new Map<
    number,
    { quantity: number; unitPrice: number; packedAt: Date | null }[]
  >();

  for (const line of lineRows) {
    const list = linesByOrder.get(line.orderId) ?? [];
    list.push({
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      packedAt: line.packedAt,
    });
    linesByOrder.set(line.orderId, list);
  }

  const paymentsByOrder = new Map<number, { amount: number }[]>();

  for (const payment of paymentRows) {
    const list = paymentsByOrder.get(payment.orderId) ?? [];
    list.push({ amount: payment.amount });
    paymentsByOrder.set(payment.orderId, list);
  }

  const headers = [
    "Order No",
    "Season",
    "Customer",
    "Phone",
    "Placed On",
    "Due On",
    "Due Time",
    "Slot",
    "Status",
    "Fulfilment",
    "Subtotal",
    "Discount",
    "Delivery Fee",
    "Delivery Fee Mode",
    "Total",
    "Paid",
    "Balance",
    "Payment Status",
    "Remarks",
    "Special Requests",
  ];

  const rows: CsvCell[][] = orderRows.map((order) => {
    const orderLineList = linesByOrder.get(order.id) ?? [];
    const orderPaymentList = paymentsByOrder.get(order.id) ?? [];
    const derivedStatus = deriveOrderStatus(order.status, orderLineList);

    const money = computeOrderMoney({
      lines: orderLineList,
      discount: order.discount,
      deliveryFee: order.deliveryFee,
      deliveryFeeMode: order.deliveryFeeMode,
      payments: orderPaymentList,
    });

    return [
      csvText(order.orderNo),
      csvText(order.seasonName),
      csvText(order.customerName),
      csvText(order.customerPhone),
      csvText(order.placedOn),
      csvText(order.dueOn),
      csvText(order.dueTime),
      csvText(order.dueSlot),
      csvText(derivedStatus),
      csvText(order.fulfilment),
      csvNumber(money.subtotal),
      csvNumber(order.discount ?? 0),
      csvNumber(order.deliveryFee ?? 0),
      csvText(order.deliveryFeeMode),
      csvNumber(money.total),
      csvNumber(money.paid),
      csvNumber(money.balance),
      csvText(money.paymentStatus),
      csvText(order.remarks),
      csvText(order.specialRequests),
    ];
  });

  return buildCsv(headers, rows);
};

const buildOrderLinesCsvDirect = (db: Db, seasonId: number | null): string => {
  const baseLinesQuery = db
    .select({
      lineId: orderLines.id,
      orderNo: orders.orderNo,
      nameSnapshot: orderLines.nameSnapshot,
      quantity: orderLines.quantity,
      unitPrice: orderLines.unitPrice,
      isEggless: orderLines.isEggless,
      packedAt: orderLines.packedAt,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orderLines.orderId, orders.id));

  const lineRows = (
    seasonId === null
      ? baseLinesQuery
      : baseLinesQuery.where(eq(orders.seasonId, seasonId))
  )
    .orderBy(
      asc(orders.dueOn),
      asc(orders.orderNo),
      asc(orderLines.sortOrder),
      asc(orderLines.id)
    )
    .all();

  const baseComponentsQuery = db
    .select({
      orderLineId: orderLineComponents.orderLineId,
      quantityPerUnit: orderLineComponents.quantityPerUnit,
      stockItemName: stockItems.name,
      stockItemUnit: stockItems.unit,
    })
    .from(orderLineComponents)
    .innerJoin(orderLines, eq(orderLineComponents.orderLineId, orderLines.id))
    .innerJoin(orders, eq(orderLines.orderId, orders.id))
    .innerJoin(stockItems, eq(orderLineComponents.stockItemId, stockItems.id));

  const componentRows = (
    seasonId === null
      ? baseComponentsQuery
      : baseComponentsQuery.where(eq(orders.seasonId, seasonId))
  )
    .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
    .all();

  const componentsByLine = new Map<number, string[]>();

  for (const component of componentRows) {
    const list = componentsByLine.get(component.orderLineId) ?? [];
    list.push(
      `${component.quantityPerUnit} ${component.stockItemUnit} ${component.stockItemName}`
    );
    componentsByLine.set(component.orderLineId, list);
  }

  const headers = [
    "Order No",
    "Item",
    "Quantity",
    "Unit Price",
    "Eggless",
    "Packed",
    "Components",
  ];

  const rows: CsvCell[][] = lineRows.map((line) => [
    csvText(line.orderNo),
    csvText(line.nameSnapshot),
    csvNumber(line.quantity),
    csvNumber(line.unitPrice),
    csvBool(line.isEggless),
    csvBool(line.packedAt !== null),
    csvText((componentsByLine.get(line.lineId) ?? []).join("; ")),
  ]);

  return buildCsv(headers, rows);
};

const buildPaymentsCsvDirect = (db: Db, seasonId: number | null): string => {
  const basePaymentsQuery = db
    .select({
      orderNo: orders.orderNo,
      paidOn: payments.paidOn,
      method: payments.method,
      amount: payments.amount,
      note: payments.note,
    })
    .from(payments)
    .innerJoin(orders, eq(payments.orderId, orders.id));

  const paymentRows = (
    seasonId === null
      ? basePaymentsQuery
      : basePaymentsQuery.where(eq(orders.seasonId, seasonId))
  )
    .orderBy(
      asc(orders.dueOn),
      asc(orders.orderNo),
      asc(payments.paidOn),
      asc(payments.id)
    )
    .all();

  const headers = ["Order No", "Date", "Method", "Amount", "Note"];

  const rows: CsvCell[][] = paymentRows.map((payment) => [
    csvText(payment.orderNo),
    csvText(payment.paidOn),
    csvText(payment.method),
    csvNumber(payment.amount),
    csvText(payment.note),
  ]);

  return buildCsv(headers, rows);
};

export const exportSeasonCsv = (
  db: Db,
  kind: CsvExportKind,
  seasonId: number | null
):
  | { ok: true; payload: CsvExportPayload }
  | { ok: false; status: 404; error: string } => {
  const season = resolveSeasonSlug(db, seasonId);

  if (!season.ok) {
    return season;
  }

  const today = todayInKolkata();
  const filename = `kek-${kind}-${season.seasonSlug}-${today}.csv`;

  let csv: string;

  if (kind === "orders") {
    csv = buildOrdersCsvDirect(db, seasonId);
  } else if (kind === "order-lines") {
    csv = buildOrderLinesCsvDirect(db, seasonId);
  } else {
    csv = buildPaymentsCsvDirect(db, seasonId);
  }

  return {
    ok: true,
    payload: { filename, csv },
  };
};
