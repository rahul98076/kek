import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { isValidIsoDate } from "../../shared/menu";
import type { Db } from "../db/client";
import { getPrepSummary } from "../services/prep";

const optionalIsoDateParam = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .refine(
    (value) => value === undefined || isValidIsoDate(value),
    "Use a valid YYYY-MM-DD date"
  )
  .optional();

const prepQuerySchema = z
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

const prepQueryValidator = validator(
  "query",
  (value: { from?: string; to?: string }, c) => {
    const parsed = prepQuerySchema.safeParse(value);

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

export const createPrepRoutes = (getDb: () => Db) =>
  new Hono().get("/", prepQueryValidator, (c) => {
    const db = getDb();
    const query = c.req.valid("query");

    const result = getPrepSummary(db, {
      from: query.from,
      to: query.to,
    });

    if (!result.ok) {
      return c.json({ error: result.error }, result.status);
    }

    return c.json(result.data);
  });
