import { asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";

import {
  createProductSchema,
  createVariantSchema,
  updateProductSchema,
  updateVariantSchema,
} from "../../shared/menu";
import type { Db } from "../db/client";
import {
  products,
  seasons,
  seasonVariants,
  stockItems,
  variantComponents,
  variants,
} from "../db/schema";
import { isUniqueConstraintError, jsonValidator, parseId } from "../lib/http";

interface ComponentRow {
  variantId: number;
  stockItemId: number;
  quantity: number;
  stockItemName: string;
  stockItemUnit: "g" | "pc";
  stockItemIsEggless: boolean;
}

const getComponentsByVariant = (
  db: Pick<Db, "select">,
  variantId?: number
): Map<number, Omit<ComponentRow, "variantId">[]> => {
  const baseQuery = db
    .select({
      variantId: variantComponents.variantId,
      stockItemId: variantComponents.stockItemId,
      quantity: variantComponents.quantity,
      stockItemName: stockItems.name,
      stockItemUnit: stockItems.unit,
      stockItemIsEggless: stockItems.isEggless,
    })
    .from(variantComponents)
    .innerJoin(stockItems, eq(variantComponents.stockItemId, stockItems.id));

  const rows = (
    variantId === undefined
      ? baseQuery
      : baseQuery.where(eq(variantComponents.variantId, variantId))
  )
    .orderBy(asc(stockItems.sortOrder), asc(stockItems.id))
    .all();

  const grouped = new Map<number, Omit<ComponentRow, "variantId">[]>();

  for (const row of rows) {
    const list = grouped.get(row.variantId) ?? [];
    list.push({
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      stockItemName: row.stockItemName,
      stockItemUnit: row.stockItemUnit,
      stockItemIsEggless: row.stockItemIsEggless,
    });
    grouped.set(row.variantId, list);
  }

  return grouped;
};

const validateVariantStockItems = (
  db: Pick<Db, "select">,
  stockIds: number[],
  requireActive: boolean
): { ok: true } | { ok: false; status: 400 | 409; error: string } => {
  if (stockIds.length === 0) {
    return { ok: true };
  }

  const foundStock = db
    .select({
      id: stockItems.id,
      name: stockItems.name,
      isActive: stockItems.isActive,
    })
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

  if (requireActive) {
    const inactive = foundStock
      .filter((item) => !item.isActive)
      .map((item) => item.name);

    if (inactive.length > 0) {
      return {
        ok: false,
        status: 409,
        error: `Active variants cannot use inactive stock items (${inactive.join(", ")})`,
      };
    }
  }

  return { ok: true };
};

export const createProductRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/", (c) => {
      const db = getDb();

      const productRows = db
        .select()
        .from(products)
        .orderBy(asc(products.sortOrder), asc(products.id))
        .all();

      const variantRows = db
        .select()
        .from(variants)
        .orderBy(asc(variants.sortOrder), asc(variants.id))
        .all();

      const componentsByVariant = getComponentsByVariant(db);

      const variantsByProduct = new Map<
        number,
        ((typeof variantRows)[number] & {
          components: Omit<ComponentRow, "variantId">[];
        })[]
      >();

      for (const variant of variantRows) {
        const list = variantsByProduct.get(variant.productId) ?? [];
        list.push({
          ...variant,
          components: componentsByVariant.get(variant.id) ?? [],
        });
        variantsByProduct.set(variant.productId, list);
      }

      const result = productRows.map((product) => ({
        ...product,
        variants: variantsByProduct.get(product.id) ?? [],
      }));

      return c.json({ products: result });
    })
    .post("/", jsonValidator(createProductSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      try {
        const created = db
          .insert(products)
          .values({
            name: body.name,
            category: body.category,
            notes: body.notes ?? null,
            isActive: body.isActive,
            sortOrder: body.sortOrder ?? 0,
          })
          .returning()
          .get();

        return c.json({ product: { ...created, variants: [] } }, 201);
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            { error: "A product with this name already exists" },
            409
          );
        }

        throw error;
      }
    })
    .patch("/:id", jsonValidator(updateProductSchema), (c) => {
      const db = getDb();
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid product id" }, 400);
      }

      const body = c.req.valid("json");

      try {
        const updated = db.transaction(
          (tx) => {
            const existing = tx
              .select()
              .from(products)
              .where(eq(products.id, id))
              .get();

            if (existing === undefined) {
              return null;
            }

            return tx
              .update(products)
              .set({
                name: body.name ?? existing.name,
                category: body.category ?? existing.category,
                notes: body.notes === undefined ? existing.notes : body.notes,
                isActive: body.isActive ?? existing.isActive,
                sortOrder: body.sortOrder ?? existing.sortOrder,
              })
              .where(eq(products.id, id))
              .returning()
              .get();
          },
          { behavior: "immediate" }
        );

        if (updated === null) {
          return c.json({ error: "Product not found" }, 404);
        }

        return c.json({ product: updated });
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            { error: "A product with this name already exists" },
            409
          );
        }

        throw error;
      }
    })
    .post("/:productId/variants", jsonValidator(createVariantSchema), (c) => {
      const db = getDb();
      const productId = parseId(c.req.param("productId"));

      if (productId === null) {
        return c.json({ error: "Invalid product id" }, 400);
      }

      const body = c.req.valid("json");

      try {
        const result = db.transaction(
          (tx) => {
            const product = tx
              .select({ id: products.id })
              .from(products)
              .where(eq(products.id, productId))
              .get();

            if (product === undefined) {
              return {
                ok: false as const,
                status: 404 as const,
                error: "Product not found",
              };
            }

            const stockIds = body.components.map((item) => item.stockItemId);

            const stockCheck = validateVariantStockItems(
              tx,
              stockIds,
              body.isActive
            );

            if (!stockCheck.ok) {
              return stockCheck;
            }

            const created = tx
              .insert(variants)
              .values({
                productId,
                label: body.label,
                price: body.price,
                isEggless: body.isEggless,
                isActive: body.isActive,
                sortOrder: body.sortOrder ?? 0,
              })
              .returning()
              .get();

            for (const component of body.components) {
              tx.insert(variantComponents)
                .values({
                  variantId: created.id,
                  stockItemId: component.stockItemId,
                  quantity: component.quantity,
                })
                .run();
            }

            if (body.includeInActiveSeason === true) {
              const activeSeason = tx
                .select({ id: seasons.id })
                .from(seasons)
                .where(eq(seasons.isActive, true))
                .get();

              if (activeSeason !== undefined) {
                tx.insert(seasonVariants)
                  .values({
                    seasonId: activeSeason.id,
                    variantId: created.id,
                  })
                  .onConflictDoNothing()
                  .run();
              }
            }

            const components =
              getComponentsByVariant(tx, created.id).get(created.id) ?? [];

            return {
              ok: true as const,
              variant: { ...created, components },
            };
          },
          { behavior: "immediate" }
        );

        if (!result.ok) {
          return c.json({ error: result.error }, result.status);
        }

        return c.json({ variant: result.variant }, 201);
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            {
              error:
                "A variant with this label and eggless setting already exists for this product",
            },
            409
          );
        }

        throw error;
      }
    });

const getStockIdsToCheck = (
  db: Pick<Db, "select">,
  variantId: number,
  components: { stockItemId: number }[] | undefined,
  nextIsActive: boolean
): number[] => {
  if (components !== undefined) {
    return components.map((item) => item.stockItemId);
  }

  if (!nextIsActive) {
    return [];
  }

  return db
    .select({ stockItemId: variantComponents.stockItemId })
    .from(variantComponents)
    .where(eq(variantComponents.variantId, variantId))
    .all()
    .map((row) => row.stockItemId);
};

export const createVariantRoutes = (getDb: () => Db) =>
  new Hono().patch("/:id", jsonValidator(updateVariantSchema), (c) => {
    const db = getDb();
    const id = parseId(c.req.param("id"));

    if (id === null) {
      return c.json({ error: "Invalid variant id" }, 400);
    }

    const body = c.req.valid("json");

    try {
      const result = db.transaction(
        (tx) => {
          const existing = tx
            .select()
            .from(variants)
            .where(eq(variants.id, id))
            .get();

          if (existing === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Variant not found",
            };
          }

          const nextIsActive = body.isActive ?? existing.isActive;

          const stockIdsToCheck = getStockIdsToCheck(
            tx,
            id,
            body.components,
            nextIsActive
          );

          const stockCheck = validateVariantStockItems(
            tx,
            stockIdsToCheck,
            nextIsActive
          );

          if (!stockCheck.ok) {
            return stockCheck;
          }

          const updated = tx
            .update(variants)
            .set({
              label: body.label ?? existing.label,
              price: body.price ?? existing.price,
              isEggless: body.isEggless ?? existing.isEggless,
              isActive: body.isActive ?? existing.isActive,
              sortOrder: body.sortOrder ?? existing.sortOrder,
            })
            .where(eq(variants.id, id))
            .returning()
            .get();

          if (body.components !== undefined) {
            tx.delete(variantComponents)
              .where(eq(variantComponents.variantId, id))
              .run();

            for (const component of body.components) {
              tx.insert(variantComponents)
                .values({
                  variantId: id,
                  stockItemId: component.stockItemId,
                  quantity: component.quantity,
                })
                .run();
            }
          }

          const components = getComponentsByVariant(tx, id).get(id) ?? [];

          return {
            ok: true as const,
            variant: { ...updated, components },
          };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ variant: result.variant });
    } catch (error) {
      if (error instanceof Error && isUniqueConstraintError(error)) {
        return c.json(
          {
            error:
              "A variant with this label and eggless setting already exists for this product",
          },
          409
        );
      }

      throw error;
    }
  });
