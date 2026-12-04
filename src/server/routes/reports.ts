import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { isValidIsoDate } from "../../shared/menu";
import type { Db } from "../db/client";
import { getReportsSummary } from "../services/reports";

const POSITIVE_INT_RE = /^[1-9]\d*$/u;

const optionalIsoDateParam = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .refine(
    (value) => value === undefined || isValidIsoDate(value),
    "Use a valid YYYY-MM-DD date"
  )
  .optional();

const optionalSeasonIdParam = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .refine(
    (value) =>
      value === undefined ||
      value === "all" ||
      (POSITIVE_INT_RE.test(value) && Number.isSafeInteger(Number(value))),
    "Invalid seasonId filter"
  )
  .optional();

const parseValidatedSeasonId = (
  value: string | undefined
): number | "all" | undefined => {
  if (value === undefined) {
    return undefined;
  }

  return value === "all" ? "all" : Number(value);
};

const reportsQuerySchema = z
  .object({
    seasonId: optionalSeasonIdParam,
    dueFrom: optionalIsoDateParam,
    dueTo: optionalIsoDateParam,
  })
  .refine(
    (data) =>
      data.dueFrom === undefined ||
      data.dueTo === undefined ||
      data.dueFrom <= data.dueTo,
    {
      message: "From date must be on or before to date",
      path: ["dueTo"],
    }
  );

const reportsQueryValidator = validator(
  "query",
  (value: { seasonId?: string; dueFrom?: string; dueTo?: string }, c) => {
    const parsed = reportsQuerySchema.safeParse(value);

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

export const createReportsRoutes = (getDb: () => Db) =>
  new Hono().get("/", reportsQueryValidator, (c) => {
    const db = getDb();
    const query = c.req.valid("query");

    const result = getReportsSummary(db, {
      seasonId: parseValidatedSeasonId(query.seasonId),
      dueFrom: query.dueFrom,
      dueTo: query.dueTo,
    });

    if (!result.ok) {
      return c.json({ error: result.error }, result.status);
    }

    return c.json(result.data);
  });
