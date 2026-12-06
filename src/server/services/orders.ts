import { asc, desc, eq, inArray, isNotNull } from "drizzle-orm";

import type { DerivedOrderStatus, StockGroup } from "../../shared/domain";
import { computeOrderMoney } from "../../shared/money";
import type { OrderMoneySummary } from "../../shared/money";
import {
  deriveOrderStatus,
  formatVariantSnapshotName,
  normalizePhone,
} from "../../shared/order-logic";
import type { OrderLineInput } from "../../shared/orders";
import { computeLineStockNeeds } from "../../shared/stock-logic";
import type { Db } from "../db/client";
import {
  customers,
  orderLineComponents,
  orderLines,
  orders,
  payments,
  products,
  seasons,
  stockItems,
  variantComponents,
  variants,
} from "../db/schema";

type ReadDb = Pick<Db, "select">;

type WriteDb = Pick<Db, "select" | "insert" | "update" | "delete">;

export interface HydratedOrderComponent {
  stockItemId: number;
  stockItemName: string;
  stockItemUnit: "g" | "pc";
  stockItemGroup: StockGroup;
  stockItemIsEggless: boolean;
  stockItemHasEgglessCounterpart: boolean;
  quantityPerUnit: number;
}

export interface HydratedOrderLine {
  id: number;
  variantId: number | null;
  nameSnapshot: string;
  quantity: number;
  unitPrice: number;
  isEggless: boolean;
  isCustomBox: boolean;
  isBox: boolean;
  notes: string | null;
  packedAt: number | null;
  sortOrder: number;
  components: HydratedOrderComponent[];
}

export interface HydratedOrderPayment {
  id: number;
  amount: number;
  paidOn: string;
  method: "cash" | "upi" | "bank" | "other";
  note: string | null;
  createdAt: number;
}

export interface OrderCustomerSummary {
  id: number;
  name: string;
  phone: string | null;
  altPhone: string | null;
  address: string | null;
}

export interface HydratedOrderSummary {
  id: number;
  orderNo: string;
  idempotencyKey: string | null;
  seasonId: number;
  seasonName: string;
  seasonOrderPrefix: string;
  customerId: number;
  customer: OrderCustomerSummary;
  placedOn: string;
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  fulfilment: "pickup" | "delivery";
  deliveryAddress: string | null;
  deliveryPartner: "wefast" | "rapido" | "other" | null;
  deliveryFee: number | null;
  deliveryFeeMode: "on_bill" | "paid_to_rider" | null;
  discount: number | null;
  status: "open" | "completed" | "cancelled";
  derivedStatus: DerivedOrderStatus;
  specialRequests: string | null;
  remarks: string | null;
  createdAt: number;
  updatedAt: number;
  cancelledAt: number | null;
  hasEggless: boolean;
  itemsSummary: string;
  lineCount: number;
  money: OrderMoneySummary;
  lines: HydratedOrderLine[];
  payments: HydratedOrderPayment[];
}

export const buildItemsSummary = (
  lines: readonly { quantity: number; nameSnapshot: string }[]
): string =>
  lines.map((line) => `${line.quantity} × ${line.nameSnapshot}`).join(", ");

export const nextUpdatedAt = (previous: Date): Date =>
  new Date(Math.max(Date.now(), previous.getTime() + 1));

export const findPhoneClash = (
  db: ReadDb,
  normalizedPhone: string,
  excludeCustomerId?: number
): { id: number; name: string } | undefined => {
  const condition =
    excludeCustomerId === undefined
      ? eq(customers.phone, normalizedPhone)
      : eq(customers.phone, normalizedPhone);

  const existing = db
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(condition)
    .get();

  if (existing === undefined) {
    return undefined;
  }

  if (excludeCustomerId !== undefined && existing.id === excludeCustomerId) {
    return undefined;
  }

  return existing;
};

export const createCustomerInTx = (
  tx: WriteDb,
  input: {
    name: string;
    phone?: string | null;
    altPhone?: string | null;
    address?: string | null;
    notes?: string | null;
  }
):
  | { ok: true; customer: typeof customers.$inferSelect }
  | {
      ok: false;
      status: 409;
      error: string;
      existingCustomer: { id: number; name: string };
    } => {
  const normalizedPhone = normalizePhone(input.phone);

  if (normalizedPhone !== null) {
    const clash = findPhoneClash(tx, normalizedPhone);

    if (clash !== undefined) {
      return {
        ok: false,
        status: 409,
        error: `Phone number is already used by ${clash.name}`,
        existingCustomer: clash,
      };
    }
  }

  const created = tx
    .insert(customers)
    .values({
      name: input.name,
      phone: normalizedPhone,
      altPhone: input.altPhone ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null,
    })
    .returning()
    .get();

  return { ok: true, customer: created };
};

export const hydrateOrdersByIds = (
  db: ReadDb,
  orderRows: (typeof orders.$inferSelect)[]
): HydratedOrderSummary[] => {
  if (orderRows.length === 0) {
    return [];
  }

  const orderIds = orderRows.map((row) => row.id);
  const customerIds = [...new Set(orderRows.map((row) => row.customerId))];
  const seasonIds = [...new Set(orderRows.map((row) => row.seasonId))];

  const customerRows = db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      altPhone: customers.altPhone,
      address: customers.address,
    })
    .from(customers)
    .where(inArray(customers.id, customerIds))
    .all();

  const customerMap = new Map(customerRows.map((row) => [row.id, row]));

  const seasonRows = db
    .select({
      id: seasons.id,
      name: seasons.name,
      orderPrefix: seasons.orderPrefix,
    })
    .from(seasons)
    .where(inArray(seasons.id, seasonIds))
    .all();

  const seasonMap = new Map(seasonRows.map((row) => [row.id, row]));

  const lineRows = db
    .select()
    .from(orderLines)
    .where(inArray(orderLines.orderId, orderIds))
    .orderBy(asc(orderLines.sortOrder), asc(orderLines.id))
    .all();

  const boxVariantRows =
    lineRows.length === 0
      ? []
      : db
          .select({
            variantId: variants.id,
            category: products.category,
          })
          .from(orderLines)
          .innerJoin(variants, eq(orderLines.variantId, variants.id))
          .innerJoin(products, eq(variants.productId, products.id))
          .where(inArray(orderLines.orderId, orderIds))
          .all();

  const boxVariantIds = new Set(
    boxVariantRows
      .filter((row) => row.category === "box")
      .map((row) => row.variantId)
  );

  const componentRows =
    lineRows.length === 0
      ? []
      : db
          .select({
            orderLineId: orderLineComponents.orderLineId,
            stockItemId: orderLineComponents.stockItemId,
            quantityPerUnit: orderLineComponents.quantityPerUnit,
            stockItemName: stockItems.name,
            stockItemUnit: stockItems.unit,
            stockItemGroup: stockItems.group,
            stockItemIsEggless: stockItems.isEggless,
          })
          .from(orderLineComponents)
          .innerJoin(
            orderLines,
            eq(orderLineComponents.orderLineId, orderLines.id)
          )
          .innerJoin(
            stockItems,
            eq(orderLineComponents.stockItemId, stockItems.id)
          )
          .where(inArray(orderLines.orderId, orderIds))
          .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
          .all();

  const counterpartLinks =
    componentRows.length === 0
      ? []
      : db
          .select({
            id: stockItems.id,
            egglessCounterpartId: stockItems.egglessCounterpartId,
          })
          .from(stockItems)
          .where(isNotNull(stockItems.egglessCounterpartId))
          .all();

  const stockIdsWithCounterpart = new Set<number>();

  for (const link of counterpartLinks) {
    stockIdsWithCounterpart.add(link.id);

    if (link.egglessCounterpartId !== null) {
      stockIdsWithCounterpart.add(link.egglessCounterpartId);
    }
  }

  const componentsByLine = new Map<number, HydratedOrderComponent[]>();

  for (const row of componentRows) {
    const list = componentsByLine.get(row.orderLineId) ?? [];
    list.push({
      stockItemId: row.stockItemId,
      stockItemName: row.stockItemName,
      stockItemUnit: row.stockItemUnit,
      stockItemGroup: row.stockItemGroup,
      stockItemIsEggless: row.stockItemIsEggless,
      stockItemHasEgglessCounterpart: stockIdsWithCounterpart.has(
        row.stockItemId
      ),
      quantityPerUnit: row.quantityPerUnit,
    });
    componentsByLine.set(row.orderLineId, list);
  }

  const linesByOrder = new Map<number, HydratedOrderLine[]>();

  for (const line of lineRows) {
    const list = linesByOrder.get(line.orderId) ?? [];
    const lineComponents = componentsByLine.get(line.id) ?? [];

    const isBox =
      line.isCustomBox ||
      (line.variantId !== null && boxVariantIds.has(line.variantId)) ||
      lineComponents.length > 1;

    list.push({
      id: line.id,
      variantId: line.variantId,
      nameSnapshot: line.nameSnapshot,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      isEggless: line.isEggless,
      isCustomBox: line.isCustomBox,
      isBox,
      notes: line.notes,
      packedAt: line.packedAt === null ? null : line.packedAt.getTime(),
      sortOrder: line.sortOrder,
      components: lineComponents,
    });
    linesByOrder.set(line.orderId, list);
  }

  const paymentRows = db
    .select()
    .from(payments)
    .where(inArray(payments.orderId, orderIds))
    .orderBy(asc(payments.paidOn), asc(payments.id))
    .all();

  const paymentsByOrder = new Map<number, HydratedOrderPayment[]>();

  for (const payment of paymentRows) {
    const list = paymentsByOrder.get(payment.orderId) ?? [];
    list.push({
      id: payment.id,
      amount: payment.amount,
      paidOn: payment.paidOn,
      method: payment.method,
      note: payment.note,
      createdAt: payment.createdAt.getTime(),
    });
    paymentsByOrder.set(payment.orderId, list);
  }

  return orderRows.map((order) => {
    const orderLineList = linesByOrder.get(order.id) ?? [];
    const orderPaymentList = paymentsByOrder.get(order.id) ?? [];

    const customer = customerMap.get(order.customerId) ?? {
      id: order.customerId,
      name: "Unknown",
      phone: null,
      altPhone: null,
      address: null,
    };

    const season = seasonMap.get(order.seasonId) ?? {
      id: order.seasonId,
      name: "Unknown",
      orderPrefix: "",
    };

    const money = computeOrderMoney({
      lines: orderLineList,
      discount: order.discount,
      deliveryFee: order.deliveryFee,
      deliveryFeeMode: order.deliveryFeeMode,
      payments: orderPaymentList,
    });

    const derivedStatus = deriveOrderStatus(order.status, orderLineList);

    const hasEggless = orderLineList.some(
      (line) =>
        line.isEggless ||
        line.components.some((component) => component.stockItemIsEggless)
    );

    return {
      id: order.id,
      orderNo: order.orderNo,
      idempotencyKey: order.idempotencyKey,
      seasonId: order.seasonId,
      seasonName: season.name,
      seasonOrderPrefix: season.orderPrefix,
      customerId: order.customerId,
      customer,
      placedOn: order.placedOn,
      dueOn: order.dueOn,
      dueTime: order.dueTime,
      dueSlot: order.dueSlot,
      fulfilment: order.fulfilment,
      deliveryAddress: order.deliveryAddress,
      deliveryPartner: order.deliveryPartner,
      deliveryFee: order.deliveryFee,
      deliveryFeeMode: order.deliveryFeeMode,
      discount: order.discount,
      status: order.status,
      derivedStatus,
      specialRequests: order.specialRequests,
      remarks: order.remarks,
      createdAt: order.createdAt.getTime(),
      updatedAt: order.updatedAt.getTime(),
      cancelledAt:
        order.cancelledAt === null ? null : order.cancelledAt.getTime(),
      hasEggless,
      itemsSummary: buildItemsSummary(orderLineList),
      lineCount: orderLineList.length,
      money,
      lines: orderLineList,
      payments: orderPaymentList,
    };
  });
};

export const loadOrderDetail = (
  db: ReadDb,
  orderId: number
): HydratedOrderSummary | null => {
  const order = db.select().from(orders).where(eq(orders.id, orderId)).get();

  if (order === undefined) {
    return null;
  }

  return hydrateOrdersByIds(db, [order])[0] ?? null;
};

export interface ResolvedOrderLine {
  id?: number;
  variantId: number | null;
  nameSnapshot: string;
  quantity: number;
  unitPrice: number;
  isEggless: boolean;
  isCustomBox: boolean;
  notes: string | null;
  components: { stockItemId: number; quantityPerUnit: number }[];
}

interface VariantLookupEntry {
  id: number;
  label: string;
  price: number;
  isEggless: boolean;
  productName: string;
  components: { stockItemId: number; quantity: number }[];
}

const loadVariantsWithComponents = (
  db: ReadDb,
  variantIds: number[]
):
  | { ok: true; map: Map<number, VariantLookupEntry> }
  | { ok: false; status: 400; error: string } => {
  const variantMap = new Map<number, VariantLookupEntry>();

  if (variantIds.length === 0) {
    return { ok: true, map: variantMap };
  }

  const variantRows = db
    .select({
      id: variants.id,
      label: variants.label,
      price: variants.price,
      isEggless: variants.isEggless,
      productName: products.name,
    })
    .from(variants)
    .innerJoin(products, eq(variants.productId, products.id))
    .where(inArray(variants.id, variantIds))
    .all();

  if (variantRows.length !== variantIds.length) {
    return {
      ok: false,
      status: 400,
      error: "One or more selected menu variants do not exist",
    };
  }

  const vcRows = db
    .select()
    .from(variantComponents)
    .where(inArray(variantComponents.variantId, variantIds))
    .all();

  const vcByVariant = new Map<
    number,
    { stockItemId: number; quantity: number }[]
  >();

  for (const row of vcRows) {
    const list = vcByVariant.get(row.variantId) ?? [];
    list.push({ stockItemId: row.stockItemId, quantity: row.quantity });
    vcByVariant.set(row.variantId, list);
  }

  for (const row of variantRows) {
    variantMap.set(row.id, {
      ...row,
      components: vcByVariant.get(row.id) ?? [],
    });
  }

  return { ok: true, map: variantMap };
};

const verifyStockItemsExist = (
  db: ReadDb,
  stockIds: number[]
): { ok: true } | { ok: false; status: 400; error: string } => {
  if (stockIds.length === 0) {
    return { ok: true };
  }

  const foundStock = db
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(inArray(stockItems.id, stockIds))
    .all();

  if (foundStock.length !== stockIds.length) {
    return {
      ok: false,
      status: 400,
      error: "One or more selected stock items do not exist",
    };
  }

  return { ok: true };
};

const mapExistingComponents = (
  existing: HydratedOrderLine
): { stockItemId: number; quantityPerUnit: number }[] =>
  existing.components.map((component) => ({
    stockItemId: component.stockItemId,
    quantityPerUnit: component.quantityPerUnit,
  }));

const resolveCustomOrderLine = (
  line: OrderLineInput,
  preservedExisting: HydratedOrderLine | undefined,
  matchedExistingId: number | undefined
): ResolvedOrderLine => ({
  id: matchedExistingId,
  variantId: null,
  nameSnapshot:
    line.nameSnapshot ?? preservedExisting?.nameSnapshot ?? "Custom item",
  quantity: line.quantity,
  unitPrice: line.unitPrice ?? preservedExisting?.unitPrice ?? 0,
  isEggless: line.isEggless ?? preservedExisting?.isEggless ?? false,
  isCustomBox: line.isCustomBox ?? preservedExisting?.isCustomBox ?? false,
  notes: line.notes ?? null,
  components:
    line.components ??
    (preservedExisting === undefined
      ? []
      : mapExistingComponents(preservedExisting)),
});

const resolveVariantOrderLine = (
  line: OrderLineInput,
  variantId: number,
  variant: VariantLookupEntry,
  preservedExisting: HydratedOrderLine | undefined,
  matchedExistingId: number | undefined
): ResolvedOrderLine => {
  const isEggless =
    line.isEggless ?? preservedExisting?.isEggless ?? variant.isEggless;

  const nameSnapshot =
    line.nameSnapshot ??
    preservedExisting?.nameSnapshot ??
    formatVariantSnapshotName(variant.productName, variant.label, isEggless);

  const defaultComponents =
    preservedExisting === undefined
      ? variant.components.map((component) => ({
          stockItemId: component.stockItemId,
          quantityPerUnit: component.quantity,
        }))
      : mapExistingComponents(preservedExisting);

  return {
    id: matchedExistingId,
    variantId,
    nameSnapshot,
    quantity: line.quantity,
    unitPrice: line.unitPrice ?? preservedExisting?.unitPrice ?? variant.price,
    isEggless,
    isCustomBox: line.isCustomBox ?? preservedExisting?.isCustomBox ?? false,
    notes: line.notes ?? null,
    components: line.components ?? defaultComponents,
  };
};

const resolveSingleOrderLine = (
  line: OrderLineInput,
  variantMap: Map<number, VariantLookupEntry>,
  existingLinesById?: ReadonlyMap<number, HydratedOrderLine>
):
  | { ok: true; line: ResolvedOrderLine }
  | { ok: false; status: 400; error: string } => {
  const variantId = line.variantId ?? null;

  const existingLine =
    line.id === undefined ? undefined : existingLinesById?.get(line.id);

  if (
    existingLinesById !== undefined &&
    line.id !== undefined &&
    existingLine === undefined
  ) {
    return {
      ok: false,
      status: 400,
      error: "Order line not found on this order",
    };
  }

  const matchedExistingId = existingLine?.id;

  const preservedExisting =
    existingLine !== undefined && existingLine.variantId === variantId
      ? existingLine
      : undefined;

  if (variantId === null) {
    return {
      ok: true,
      line: resolveCustomOrderLine(line, preservedExisting, matchedExistingId),
    };
  }

  const variant = variantMap.get(variantId);

  if (variant === undefined) {
    return {
      ok: false,
      status: 400,
      error: "Selected menu variant does not exist",
    };
  }

  return {
    ok: true,
    line: resolveVariantOrderLine(
      line,
      variantId,
      variant,
      preservedExisting,
      matchedExistingId
    ),
  };
};

export const resolveOrderLines = (
  db: ReadDb,
  rawLines: readonly OrderLineInput[],
  existingLinesById?: ReadonlyMap<number, HydratedOrderLine>
):
  | { ok: true; lines: ResolvedOrderLine[] }
  | { ok: false; status: 400; error: string } => {
  const variantIdSet = new Set<number>();
  const stockIdSet = new Set<number>();

  for (const line of rawLines) {
    if (line.variantId !== null && line.variantId !== undefined) {
      variantIdSet.add(line.variantId);
    }

    for (const component of line.components ?? []) {
      stockIdSet.add(component.stockItemId);
    }
  }

  const loadedVariants = loadVariantsWithComponents(db, [...variantIdSet]);

  if (!loadedVariants.ok) {
    return loadedVariants;
  }

  const stockCheck = verifyStockItemsExist(db, [...stockIdSet]);

  if (!stockCheck.ok) {
    return stockCheck;
  }

  const resolved: ResolvedOrderLine[] = [];

  for (const line of rawLines) {
    const single = resolveSingleOrderLine(
      line,
      loadedVariants.map,
      existingLinesById
    );

    if (!single.ok) {
      return single;
    }

    try {
      computeLineStockNeeds(single.line);
    } catch {
      return {
        ok: false,
        status: 400,
        error: "Line stock quantity exceeds the maximum supported value",
      };
    }

    resolved.push(single.line);
  }

  return { ok: true, lines: resolved };
};

const componentsEqual = (
  left: readonly { stockItemId: number; quantityPerUnit: number }[],
  right: readonly { stockItemId: number; quantityPerUnit: number }[]
): boolean => {
  if (left.length !== right.length) {
    return false;
  }

  const leftMap = new Map(
    left.map((item) => [item.stockItemId, item.quantityPerUnit])
  );

  for (const item of right) {
    if (leftMap.get(item.stockItemId) !== item.quantityPerUnit) {
      return false;
    }
  }

  return true;
};

export const areLockedLineContentsEqual = (
  existingLines: readonly HydratedOrderLine[],
  nextLines: readonly ResolvedOrderLine[],
  includePrices: boolean
): boolean => {
  if (existingLines.length !== nextLines.length) {
    return false;
  }

  for (let index = 0; index < existingLines.length; index += 1) {
    const existing = existingLines[index];
    const next = nextLines[index];

    if (existing === undefined || next === undefined) {
      return false;
    }

    if (
      existing.variantId !== next.variantId ||
      existing.nameSnapshot !== next.nameSnapshot ||
      existing.quantity !== next.quantity ||
      existing.isEggless !== next.isEggless ||
      existing.isCustomBox !== next.isCustomBox ||
      !componentsEqual(existing.components, next.components)
    ) {
      return false;
    }

    if (includePrices && existing.unitPrice !== next.unitPrice) {
      return false;
    }
  }

  return true;
};

export const loadOrdersForCustomer = (
  db: ReadDb,
  customerId: number
): HydratedOrderSummary[] => {
  const rows = db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.dueOn), desc(orders.id))
    .all();

  return hydrateOrdersByIds(db, rows);
};

export const loadNonCancelledOrdersForCustomers = (
  db: ReadDb,
  customerIds: number[],
  excludeOrderId?: number
): HydratedOrderSummary[] => {
  if (customerIds.length === 0) {
    return [];
  }

  const rows = db
    .select()
    .from(orders)
    .where(inArray(orders.customerId, customerIds))
    .orderBy(desc(orders.dueOn), desc(orders.id))
    .all()
    .filter(
      (row) =>
        row.status !== "cancelled" &&
        (excludeOrderId === undefined || row.id !== excludeOrderId)
    );

  return hydrateOrdersByIds(db, rows);
};

export const hasOtherCustomerWithPhone = (
  db: ReadDb,
  normalizedPhone: string,
  excludeId: number
): { id: number; name: string } | undefined =>
  db
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(eq(customers.phone, normalizedPhone))
    .all()
    .find((row) => row.id !== excludeId);
