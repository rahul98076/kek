import { and, asc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";

import {
  createStockItemSchema,
  updateStockItemSchema,
} from "../../shared/menu";
import type { Db } from "../db/client";
import {
  orderLineComponents,
  products,
  stockItems,
  stockMovements,
  variantComponents,
  variants,
} from "../db/schema";
import { isUniqueConstraintError, jsonValidator, parseId } from "../lib/http";

type DbReader = Pick<Db, "select">;

const formatVariantName = (
  productName: string,
  label: string,
  isEggless: boolean
): string => {
  const egglessSuffix = isEggless ? " (Eggless)" : "";

  return `${productName} — ${label}${egglessSuffix}`;
};

const isStockItemUsed = (db: DbReader, id: number): boolean => {
  const usedInVariant = db
    .select({ id: variantComponents.variantId })
    .from(variantComponents)
    .where(eq(variantComponents.stockItemId, id))
    .get();

  if (usedInVariant !== undefined) {
    return true;
  }

  const usedInOrder = db
    .select({ id: orderLineComponents.orderLineId })
    .from(orderLineComponents)
    .where(eq(orderLineComponents.stockItemId, id))
    .get();

  if (usedInOrder !== undefined) {
    return true;
  }

  const usedInMovement = db
    .select({ id: stockMovements.id })
    .from(stockMovements)
    .where(eq(stockMovements.stockItemId, id))
    .get();

  return usedInMovement !== undefined;
};

const validateCounterpart = (
  db: DbReader,
  counterpartId: number | null,
  unit: "g" | "pc",
  isEggless: boolean,
  selfId?: number
): string | null => {
  if (counterpartId === null) {
    return null;
  }

  if (selfId !== undefined && counterpartId === selfId) {
    return "A stock item cannot be its own counterpart";
  }

  const counterpart = db
    .select({
      id: stockItems.id,
      unit: stockItems.unit,
      isEggless: stockItems.isEggless,
    })
    .from(stockItems)
    .where(eq(stockItems.id, counterpartId))
    .get();

  if (counterpart === undefined) {
    return "Selected counterpart does not exist";
  }

  if (counterpart.unit !== unit) {
    return "Counterpart must use the same unit";
  }

  if (counterpart.isEggless === isEggless) {
    return "Counterpart must have the opposite eggless setting";
  }

  return null;
};

const hasCounterpartDependents = (db: DbReader, id: number): boolean =>
  db
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(eq(stockItems.egglessCounterpartId, id))
    .get() !== undefined;

const getActiveVariantNamesUsingStockItem = (
  db: DbReader,
  id: number
): string[] =>
  db
    .select({
      productName: products.name,
      label: variants.label,
      isEggless: variants.isEggless,
    })
    .from(variantComponents)
    .innerJoin(variants, eq(variantComponents.variantId, variants.id))
    .innerJoin(products, eq(variants.productId, products.id))
    .where(
      and(eq(variantComponents.stockItemId, id), eq(variants.isActive, true))
    )
    .all()
    .map((row) => formatVariantName(row.productName, row.label, row.isEggless));

const validateStockItemUpdate = (
  db: DbReader,
  id: number,
  existing: typeof stockItems.$inferSelect,
  next: {
    unit: "g" | "pc";
    isEggless: boolean;
    isActive: boolean;
    counterpartId: number | null;
    refPrice: number | null;
    refQty: number | null;
  }
):
  | { ok: true }
  | { ok: false; status: 400 | 409; error: string; variants?: string[] } => {
  if ((next.refPrice === null) !== (next.refQty === null)) {
    return {
      ok: false,
      status: 400,
      error: "Reference price and quantity must both be set or both be empty",
    };
  }

  const counterpartError = validateCounterpart(
    db,
    next.counterpartId,
    next.unit,
    next.isEggless,
    id
  );

  if (counterpartError !== null) {
    return { ok: false, status: 400, error: counterpartError };
  }

  if (
    (next.unit !== existing.unit || next.isEggless !== existing.isEggless) &&
    hasCounterpartDependents(db, id)
  ) {
    return {
      ok: false,
      status: 409,
      error:
        "Cannot change unit or eggless setting while another stock item links to this one as its counterpart",
    };
  }

  if (next.unit !== existing.unit && isStockItemUsed(db, id)) {
    return {
      ok: false,
      status: 409,
      error:
        "Cannot change unit because this stock item is used in a component or stock movement",
    };
  }

  if (!next.isActive && existing.isActive) {
    const activeVariants = getActiveVariantNamesUsingStockItem(db, id);

    if (activeVariants.length > 0) {
      return {
        ok: false,
        status: 409,
        error: `Cannot deactivate: used by active variants (${activeVariants.join(", ")})`,
        variants: activeVariants,
      };
    }
  }

  return { ok: true };
};

export const createStockItemRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/", (c) => {
      const db = getDb();

      const items = db
        .select()
        .from(stockItems)
        .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
        .all();

      return c.json({ stockItems: items });
    })
    .post("/", jsonValidator(createStockItemSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      try {
        const result = db.transaction(
          (tx) => {
            const counterpartId = body.egglessCounterpartId ?? null;

            const counterpartError = validateCounterpart(
              tx,
              counterpartId,
              body.unit,
              body.isEggless
            );

            if (counterpartError !== null) {
              return {
                ok: false as const,
                status: 400 as const,
                error: counterpartError,
              };
            }

            const created = tx
              .insert(stockItems)
              .values({
                name: body.name,
                unit: body.unit,
                group: body.group,
                isEggless: body.isEggless,
                isActive: body.isActive,
                egglessCounterpartId: counterpartId,
                refPrice: body.refPrice ?? null,
                refQty: body.refQty ?? null,
                sortOrder: body.sortOrder ?? 0,
              })
              .returning()
              .get();

            if (counterpartId !== null) {
              tx.update(stockItems)
                .set({ egglessCounterpartId: null })
                .where(
                  and(
                    eq(stockItems.egglessCounterpartId, counterpartId),
                    ne(stockItems.id, created.id)
                  )
                )
                .run();
              tx.update(stockItems)
                .set({ egglessCounterpartId: created.id })
                .where(eq(stockItems.id, counterpartId))
                .run();
            }

            return { ok: true as const, stockItem: created };
          },
          { behavior: "immediate" }
        );

        if (!result.ok) {
          return c.json({ error: result.error }, result.status);
        }

        return c.json({ stockItem: result.stockItem }, 201);
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            { error: "A stock item with this name already exists" },
            409
          );
        }

        throw error;
      }
    })
    .patch("/:id", jsonValidator(updateStockItemSchema), (c) => {
      const db = getDb();
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid stock item id" }, 400);
      }

      const body = c.req.valid("json");

      try {
        const result = db.transaction(
          (tx) => {
            const existing = tx
              .select()
              .from(stockItems)
              .where(eq(stockItems.id, id))
              .get();

            if (existing === undefined) {
              return {
                ok: false as const,
                status: 404 as const,
                error: "Stock item not found",
              };
            }

            const nextRefPrice =
              body.refPrice === undefined ? existing.refPrice : body.refPrice;

            const nextRefQty =
              body.refQty === undefined ? existing.refQty : body.refQty;

            const nextUnit = body.unit ?? existing.unit;
            const nextIsEggless = body.isEggless ?? existing.isEggless;
            const nextIsActive = body.isActive ?? existing.isActive;

            const nextCounterpartId =
              body.egglessCounterpartId === undefined
                ? existing.egglessCounterpartId
                : body.egglessCounterpartId;

            const validation = validateStockItemUpdate(tx, id, existing, {
              unit: nextUnit,
              isEggless: nextIsEggless,
              isActive: nextIsActive,
              counterpartId: nextCounterpartId,
              refPrice: nextRefPrice,
              refQty: nextRefQty,
            });

            if (!validation.ok) {
              return validation;
            }

            const updated = tx
              .update(stockItems)
              .set({
                name: body.name ?? existing.name,
                unit: nextUnit,
                group: body.group ?? existing.group,
                isEggless: nextIsEggless,
                isActive: nextIsActive,
                egglessCounterpartId: nextCounterpartId,
                refPrice: nextRefPrice,
                refQty: nextRefQty,
                sortOrder: body.sortOrder ?? existing.sortOrder,
              })
              .where(eq(stockItems.id, id))
              .returning()
              .get();

            if (body.egglessCounterpartId !== undefined) {
              tx.update(stockItems)
                .set({ egglessCounterpartId: null })
                .where(
                  nextCounterpartId === null
                    ? eq(stockItems.egglessCounterpartId, id)
                    : and(
                        eq(stockItems.egglessCounterpartId, id),
                        ne(stockItems.id, nextCounterpartId)
                      )
                )
                .run();

              if (nextCounterpartId !== null) {
                tx.update(stockItems)
                  .set({ egglessCounterpartId: null })
                  .where(
                    and(
                      eq(stockItems.egglessCounterpartId, nextCounterpartId),
                      ne(stockItems.id, id)
                    )
                  )
                  .run();
                tx.update(stockItems)
                  .set({ egglessCounterpartId: id })
                  .where(eq(stockItems.id, nextCounterpartId))
                  .run();
              }
            }

            return { ok: true as const, stockItem: updated };
          },
          { behavior: "immediate" }
        );

        if (!result.ok) {
          if ("variants" in result && result.variants !== undefined) {
            return c.json(
              { error: result.error, variants: result.variants },
              result.status
            );
          }

          return c.json({ error: result.error }, result.status);
        }

        return c.json({ stockItem: result.stockItem });
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            { error: "A stock item with this name already exists" },
            409
          );
        }

        throw error;
      }
    });
