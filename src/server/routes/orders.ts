import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import type { CreateCustomerInput } from "../../shared/customers";
import {
  DERIVED_ORDER_STATUSES,
  FULFILMENT_TYPES,
  PAYMENT_STATUSES,
} from "../../shared/domain";
import type {
  DeliveryFeeMode,
  DeliveryPartner,
  DerivedOrderStatus,
  FulfilmentType,
  PaymentStatus,
} from "../../shared/domain";
import {
  extractPhoneSearchDigits,
  formatOrderNo,
  hasSameVariantMultiset,
  normalizeName,
  normalizePhone,
  subtractDaysIso,
  todayInKolkata,
} from "../../shared/order-logic";
import {
  createOrderSchema,
  createPaymentSchema,
  duplicateCheckSchema,
  updateOrderSchema,
  updatePaymentSchema,
} from "../../shared/orders";
import { pickDefaultSeason } from "../../shared/season";
import type { Db } from "../db/client";
import {
  customers,
  orderLineComponents,
  orderLines,
  orders,
  payments,
  seasons,
} from "../db/schema";
import { jsonValidator, parseId } from "../lib/http";
import {
  areLockedLineContentsEqual,
  createCustomerInTx,
  hydrateOrdersByIds,
  loadNonCancelledOrdersForCustomers,
  loadOrderDetail,
  nextUpdatedAt,
  resolveOrderLines,
} from "../services/orders";
import type {
  HydratedOrderSummary,
  ResolvedOrderLine,
} from "../services/orders";

const NON_DIGITS_RE = /\D/gu;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const computeSubtotal = (lines: readonly ResolvedOrderLine[]): number => {
  let subtotal = 0;

  for (const line of lines) {
    subtotal += line.quantity * line.unitPrice;
  }

  return subtotal;
};

const matchesText = (value: string | null, query: string): boolean =>
  value !== null && value.toLowerCase().includes(query);

const matchesPhoneDigits = (value: string | null, digits: string): boolean =>
  value !== null && value.replaceAll(NON_DIGITS_RE, "").includes(digits);

const matchesOrderSearch = (
  order: HydratedOrderSummary,
  rawSearch: string
): boolean => {
  const query = rawSearch.toLowerCase();
  const digits = extractPhoneSearchDigits(rawSearch);

  if (
    order.orderNo.toLowerCase().includes(query) ||
    order.customer.name.toLowerCase().includes(query) ||
    matchesText(order.customer.phone, query) ||
    matchesText(order.customer.altPhone, query) ||
    matchesText(order.remarks, query) ||
    matchesText(order.specialRequests, query)
  ) {
    return true;
  }

  if (
    order.lines.some((line) => line.nameSnapshot.toLowerCase().includes(query))
  ) {
    return true;
  }

  return (
    digits !== null &&
    (matchesPhoneDigits(order.customer.phone, digits) ||
      matchesPhoneDigits(order.customer.altPhone, digits))
  );
};

const isCrossSiteBrowserRequest = (headers: Headers): boolean => {
  const fetchSite = headers.get("sec-fetch-site");

  if (
    fetchSite !== null &&
    fetchSite !== "same-origin" &&
    fetchSite !== "none"
  ) {
    return true;
  }

  const origin = headers.get("origin");
  const host = headers.get("host");

  if (origin !== null && host !== null) {
    try {
      if (new URL(origin).host !== host) {
        return true;
      }
    } catch {
      return true;
    }
  }

  return false;
};

interface ParsedOrderListFilters {
  conditions: SQL[];
  derivedStatus: DerivedOrderStatus | undefined;
  paymentStatus: PaymentStatus | undefined;
  egglessOnly: boolean;
  search: string;
}

const parseStatusFilter = (
  statusParam: string,
  conditions: SQL[]
):
  | { ok: true; derivedStatus: DerivedOrderStatus | undefined }
  | { ok: false; error: string } => {
  if (statusParam.length === 0) {
    return { ok: true, derivedStatus: undefined };
  }

  if (statusParam === "completed" || statusParam === "cancelled") {
    conditions.push(eq(orders.status, statusParam));

    return { ok: true, derivedStatus: statusParam };
  }

  if (statusParam === "open") {
    conditions.push(eq(orders.status, "open"));

    return { ok: true, derivedStatus: undefined };
  }

  const derived = DERIVED_ORDER_STATUSES.find((item) => item === statusParam);

  if (derived === undefined) {
    return { ok: false, error: "Invalid status filter" };
  }

  conditions.push(eq(orders.status, "open"));

  return { ok: true, derivedStatus: derived };
};

const parseDateRangeConditions = (
  dueFromRaw: string | undefined,
  dueToRaw: string | undefined,
  conditions: SQL[]
): void => {
  const dueFrom = dueFromRaw?.trim() ?? "";

  if (dueFrom.length > 0) {
    conditions.push(gte(orders.dueOn, dueFrom));
  }

  const dueTo = dueToRaw?.trim() ?? "";

  if (dueTo.length > 0) {
    conditions.push(lte(orders.dueOn, dueTo));
  }
};

const parseFulfilmentFilter = (
  fulfilmentRaw: string | undefined,
  conditions: SQL[]
): { ok: true } | { ok: false; error: string } => {
  const value = fulfilmentRaw?.trim() ?? "";

  if (value.length === 0) {
    return { ok: true };
  }

  const valid = FULFILMENT_TYPES.find((item) => item === value);

  if (valid === undefined) {
    return { ok: false, error: "Invalid fulfilment filter" };
  }

  conditions.push(eq(orders.fulfilment, valid));

  return { ok: true };
};

const parsePaymentStatusFilter = (
  paymentRaw: string | undefined
):
  | { ok: true; paymentStatus: PaymentStatus | undefined }
  | { ok: false; error: string } => {
  const value = paymentRaw?.trim() ?? "";

  if (value.length === 0) {
    return { ok: true, paymentStatus: undefined };
  }

  const valid = PAYMENT_STATUSES.find((item) => item === value);

  if (valid === undefined) {
    return { ok: false, error: "Invalid paymentStatus filter" };
  }

  return { ok: true, paymentStatus: valid };
};

const parseOrderListFilters = (query: {
  seasonId?: string;
  dueFrom?: string;
  dueTo?: string;
  status?: string;
  paymentStatus?: string;
  fulfilment?: string;
  egglessOnly?: string;
  search?: string;
}):
  | { ok: true; filters: ParsedOrderListFilters }
  | { ok: false; error: string } => {
  const conditions: SQL[] = [];

  if (query.seasonId !== undefined && query.seasonId.length > 0) {
    const seasonId = parseId(query.seasonId);

    if (seasonId === null) {
      return { ok: false, error: "Invalid seasonId filter" };
    }

    conditions.push(eq(orders.seasonId, seasonId));
  }

  parseDateRangeConditions(query.dueFrom, query.dueTo, conditions);

  const fulfilmentParsed = parseFulfilmentFilter(query.fulfilment, conditions);

  if (!fulfilmentParsed.ok) {
    return fulfilmentParsed;
  }

  const statusParsed = parseStatusFilter(
    query.status?.trim() ?? "",
    conditions
  );

  if (!statusParsed.ok) {
    return statusParsed;
  }

  const paymentParsed = parsePaymentStatusFilter(query.paymentStatus);

  if (!paymentParsed.ok) {
    return paymentParsed;
  }

  const egglessParam = query.egglessOnly?.trim() ?? "";

  return {
    ok: true,
    filters: {
      conditions,
      derivedStatus: statusParsed.derivedStatus,
      paymentStatus: paymentParsed.paymentStatus,
      egglessOnly: egglessParam === "true" || egglessParam === "1",
      search: query.search?.trim() ?? "",
    },
  };
};

interface NormalizedDeliveryFields {
  deliveryAddress: string | null;
  deliveryPartner: DeliveryPartner | null;
  deliveryFee: number | null;
  deliveryFeeMode: DeliveryFeeMode | null;
}

const normalizeDeliveryFields = (input: {
  fulfilment: FulfilmentType;
  deliveryAddress?: string | null;
  deliveryPartner?: DeliveryPartner | null;
  deliveryFee?: number | null;
  deliveryFeeMode?: DeliveryFeeMode | null;
}): NormalizedDeliveryFields => {
  if (input.fulfilment !== "delivery") {
    return {
      deliveryAddress: null,
      deliveryPartner: null,
      deliveryFee: null,
      deliveryFeeMode: null,
    };
  }

  const fee = input.deliveryFee ?? null;

  return {
    deliveryAddress: input.deliveryAddress ?? null,
    deliveryPartner: input.deliveryPartner ?? null,
    deliveryFee: fee,
    deliveryFeeMode: fee === null ? null : (input.deliveryFeeMode ?? null),
  };
};

const resolveCustomerForOrder = (
  tx: Tx,
  customerId: number | undefined,
  newCustomer: CreateCustomerInput | undefined
):
  | { ok: true; customerId: number }
  | { ok: false; status: 400 | 404; error: string }
  | {
      ok: false;
      status: 409;
      error: string;
      existingCustomer: { id: number; name: string };
    } => {
  if (customerId !== undefined) {
    const existing = tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, customerId))
      .get();

    if (existing === undefined) {
      return { ok: false, status: 404, error: "Customer not found" };
    }

    return { ok: true, customerId: existing.id };
  }

  if (newCustomer !== undefined) {
    const created = createCustomerInTx(tx, newCustomer);

    if (!created.ok) {
      return created;
    }

    return { ok: true, customerId: created.customer.id };
  }

  return { ok: false, status: 400, error: "Customer is required" };
};

const resolveSeasonForCreate = (
  tx: Tx,
  seasonId: number | null | undefined,
  dueOn: string
):
  | { ok: true; season: typeof seasons.$inferSelect }
  | { ok: false; status: 400; error: string } => {
  if (seasonId !== null && seasonId !== undefined) {
    const found = tx
      .select()
      .from(seasons)
      .where(eq(seasons.id, seasonId))
      .get();

    if (found === undefined) {
      return {
        ok: false,
        status: 400,
        error: "Selected season does not exist",
      };
    }

    return { ok: true, season: found };
  }

  const allSeasons = tx
    .select()
    .from(seasons)
    .orderBy(desc(seasons.isActive), asc(seasons.id))
    .all();

  const picked = pickDefaultSeason(allSeasons, dueOn);

  if (picked === null) {
    return {
      ok: false,
      status: 400,
      error: "No season available. Create an active season first.",
    };
  }

  return { ok: true, season: picked };
};

const insertOrderLinesAndComponents = (
  tx: Tx,
  orderId: number,
  resolvedLines: readonly ResolvedOrderLine[]
): void => {
  for (let index = 0; index < resolvedLines.length; index += 1) {
    const line = resolvedLines[index];

    if (line === undefined) {
      continue;
    }

    const insertedLine = tx
      .insert(orderLines)
      .values({
        orderId,
        variantId: line.variantId,
        nameSnapshot: line.nameSnapshot,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        isEggless: line.isEggless,
        isCustomBox: line.isCustomBox,
        notes: line.notes,
        sortOrder: index,
      })
      .returning({ id: orderLines.id })
      .get();

    for (const component of line.components) {
      tx.insert(orderLineComponents)
        .values({
          orderLineId: insertedLine.id,
          stockItemId: component.stockItemId,
          quantityPerUnit: component.quantityPerUnit,
        })
        .run();
    }
  }
};

const checkEditLocks = (
  existing: HydratedOrderSummary,
  next: {
    seasonId: number;
    customerId: number | undefined;
    hasNewCustomer: boolean;
    placedOn: string;
    dueOn: string;
    dueTime: string | null;
    dueSlot: string | null;
    fulfilment: FulfilmentType;
    delivery: NormalizedDeliveryFields;
    discount: number | null;
    lines: readonly ResolvedOrderLine[];
  }
): { ok: true } | { ok: false; status: 409; error: string } => {
  if (existing.status === "cancelled") {
    const fieldsChanged =
      next.hasNewCustomer ||
      existing.seasonId !== next.seasonId ||
      existing.customerId !== (next.customerId ?? -1) ||
      existing.placedOn !== next.placedOn ||
      existing.dueOn !== next.dueOn ||
      existing.dueTime !== next.dueTime ||
      existing.dueSlot !== next.dueSlot ||
      existing.fulfilment !== next.fulfilment ||
      existing.deliveryAddress !== next.delivery.deliveryAddress ||
      existing.deliveryPartner !== next.delivery.deliveryPartner ||
      existing.deliveryFee !== next.delivery.deliveryFee ||
      existing.deliveryFeeMode !== next.delivery.deliveryFeeMode ||
      existing.discount !== next.discount ||
      !areLockedLineContentsEqual(existing.lines, next.lines, true);

    if (fieldsChanged) {
      return {
        ok: false,
        status: 409,
        error:
          "Cancelled orders only allow editing notes, remarks, and payments. Restore the order first.",
      };
    }
  }

  if (
    existing.status === "completed" &&
    !areLockedLineContentsEqual(existing.lines, next.lines, false)
  ) {
    return {
      ok: false,
      status: 409,
      error:
        "Completed orders lock items, quantities, and box contents. Reopen the order first to change items.",
    };
  }

  return { ok: true };
};

const syncLinesForUpdate = (
  tx: Tx,
  existing: HydratedOrderSummary,
  nextLines: readonly ResolvedOrderLine[]
): void => {
  if (existing.status === "cancelled") {
    // Notes stay editable on cancelled orders; keep all other line fields intact.
    for (let index = 0; index < existing.lines.length; index += 1) {
      const existingLine = existing.lines[index];
      const nextLine = nextLines[index];

      if (existingLine !== undefined && nextLine !== undefined) {
        tx.update(orderLines)
          .set({ notes: nextLine.notes })
          .where(eq(orderLines.id, existingLine.id))
          .run();
      }
    }

    return;
  }

  if (existing.status === "completed") {
    // Only unit prices and notes may change on completed orders; keep line IDs and packedAt intact.
    for (let index = 0; index < existing.lines.length; index += 1) {
      const existingLine = existing.lines[index];
      const nextLine = nextLines[index];

      if (existingLine !== undefined && nextLine !== undefined) {
        tx.update(orderLines)
          .set({
            unitPrice: nextLine.unitPrice,
            notes: nextLine.notes,
          })
          .where(eq(orderLines.id, existingLine.id))
          .run();
      }
    }

    return;
  }

  // Phase 4 will unpack any packed lines (writing `unpack` stock movements)
  // before replacing edited lines so stock counts stay accurate.
  tx.delete(orderLines).where(eq(orderLines.orderId, existing.id)).run();
  insertOrderLinesAndComponents(tx, existing.id, nextLines);
};

const deletePaymentQuerySchema = z.object({
  orderUpdatedAt: z.string().optional(),
});

const deletePaymentQueryValidator = validator(
  "query",
  (value: { orderUpdatedAt?: string }, c) => {
    const parsed = deletePaymentQuerySchema.safeParse(value);

    if (!parsed.success) {
      return c.json({ error: "Invalid query parameters" }, 400);
    }

    return parsed.data;
  }
);

export const createOrderRoutes = (db: Db) =>
  new Hono()
    .get("/", (c) => {
      const parsed = parseOrderListFilters({
        seasonId: c.req.query("seasonId"),
        dueFrom: c.req.query("dueFrom"),
        dueTo: c.req.query("dueTo"),
        status: c.req.query("status"),
        paymentStatus: c.req.query("paymentStatus"),
        fulfilment: c.req.query("fulfilment"),
        egglessOnly: c.req.query("egglessOnly"),
        search: c.req.query("search"),
      });

      if (!parsed.ok) {
        return c.json({ error: parsed.error }, 400);
      }

      const { conditions, derivedStatus, paymentStatus, egglessOnly, search } =
        parsed.filters;

      const baseQuery = db.select().from(orders);

      const rows = (
        conditions.length > 0 ? baseQuery.where(and(...conditions)) : baseQuery
      )
        .orderBy(asc(orders.dueOn), desc(orders.id))
        .all();

      let hydrated = hydrateOrdersByIds(db, rows);

      if (derivedStatus !== undefined) {
        hydrated = hydrated.filter(
          (order) => order.derivedStatus === derivedStatus
        );
      }

      if (paymentStatus !== undefined) {
        hydrated = hydrated.filter(
          (order) => order.money.paymentStatus === paymentStatus
        );
      }

      if (egglessOnly) {
        hydrated = hydrated.filter((order) => order.hasEggless);
      }

      if (search.length > 0) {
        hydrated = hydrated.filter((order) =>
          matchesOrderSearch(order, search)
        );
      }

      return c.json({ orders: hydrated });
    })
    .post("/duplicate-check", jsonValidator(duplicateCheckSchema), (c) => {
      const body = c.req.valid("json");
      const placedOn = body.placedOn ?? todayInKolkata();
      const windowStart = subtractDaysIso(placedOn, 3);

      let targetPhone = normalizePhone(body.customerPhone);

      let targetName =
        body.customerName !== undefined && body.customerName.length > 0
          ? normalizeName(body.customerName)
          : null;

      const matchingCustomerIds = new Set<number>();

      if (body.customerId !== undefined) {
        const customer = db
          .select()
          .from(customers)
          .where(eq(customers.id, body.customerId))
          .get();

        if (customer !== undefined) {
          matchingCustomerIds.add(customer.id);
          targetPhone = customer.phone;
          targetName = normalizeName(customer.name);
        }
      }

      if (targetPhone !== null) {
        const byPhone = db
          .select({ id: customers.id })
          .from(customers)
          .where(eq(customers.phone, targetPhone))
          .all();

        for (const row of byPhone) {
          matchingCustomerIds.add(row.id);
        }
      } else if (targetName !== null && targetName.length > 0) {
        const allCustomers = db
          .select({ id: customers.id, name: customers.name })
          .from(customers)
          .all();

        for (const row of allCustomers) {
          if (normalizeName(row.name) === targetName) {
            matchingCustomerIds.add(row.id);
          }
        }
      }

      if (matchingCustomerIds.size === 0) {
        return c.json({ matches: [] });
      }

      const candidateOrders = loadNonCancelledOrdersForCustomers(
        db,
        [...matchingCustomerIds],
        body.excludeOrderId
      );

      const matches: {
        id: number;
        orderNo: string;
        customerName: string;
        dueOn: string;
        placedOn: string;
        derivedStatus: DerivedOrderStatus;
        itemsSummary: string;
        total: number;
        reasons: ("same_day" | "same_items")[];
      }[] = [];

      for (const order of candidateOrders) {
        const reasons: ("same_day" | "same_items")[] = [];

        if (order.dueOn === body.dueOn) {
          reasons.push("same_day");
        }

        if (
          order.placedOn >= windowStart &&
          order.placedOn <= placedOn &&
          hasSameVariantMultiset(order.lines, body.lines)
        ) {
          reasons.push("same_items");
        }

        if (reasons.length > 0) {
          matches.push({
            id: order.id,
            orderNo: order.orderNo,
            customerName: order.customer.name,
            dueOn: order.dueOn,
            placedOn: order.placedOn,
            derivedStatus: order.derivedStatus,
            itemsSummary: order.itemsSummary,
            total: order.money.total,
            reasons,
          });
        }
      }

      return c.json({ matches });
    })
    .post("/", jsonValidator(createOrderSchema), (c) => {
      const body = c.req.valid("json");

      const result = db.transaction(
        (tx) => {
          if (body.idempotencyKey !== undefined) {
            const existingByKey = tx
              .select({ id: orders.id })
              .from(orders)
              .where(eq(orders.idempotencyKey, body.idempotencyKey))
              .get();

            if (existingByKey !== undefined) {
              const existingOrder = loadOrderDetail(tx, existingByKey.id);

              if (existingOrder !== null) {
                return {
                  ok: true as const,
                  status: 200 as const,
                  order: existingOrder,
                };
              }
            }
          }

          const seasonResult = resolveSeasonForCreate(
            tx,
            body.seasonId,
            body.dueOn
          );

          if (!seasonResult.ok) {
            return seasonResult;
          }

          const lineResolution = resolveOrderLines(tx, body.lines);

          if (!lineResolution.ok) {
            return lineResolution;
          }

          const subtotal = computeSubtotal(lineResolution.lines);
          const discount = body.discount ?? null;

          if (discount !== null && discount > subtotal) {
            return {
              ok: false as const,
              status: 400 as const,
              error: "Discount cannot exceed the subtotal",
            };
          }

          // Perform all read-only validations before inserting an inline customer
          // so a rejected create never leaves behind a committed customer row.
          const customerResult = resolveCustomerForOrder(
            tx,
            body.customerId,
            body.newCustomer
          );

          if (!customerResult.ok) {
            return customerResult;
          }

          const { season } = seasonResult;

          const orderNo = formatOrderNo(
            season.orderPrefix,
            season.nextOrderSeq
          );

          tx.update(seasons)
            .set({ nextOrderSeq: season.nextOrderSeq + 1 })
            .where(eq(seasons.id, season.id))
            .run();

          const now = new Date();
          const placedOn = body.placedOn ?? todayInKolkata(now);
          const delivery = normalizeDeliveryFields(body);

          const createdOrder = tx
            .insert(orders)
            .values({
              orderNo,
              idempotencyKey: body.idempotencyKey ?? null,
              seasonId: season.id,
              customerId: customerResult.customerId,
              placedOn,
              dueOn: body.dueOn,
              dueTime: body.dueTime ?? null,
              dueSlot: body.dueSlot ?? null,
              fulfilment: body.fulfilment,
              deliveryAddress: delivery.deliveryAddress,
              deliveryPartner: delivery.deliveryPartner,
              deliveryFee: delivery.deliveryFee,
              deliveryFeeMode: delivery.deliveryFeeMode,
              discount,
              status: "open",
              specialRequests: body.specialRequests ?? null,
              remarks: body.remarks ?? null,
              createdAt: now,
              updatedAt: now,
              cancelledAt: null,
            })
            .returning({ id: orders.id })
            .get();

          insertOrderLinesAndComponents(
            tx,
            createdOrder.id,
            lineResolution.lines
          );

          if (body.payments !== undefined) {
            for (const payment of body.payments) {
              tx.insert(payments)
                .values({
                  orderId: createdOrder.id,
                  amount: payment.amount,
                  paidOn: payment.paidOn,
                  method: payment.method,
                  note: payment.note ?? null,
                  createdAt: now,
                })
                .run();
            }
          }

          const hydrated = loadOrderDetail(tx, createdOrder.id);

          if (hydrated === null) {
            return {
              ok: false as const,
              status: 500 as const,
              error: "Failed to load created order",
            };
          }

          return {
            ok: true as const,
            status: 201 as const,
            order: hydrated,
          };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        if ("existingCustomer" in result) {
          return c.json(
            {
              error: result.error,
              existingCustomer: result.existingCustomer,
            },
            result.status
          );
        }

        return c.json({ error: result.error }, result.status);
      }

      return c.json({ order: result.order }, result.status);
    })
    .get("/:id", (c) => {
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid order id" }, 400);
      }

      const order = loadOrderDetail(db, id);

      if (order === null) {
        return c.json({ error: "Order not found" }, 404);
      }

      return c.json({ order });
    })
    .patch("/:id", jsonValidator(updateOrderSchema), (c) => {
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid order id" }, 400);
      }

      const body = c.req.valid("json");

      const result = db.transaction(
        (tx) => {
          const existingRow = tx
            .select()
            .from(orders)
            .where(eq(orders.id, id))
            .get();

          if (existingRow === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          if (existingRow.updatedAt.getTime() !== body.updatedAt) {
            return {
              ok: false as const,
              status: 409 as const,
              code: "conflict" as const,
              error: "This order was changed on another device",
            };
          }

          const existing = loadOrderDetail(tx, id);

          if (existing === null) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          const existingLinesById = new Map(
            existing.lines.map((line) => [line.id, line])
          );

          const lineResolution = resolveOrderLines(
            tx,
            body.lines,
            existingLinesById
          );

          if (!lineResolution.ok) {
            return lineResolution;
          }

          const delivery = normalizeDeliveryFields(body);
          const nextDiscount = body.discount ?? null;

          const lockCheck = checkEditLocks(existing, {
            seasonId: body.seasonId,
            customerId: body.customerId,
            hasNewCustomer: body.newCustomer !== undefined,
            placedOn: body.placedOn,
            dueOn: body.dueOn,
            dueTime: body.dueTime ?? null,
            dueSlot: body.dueSlot ?? null,
            fulfilment: body.fulfilment,
            delivery,
            discount: nextDiscount,
            lines: lineResolution.lines,
          });

          if (!lockCheck.ok) {
            return lockCheck;
          }

          const targetSeason = tx
            .select({ id: seasons.id })
            .from(seasons)
            .where(eq(seasons.id, body.seasonId))
            .get();

          if (targetSeason === undefined) {
            return {
              ok: false as const,
              status: 400 as const,
              error: "Selected season does not exist",
            };
          }

          const subtotal = computeSubtotal(lineResolution.lines);

          if (nextDiscount !== null && nextDiscount > subtotal) {
            return {
              ok: false as const,
              status: 400 as const,
              error: "Discount cannot exceed the subtotal",
            };
          }

          // Perform all read-only validations before inserting an inline customer.
          const customerResult = resolveCustomerForOrder(
            tx,
            body.customerId,
            body.newCustomer
          );

          if (!customerResult.ok) {
            return customerResult;
          }

          const updatedAt = nextUpdatedAt(existingRow.updatedAt);

          // Changing season intentionally keeps existingRow.orderNo unchanged (DESIGN.md 7.2).
          tx.update(orders)
            .set({
              seasonId: body.seasonId,
              customerId: customerResult.customerId,
              placedOn: body.placedOn,
              dueOn: body.dueOn,
              dueTime: body.dueTime ?? null,
              dueSlot: body.dueSlot ?? null,
              fulfilment: body.fulfilment,
              deliveryAddress: delivery.deliveryAddress,
              deliveryPartner: delivery.deliveryPartner,
              deliveryFee: delivery.deliveryFee,
              deliveryFeeMode: delivery.deliveryFeeMode,
              discount: nextDiscount,
              specialRequests: body.specialRequests ?? null,
              remarks: body.remarks ?? null,
              updatedAt,
            })
            .where(eq(orders.id, id))
            .run();

          syncLinesForUpdate(tx, existing, lineResolution.lines);

          const hydrated = loadOrderDetail(tx, id);

          if (hydrated === null) {
            return {
              ok: false as const,
              status: 500 as const,
              error: "Failed to load updated order",
            };
          }

          return { ok: true as const, order: hydrated };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        if ("code" in result) {
          return c.json(
            { code: result.code, error: result.error },
            result.status
          );
        }

        if ("existingCustomer" in result) {
          return c.json(
            {
              error: result.error,
              existingCustomer: result.existingCustomer,
            },
            result.status
          );
        }

        return c.json({ error: result.error }, result.status);
      }

      return c.json({ order: result.order });
    })
    .post("/:id/cancel", (c) => {
      if (isCrossSiteBrowserRequest(c.req.raw.headers)) {
        return c.json({ error: "Cross-site requests are not allowed" }, 403);
      }

      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid order id" }, 400);
      }

      const result = db.transaction(
        (tx) => {
          const existing = tx
            .select()
            .from(orders)
            .where(eq(orders.id, id))
            .get();

          if (existing === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          if (existing.status === "cancelled") {
            return {
              ok: false as const,
              status: 409 as const,
              error: "Order is already cancelled",
            };
          }

          const now = nextUpdatedAt(existing.updatedAt);

          tx.update(orders)
            .set({
              status: "cancelled",
              cancelledAt: now,
              updatedAt: now,
            })
            .where(eq(orders.id, id))
            .run();

          const hydrated = loadOrderDetail(tx, id);

          if (hydrated === null) {
            return {
              ok: false as const,
              status: 500 as const,
              error: "Failed to load cancelled order",
            };
          }

          return { ok: true as const, order: hydrated };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ order: result.order });
    })
    .post("/:id/restore", (c) => {
      if (isCrossSiteBrowserRequest(c.req.raw.headers)) {
        return c.json({ error: "Cross-site requests are not allowed" }, 403);
      }

      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid order id" }, 400);
      }

      const result = db.transaction(
        (tx) => {
          const existing = tx
            .select()
            .from(orders)
            .where(eq(orders.id, id))
            .get();

          if (existing === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          if (existing.status !== "cancelled") {
            return {
              ok: false as const,
              status: 409 as const,
              error: "Only cancelled orders can be restored",
            };
          }

          const now = nextUpdatedAt(existing.updatedAt);

          tx.update(orders)
            .set({
              status: "open",
              cancelledAt: null,
              updatedAt: now,
            })
            .where(eq(orders.id, id))
            .run();

          const hydrated = loadOrderDetail(tx, id);

          if (hydrated === null) {
            return {
              ok: false as const,
              status: 500 as const,
              error: "Failed to load restored order",
            };
          }

          return { ok: true as const, order: hydrated };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ order: result.order });
    })
    .delete("/:id", (c) => {
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid order id" }, 400);
      }

      const result = db.transaction(
        (tx) => {
          const existing = tx
            .select({ id: orders.id })
            .from(orders)
            .where(eq(orders.id, id))
            .get();

          if (existing === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          // Phase 4 will also reverse any pack stock movements before deleting.
          tx.delete(orders).where(eq(orders.id, id)).run();

          return { ok: true as const, deletedId: id };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ deletedId: result.deletedId });
    })
    .post("/:id/payments", jsonValidator(createPaymentSchema), (c) => {
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid order id" }, 400);
      }

      const body = c.req.valid("json");

      const result = db.transaction(
        (tx) => {
          const existing = tx
            .select()
            .from(orders)
            .where(eq(orders.id, id))
            .get();

          if (existing === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          if (
            body.orderUpdatedAt !== undefined &&
            existing.updatedAt.getTime() !== body.orderUpdatedAt
          ) {
            return {
              ok: false as const,
              status: 409 as const,
              code: "conflict" as const,
              error: "This order was changed on another device",
            };
          }

          const now = nextUpdatedAt(existing.updatedAt);

          const created = tx
            .insert(payments)
            .values({
              orderId: id,
              amount: body.amount,
              paidOn: body.paidOn,
              method: body.method,
              note: body.note ?? null,
              createdAt: now,
            })
            .returning()
            .get();

          tx.update(orders)
            .set({ updatedAt: now })
            .where(eq(orders.id, id))
            .run();

          const hydrated = loadOrderDetail(tx, id);

          if (hydrated === null) {
            return {
              ok: false as const,
              status: 500 as const,
              error: "Failed to load updated order",
            };
          }

          return {
            ok: true as const,
            payment: { ...created, createdAt: created.createdAt.getTime() },
            order: hydrated,
          };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        if ("code" in result) {
          return c.json(
            { code: result.code, error: result.error },
            result.status
          );
        }

        return c.json({ error: result.error }, result.status);
      }

      return c.json({ payment: result.payment, order: result.order }, 201);
    })
    .patch(
      "/:id/payments/:paymentId",
      jsonValidator(updatePaymentSchema),
      (c) => {
        const id = parseId(c.req.param("id"));
        const paymentId = parseId(c.req.param("paymentId"));

        if (id === null || paymentId === null) {
          return c.json({ error: "Invalid order or payment id" }, 400);
        }

        const body = c.req.valid("json");

        const result = db.transaction(
          (tx) => {
            const existingOrder = tx
              .select()
              .from(orders)
              .where(eq(orders.id, id))
              .get();

            if (existingOrder === undefined) {
              return {
                ok: false as const,
                status: 404 as const,
                error: "Order not found",
              };
            }

            if (
              body.orderUpdatedAt !== undefined &&
              existingOrder.updatedAt.getTime() !== body.orderUpdatedAt
            ) {
              return {
                ok: false as const,
                status: 409 as const,
                code: "conflict" as const,
                error: "This order was changed on another device",
              };
            }

            const existingPayment = tx
              .select()
              .from(payments)
              .where(and(eq(payments.id, paymentId), eq(payments.orderId, id)))
              .get();

            if (existingPayment === undefined) {
              return {
                ok: false as const,
                status: 404 as const,
                error: "Payment not found",
              };
            }

            const updatedPayment = tx
              .update(payments)
              .set({
                amount: body.amount ?? existingPayment.amount,
                paidOn: body.paidOn ?? existingPayment.paidOn,
                method: body.method ?? existingPayment.method,
                note:
                  body.note === undefined ? existingPayment.note : body.note,
              })
              .where(eq(payments.id, paymentId))
              .returning()
              .get();

            tx.update(orders)
              .set({ updatedAt: nextUpdatedAt(existingOrder.updatedAt) })
              .where(eq(orders.id, id))
              .run();

            const hydrated = loadOrderDetail(tx, id);

            if (hydrated === null) {
              return {
                ok: false as const,
                status: 500 as const,
                error: "Failed to load updated order",
              };
            }

            return {
              ok: true as const,
              payment: {
                ...updatedPayment,
                createdAt: updatedPayment.createdAt.getTime(),
              },
              order: hydrated,
            };
          },
          { behavior: "immediate" }
        );

        if (!result.ok) {
          if ("code" in result) {
            return c.json(
              { code: result.code, error: result.error },
              result.status
            );
          }

          return c.json({ error: result.error }, result.status);
        }

        return c.json({ payment: result.payment, order: result.order });
      }
    )
    .delete("/:id/payments/:paymentId", deletePaymentQueryValidator, (c) => {
      const id = parseId(c.req.param("id"));
      const paymentId = parseId(c.req.param("paymentId"));

      if (id === null || paymentId === null) {
        return c.json({ error: "Invalid order or payment id" }, 400);
      }

      const rawExpected = c.req.valid("query").orderUpdatedAt;
      let expectedUpdatedAt: number | undefined;

      if (rawExpected !== undefined) {
        const parsedExpected = parseId(rawExpected);

        if (parsedExpected === null) {
          return c.json({ error: "Invalid orderUpdatedAt parameter" }, 400);
        }

        expectedUpdatedAt = parsedExpected;
      }

      const result = db.transaction(
        (tx) => {
          const existingOrder = tx
            .select()
            .from(orders)
            .where(eq(orders.id, id))
            .get();

          if (existingOrder === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Order not found",
            };
          }

          if (
            expectedUpdatedAt !== undefined &&
            existingOrder.updatedAt.getTime() !== expectedUpdatedAt
          ) {
            return {
              ok: false as const,
              status: 409 as const,
              code: "conflict" as const,
              error: "This order was changed on another device",
            };
          }

          const existingPayment = tx
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.id, paymentId), eq(payments.orderId, id)))
            .get();

          if (existingPayment === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Payment not found",
            };
          }

          tx.delete(payments).where(eq(payments.id, paymentId)).run();

          tx.update(orders)
            .set({ updatedAt: nextUpdatedAt(existingOrder.updatedAt) })
            .where(eq(orders.id, id))
            .run();

          const hydrated = loadOrderDetail(tx, id);

          if (hydrated === null) {
            return {
              ok: false as const,
              status: 500 as const,
              error: "Failed to load updated order",
            };
          }

          return { ok: true as const, deletedId: paymentId, order: hydrated };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        if ("code" in result) {
          return c.json(
            { code: result.code, error: result.error },
            result.status
          );
        }

        return c.json({ error: result.error }, result.status);
      }

      return c.json({ deletedId: result.deletedId, order: result.order });
    });
