import { and, count, desc, eq, inArray, like, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  createSeasonSchema,
  setSeasonVariantsSchema,
  updateSeasonSchema,
} from "../../shared/menu";
import type { Db } from "../db/client";
import {
  orders,
  seasons,
  seasonVariants,
  settings,
  variants,
} from "../db/schema";
import { isUniqueConstraintError, jsonValidator, parseId } from "../lib/http";

const USED_PREFIXES_KEY = "used_order_prefixes";
const PREFIX_SEQ_KEY = "season_prefix_seq";

const usedPrefixesSchema = z.record(z.string(), z.number().int().positive());

const readJsonRecord = (
  db: Pick<Db, "select">,
  key: string
): Record<string, number> => {
  const row = db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .get();

  if (row === undefined) {
    return {};
  }

  try {
    const parsed = usedPrefixesSchema.safeParse(JSON.parse(row.value));

    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
};

const writeJsonRecord = (
  tx: Pick<Db, "insert">,
  key: string,
  map: Record<string, number>
): void => {
  const serialized = JSON.stringify(map);

  tx.insert(settings)
    .values({ key, value: serialized })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: serialized },
    })
    .run();
};

const recordPrefixChange = (
  tx: Pick<Db, "select" | "insert">,
  seasonId: number,
  previousPrefix: string,
  currentNextOrderSeq: number
): void => {
  const watermarks = readJsonRecord(tx, PREFIX_SEQ_KEY);
  const lastSeq = watermarks[String(seasonId)] ?? 1;

  if (currentNextOrderSeq > lastSeq) {
    const reserved = readJsonRecord(tx, USED_PREFIXES_KEY);
    reserved[previousPrefix] = seasonId;
    writeJsonRecord(tx, USED_PREFIXES_KEY, reserved);
  }

  watermarks[String(seasonId)] = currentNextOrderSeq;
  writeJsonRecord(tx, PREFIX_SEQ_KEY, watermarks);
};

const isPrefixOwnedByAnotherSeason = (
  db: Pick<Db, "select">,
  prefix: string,
  seasonId?: number
): boolean => {
  const reservedOwner = readJsonRecord(db, USED_PREFIXES_KEY)[prefix];

  if (reservedOwner !== undefined) {
    return reservedOwner !== seasonId;
  }

  const orderCondition =
    seasonId === undefined
      ? like(orders.orderNo, `${prefix}-%`)
      : and(like(orders.orderNo, `${prefix}-%`), ne(orders.seasonId, seasonId));

  return (
    db.select({ id: orders.id }).from(orders).where(orderCondition).get() !==
    undefined
  );
};

export const createSeasonRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/", (c) => {
      const db = getDb();

      const seasonRows = db
        .select()
        .from(seasons)
        .orderBy(desc(seasons.isActive), desc(seasons.id))
        .all();

      const linkRows = db.select().from(seasonVariants).all();

      const variantsBySeason = new Map<number, number[]>();

      for (const link of linkRows) {
        const list = variantsBySeason.get(link.seasonId) ?? [];
        list.push(link.variantId);
        variantsBySeason.set(link.seasonId, list);
      }

      const result = seasonRows.map((season) => ({
        ...season,
        variantIds: variantsBySeason.get(season.id) ?? [],
      }));

      return c.json({ seasons: result });
    })
    .post("/", jsonValidator(createSeasonSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      try {
        const result = db.transaction(
          (tx) => {
            if (isPrefixOwnedByAnotherSeason(tx, body.orderPrefix)) {
              return {
                ok: false as const,
                status: 409 as const,
                error: "This order prefix was already used by another season",
              };
            }

            const existingCount =
              tx.select({ n: count() }).from(seasons).get()?.n ?? 0;

            const effectiveIsActive =
              existingCount === 0 ? true : body.isActive;

            if (effectiveIsActive) {
              tx.update(seasons).set({ isActive: false }).run();
            }

            const created = tx
              .insert(seasons)
              .values({
                name: body.name,
                orderPrefix: body.orderPrefix,
                startsOn: body.startsOn ?? null,
                endsOn: body.endsOn ?? null,
                isActive: effectiveIsActive,
              })
              .returning()
              .get();

            return { ok: true as const, season: created };
          },
          { behavior: "immediate" }
        );

        if (!result.ok) {
          return c.json({ error: result.error }, result.status);
        }

        return c.json({ season: { ...result.season, variantIds: [] } }, 201);
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            { error: "A season with this order prefix already exists" },
            409
          );
        }

        throw error;
      }
    })
    .patch("/:id", jsonValidator(updateSeasonSchema), (c) => {
      const db = getDb();
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid season id" }, 400);
      }

      const body = c.req.valid("json");

      try {
        const result = db.transaction(
          (tx) => {
            const existing = tx
              .select()
              .from(seasons)
              .where(eq(seasons.id, id))
              .get();

            if (existing === undefined) {
              return {
                ok: false as const,
                status: 404 as const,
                error: "Season not found",
              };
            }

            const nextStartsOn =
              body.startsOn === undefined ? existing.startsOn : body.startsOn;

            const nextEndsOn =
              body.endsOn === undefined ? existing.endsOn : body.endsOn;

            if (
              nextStartsOn !== null &&
              nextEndsOn !== null &&
              nextStartsOn > nextEndsOn
            ) {
              return {
                ok: false as const,
                status: 400 as const,
                error: "Start date must be on or before end date",
              };
            }

            const nextPrefix = body.orderPrefix ?? existing.orderPrefix;
            const prefixChanged = nextPrefix !== existing.orderPrefix;

            if (
              prefixChanged &&
              isPrefixOwnedByAnotherSeason(tx, nextPrefix, id)
            ) {
              return {
                ok: false as const,
                status: 409 as const,
                error: "This order prefix was already used by another season",
              };
            }

            if (body.isActive === false && existing.isActive) {
              return {
                ok: false as const,
                status: 409 as const,
                error:
                  "Exactly one season must be active. Activate another season instead.",
              };
            }

            if (prefixChanged) {
              recordPrefixChange(
                tx,
                id,
                existing.orderPrefix,
                existing.nextOrderSeq
              );
            }

            if (body.isActive === true) {
              tx.update(seasons)
                .set({ isActive: false })
                .where(ne(seasons.id, id))
                .run();
            }

            const updated = tx
              .update(seasons)
              .set({
                name: body.name ?? existing.name,
                orderPrefix: body.orderPrefix ?? existing.orderPrefix,
                startsOn: nextStartsOn,
                endsOn: nextEndsOn,
                isActive: body.isActive ?? existing.isActive,
              })
              .where(eq(seasons.id, id))
              .returning()
              .get();

            const variantIds = tx
              .select({ variantId: seasonVariants.variantId })
              .from(seasonVariants)
              .where(eq(seasonVariants.seasonId, id))
              .all()
              .map((row) => row.variantId);

            return {
              ok: true as const,
              season: { ...updated, variantIds },
            };
          },
          { behavior: "immediate" }
        );

        if (!result.ok) {
          return c.json({ error: result.error }, result.status);
        }

        return c.json({ season: result.season });
      } catch (error) {
        if (error instanceof Error && isUniqueConstraintError(error)) {
          return c.json(
            { error: "A season with this order prefix already exists" },
            409
          );
        }

        throw error;
      }
    })
    .put("/:id/variants", jsonValidator(setSeasonVariantsSchema), (c) => {
      const db = getDb();
      const id = parseId(c.req.param("id"));

      if (id === null) {
        return c.json({ error: "Invalid season id" }, 400);
      }

      const uniqueIds = [...new Set(c.req.valid("json").variantIds)];

      const result = db.transaction(
        (tx) => {
          const existing = tx
            .select({ id: seasons.id })
            .from(seasons)
            .where(eq(seasons.id, id))
            .get();

          if (existing === undefined) {
            return {
              ok: false as const,
              status: 404 as const,
              error: "Season not found",
            };
          }

          if (uniqueIds.length > 0) {
            const foundVariants = tx
              .select({ id: variants.id })
              .from(variants)
              .where(inArray(variants.id, uniqueIds))
              .all();

            if (foundVariants.length !== uniqueIds.length) {
              return {
                ok: false as const,
                status: 400 as const,
                error: "One or more selected variants do not exist",
              };
            }
          }

          tx.delete(seasonVariants)
            .where(eq(seasonVariants.seasonId, id))
            .run();

          for (const variantId of uniqueIds) {
            tx.insert(seasonVariants).values({ seasonId: id, variantId }).run();
          }

          return { ok: true as const, seasonId: id, variantIds: uniqueIds };
        },
        { behavior: "immediate" }
      );

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({
        seasonId: result.seasonId,
        variantIds: result.variantIds,
      });
    });
