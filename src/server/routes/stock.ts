import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { MOVEMENT_REASONS } from "../../shared/domain";
import { isValidIsoDate } from "../../shared/menu";
import {
  adjustStockSchema,
  convertStockSchema,
  logBatchSchema,
} from "../../shared/stock";
import { checkLargeGramEntry } from "../../shared/stock-logic";
import type { Db } from "../db/client";
import { stockItems, stockMovements } from "../db/schema";
import { jsonValidator, parseId } from "../lib/http";
import {
  getSingleStockItemOnHand,
  getStockItemHistory,
  listStockMovements,
  listStockOnHand,
} from "../services/stock";

const DEFAULT_MOVEMENT_LIMIT = 50;
const MAX_MOVEMENT_LIMIT = 200;
const NON_NEG_INT_RE = /^\d+$/u;

const parseNonNegInt = (raw: string): number | null => {
  if (!NON_NEG_INT_RE.test(raw)) {
    return null;
  }

  const parsed = Number(raw);

  return Number.isSafeInteger(parsed) ? parsed : null;
};

const optionalQueryString = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .optional();

const stockOnHandQuerySchema = z.object({
  includeInactive: z.enum(["true", "false"]).optional(),
});

const stockOnHandQueryValidator = validator(
  "query",
  (value: { includeInactive?: string }, c) => {
    const parsed = stockOnHandQuerySchema.safeParse(value);

    if (!parsed.success) {
      return c.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid query parameters",
        },
        400
      );
    }

    return parsed.data;
  }
);

const stockMovementsQuerySchema = z.object({
  stockItemId: optionalQueryString.transform((value, ctx): number | null => {
    if (value === undefined) {
      return null;
    }

    const parsed = parseId(value);

    if (parsed === null) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid stockItemId filter",
      });

      return z.NEVER;
    }

    return parsed;
  }),
  reason: optionalQueryString.transform(
    (value, ctx): (typeof MOVEMENT_REASONS)[number] | null => {
      if (value === undefined) {
        return null;
      }

      const found = MOVEMENT_REASONS.find((item) => item === value);

      if (found === undefined) {
        ctx.addIssue({
          code: "custom",
          message: "Invalid reason filter",
        });

        return z.NEVER;
      }

      return found;
    }
  ),
  from: optionalQueryString.transform((value, ctx): Date | null => {
    if (value === undefined) {
      return null;
    }

    if (!isValidIsoDate(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid from date (use YYYY-MM-DD)",
      });

      return z.NEVER;
    }

    return new Date(`${value}T00:00:00.000+05:30`);
  }),
  to: optionalQueryString.transform((value, ctx): Date | null => {
    if (value === undefined) {
      return null;
    }

    if (!isValidIsoDate(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid to date (use YYYY-MM-DD)",
      });

      return z.NEVER;
    }

    return new Date(`${value}T23:59:59.999+05:30`);
  }),
  limit: optionalQueryString.transform((value, ctx) => {
    if (value === undefined) {
      return DEFAULT_MOVEMENT_LIMIT;
    }

    const parsed = parseId(value);

    if (parsed === null) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid limit parameter",
      });

      return z.NEVER;
    }

    return Math.min(parsed, MAX_MOVEMENT_LIMIT);
  }),
  offset: optionalQueryString.transform((value, ctx) => {
    if (value === undefined) {
      return 0;
    }

    const parsed = parseNonNegInt(value);

    if (parsed === null) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid offset parameter",
      });

      return z.NEVER;
    }

    return parsed;
  }),
});

const stockMovementsQueryValidator = validator(
  "query",
  (
    value: {
      stockItemId?: string;
      reason?: string;
      from?: string;
      to?: string;
      limit?: string;
      offset?: string;
    },
    c
  ) => {
    const parsed = stockMovementsQuerySchema.safeParse(value);

    if (!parsed.success) {
      return c.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid query parameters",
        },
        400
      );
    }

    return parsed.data;
  }
);

export const createStockRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/", stockOnHandQueryValidator, (c) => {
      const db = getDb();
      const includeInactive = c.req.valid("query").includeInactive === "true";
      const items = listStockOnHand(db, includeInactive);

      return c.json({ items });
    })
    .get("/movements", stockMovementsQueryValidator, (c) => {
      const db = getDb();
      const query = c.req.valid("query");

      const result = listStockMovements(db, {
        stockItemId: query.stockItemId ?? undefined,
        reason: query.reason ?? undefined,
        fromDate: query.from ?? undefined,
        toDate: query.to ?? undefined,
        limit: query.limit,
        offset: query.offset,
      });

      return c.json(result);
    })
    .get("/:id/history", (c) => {
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid stock item ID" }, 400);
      }

      const db = getDb();
      const history = getStockItemHistory(db, id);

      if (history === null) {
        return c.json({ error: "Stock item not found" }, 404);
      }

      return c.json(history);
    })
    .post("/batch", jsonValidator(logBatchSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      const result = db.transaction(
        (tx) => {
          const item = tx
            .select({
              id: stockItems.id,
              name: stockItems.name,
              unit: stockItems.unit,
            })
            .from(stockItems)
            .where(eq(stockItems.id, body.stockItemId))
            .get();

          if (item === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Stock item not found",
            };
          }

          const largeCheck = checkLargeGramEntry(
            item.unit,
            body.quantity,
            body.confirmLarge
          );

          if (!largeCheck.ok) {
            return {
              ok: false as const,
              status: 400 as const,
              error: largeCheck.error,
            };
          }

          const now = new Date();

          const created = tx
            .insert(stockMovements)
            .values({
              stockItemId: body.stockItemId,
              delta: body.quantity,
              reason: "batch",
              orderLineId: null,
              note: body.note ?? null,
              createdAt: now,
            })
            .returning()
            .get();

          const onHand = getSingleStockItemOnHand(tx, body.stockItemId);

          return {
            ok: true as const,
            movement: { ...created, createdAt: created.createdAt.getTime() },
            onHand,
          };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ movement: result.movement, onHand: result.onHand }, 201);
    })
    .post("/adjust", jsonValidator(adjustStockSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      const result = db.transaction(
        (tx) => {
          const item = tx
            .select({ id: stockItems.id, unit: stockItems.unit })
            .from(stockItems)
            .where(eq(stockItems.id, body.stockItemId))
            .get();

          if (item === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Stock item not found",
            };
          }

          const largeCheck = checkLargeGramEntry(
            item.unit,
            body.delta,
            body.confirmLarge
          );

          if (!largeCheck.ok) {
            return {
              ok: false as const,
              status: 400 as const,
              error: largeCheck.error,
            };
          }

          const now = new Date();

          const created = tx
            .insert(stockMovements)
            .values({
              stockItemId: body.stockItemId,
              delta: body.delta,
              reason: "adjust",
              orderLineId: null,
              note: body.note,
              createdAt: now,
            })
            .returning()
            .get();

          const onHand = getSingleStockItemOnHand(tx, body.stockItemId);

          return {
            ok: true as const,
            movement: { ...created, createdAt: created.createdAt.getTime() },
            onHand,
          };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ movement: result.movement, onHand: result.onHand }, 201);
    })
    .post("/convert", jsonValidator(convertStockSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      const result = db.transaction(
        (tx) => {
          const fromItem = tx
            .select({
              id: stockItems.id,
              name: stockItems.name,
              unit: stockItems.unit,
            })
            .from(stockItems)
            .where(eq(stockItems.id, body.fromStockItemId))
            .get();

          if (fromItem === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Source stock item not found",
            };
          }

          const toItem = tx
            .select({
              id: stockItems.id,
              name: stockItems.name,
              unit: stockItems.unit,
            })
            .from(stockItems)
            .where(eq(stockItems.id, body.toStockItemId))
            .get();

          if (toItem === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Target stock item not found",
            };
          }

          const fromLargeCheck = checkLargeGramEntry(
            fromItem.unit,
            body.fromQuantity,
            body.confirmLarge
          );

          if (!fromLargeCheck.ok) {
            return {
              ok: false as const,
              status: 400 as const,
              error: fromLargeCheck.error,
            };
          }

          const toLargeCheck = checkLargeGramEntry(
            toItem.unit,
            body.toQuantity,
            body.confirmLarge
          );

          if (!toLargeCheck.ok) {
            return {
              ok: false as const,
              status: 400 as const,
              error: toLargeCheck.error,
            };
          }

          const summary = `${body.fromQuantity} ${fromItem.unit} ${fromItem.name} → ${body.toQuantity} ${toItem.unit} ${toItem.name}`;

          const sharedNote =
            body.note !== null && body.note !== undefined
              ? `${summary} (${body.note})`
              : summary;

          const now = new Date();

          const fromMovement = tx
            .insert(stockMovements)
            .values({
              stockItemId: fromItem.id,
              delta: -body.fromQuantity,
              reason: "convert",
              orderLineId: null,
              note: sharedNote,
              createdAt: now,
            })
            .returning()
            .get();

          const toMovement = tx
            .insert(stockMovements)
            .values({
              stockItemId: toItem.id,
              delta: body.toQuantity,
              reason: "convert",
              orderLineId: null,
              note: sharedNote,
              createdAt: now,
            })
            .returning()
            .get();

          const fromOnHand = getSingleStockItemOnHand(tx, fromItem.id);
          const toOnHand = getSingleStockItemOnHand(tx, toItem.id);

          return {
            ok: true as const,
            movements: [
              { ...fromMovement, createdAt: fromMovement.createdAt.getTime() },
              { ...toMovement, createdAt: toMovement.createdAt.getTime() },
            ],
            fromOnHand,
            toOnHand,
          };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json(
        {
          movements: result.movements,
          fromOnHand: result.fromOnHand,
          toOnHand: result.toOnHand,
        },
        201
      );
    });
