import { asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";

import {
  createCustomerSchema,
  updateCustomerSchema,
} from "../../shared/customers";
import {
  extractPhoneSearchDigits,
  normalizePhone,
} from "../../shared/order-logic";
import type { Db } from "../db/client";
import { customers, orders } from "../db/schema";
import { isUniqueConstraintError, jsonValidator, parseId } from "../lib/http";
import {
  createCustomerInTx,
  findPhoneClash,
  loadOrdersForCustomer,
} from "../services/orders";

const NON_DIGITS_RE = /\D/gu;

export const createCustomerRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/", (c) => {
      const db = getDb();
      const rawSearch = c.req.query("search")?.trim() ?? "";
      const searchLower = rawSearch.toLowerCase();
      const searchDigits = extractPhoneSearchDigits(rawSearch);

      const rows = db
        .select()
        .from(customers)
        .orderBy(asc(sql`lower(${customers.name})`), asc(customers.id))
        .all();

      const orderCounts = db
        .select({
          customerId: orders.customerId,
          orderCount: sql<number>`count(*)`,
        })
        .from(orders)
        .groupBy(orders.customerId)
        .all();

      const countByCustomer = new Map(
        orderCounts.map((row) => [row.customerId, row.orderCount])
      );

      const filtered =
        rawSearch.length === 0
          ? rows
          : rows.filter((customer) => {
              if (customer.name.toLowerCase().includes(searchLower)) {
                return true;
              }

              if (
                customer.phone !== null &&
                customer.phone.toLowerCase().includes(searchLower)
              ) {
                return true;
              }

              if (
                customer.altPhone !== null &&
                customer.altPhone.toLowerCase().includes(searchLower)
              ) {
                return true;
              }

              if (searchDigits !== null) {
                if (
                  customer.phone !== null &&
                  customer.phone.includes(searchDigits)
                ) {
                  return true;
                }

                if (
                  customer.altPhone !== null &&
                  customer.altPhone
                    .replaceAll(NON_DIGITS_RE, "")
                    .includes(searchDigits)
                ) {
                  return true;
                }
              }

              return false;
            });

      const result = filtered.map((customer) => ({
        ...customer,
        createdAt: customer.createdAt.getTime(),
        orderCount: countByCustomer.get(customer.id) ?? 0,
      }));

      return c.json({ customers: result });
    })
    .get("/:id", (c) => {
      const db = getDb();
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid customer id" }, 400);
      }

      const customer = db
        .select()
        .from(customers)
        .where(eq(customers.id, id))
        .get();

      if (customer === undefined) {
        return c.json({ error: "Customer not found" }, 404);
      }

      const customerOrders = loadOrdersForCustomer(db, id);

      let totalBilled = 0;
      let totalPaid = 0;
      let totalBalance = 0;
      let activeOrderCount = 0;

      for (const order of customerOrders) {
        if (order.status !== "cancelled") {
          activeOrderCount += 1;
          totalBilled += order.money.total;
          totalPaid += order.money.paid;
          totalBalance += order.money.balance;
        }
      }

      return c.json({
        customer: {
          ...customer,
          createdAt: customer.createdAt.getTime(),
        },
        orders: customerOrders,
        totals: {
          orderCount: customerOrders.length,
          activeOrderCount,
          totalBilled,
          totalPaid,
          totalBalance,
        },
      });
    })
    .post("/", jsonValidator(createCustomerSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      try {
        const result = db.transaction((tx) => createCustomerInTx(tx, body), {
          behavior: "immediate",
        });

        if (!result.ok) {
          return c.json(
            {
              error: result.error,
              existingCustomer: result.existingCustomer,
            },
            result.status
          );
        }

        return c.json(
          {
            customer: {
              ...result.customer,
              createdAt: result.customer.createdAt.getTime(),
              orderCount: 0,
            },
          },
          201
        );
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          const normalized = normalizePhone(body.phone);

          const clash =
            normalized === null ? undefined : findPhoneClash(db, normalized);

          return c.json(
            {
              error:
                clash === undefined
                  ? "Phone number is already used by another customer"
                  : `Phone number is already used by ${clash.name}`,
              existingCustomer: clash,
            },
            409
          );
        }

        throw error;
      }
    })
    .patch("/:id", jsonValidator(updateCustomerSchema), (c) => {
      const db = getDb();
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid customer id" }, 400);
      }

      const body = c.req.valid("json");

      try {
        const result = db.transaction(
          (tx) => {
            const existing = tx
              .select()
              .from(customers)
              .where(eq(customers.id, id))
              .get();

            if (existing === undefined) {
              return {
                ok: false as const,
                status: 404 as const,
                error: "Customer not found",
              };
            }

            const nextPhone =
              body.phone === undefined
                ? existing.phone
                : normalizePhone(body.phone);

            if (nextPhone !== null) {
              const clash = findPhoneClash(tx, nextPhone, id);

              if (clash !== undefined) {
                return {
                  ok: false as const,
                  status: 409 as const,
                  error: `Phone number is already used by ${clash.name}`,
                  existingCustomer: clash,
                };
              }
            }

            const updated = tx
              .update(customers)
              .set({
                name: body.name ?? existing.name,
                phone: nextPhone,
                altPhone:
                  body.altPhone === undefined
                    ? existing.altPhone
                    : body.altPhone,
                address:
                  body.address === undefined ? existing.address : body.address,
                notes: body.notes === undefined ? existing.notes : body.notes,
              })
              .where(eq(customers.id, id))
              .returning()
              .get();

            return { ok: true as const, customer: updated };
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

        return c.json({
          customer: {
            ...result.customer,
            createdAt: result.customer.createdAt.getTime(),
          },
        });
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          const normalized = normalizePhone(body.phone);

          const clash =
            normalized === null
              ? undefined
              : findPhoneClash(db, normalized, id);

          return c.json(
            {
              error:
                clash === undefined
                  ? "Phone number is already used by another customer"
                  : `Phone number is already used by ${clash.name}`,
              existingCustomer: clash,
            },
            409
          );
        }

        throw error;
      }
    });
