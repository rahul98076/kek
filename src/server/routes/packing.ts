import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { isValidIsoDate } from "../../shared/menu";
import type { Db } from "../db/client";
import { getPackingSummary } from "../services/packing";

const optionalIsoDateParam = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .refine(
    (value) => value === undefined || isValidIsoDate(value),
    "Use a valid YYYY-MM-DD date"
  )
  .optional();

const packingQuerySchema = z
  .object({
    from: optionalIsoDateParam,
    to: optionalIsoDateParam,
  })
  .refine(
    (data) =>
      data.from === undefined || data.to === undefined || data.from <= data.to,
    {
      message: "From date must be on or before to date",
      path: ["to"],
    }
  );

const packingQueryValidator = validator(
  "query",
  (value: { from?: string; to?: string }, c) => {
    const parsed = packingQuerySchema.safeParse(value);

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

export const createPackingRoutes = (getDb: () => Db) =>
  new Hono().get("/", packingQueryValidator, (c) => {
    const db = getDb();
    const query = c.req.valid("query");

    const result = getPackingSummary(db, {
      from: query.from,
      to: query.to,
    });

    if (!result.ok) {
      return c.json({ error: result.error }, result.status);
    }

    return c.json(result.data);
  });
