import { Hono } from "hono";
import type { Context } from "hono";

import type { Db } from "../db/client";
import { parseId } from "../lib/http";
import { exportSeasonCsv } from "../services/export";
import type { CsvExportKind } from "../services/export";

const parseSeasonFilter = (
  raw: string | undefined
): { ok: true; seasonId: number | null } | { ok: false; error: string } => {
  const trimmed = raw?.trim() ?? "";

  if (trimmed.length === 0 || trimmed === "all") {
    return { ok: true, seasonId: null };
  }

  const parsed = parseId(trimmed);

  if (parsed === null) {
    return { ok: false, error: "Invalid seasonId parameter" };
  }

  return { ok: true, seasonId: parsed };
};

const sendCsvResponse = (
  c: Context,
  getDb: () => Db,
  kind: CsvExportKind
): Response => {
  const parsedSeason = parseSeasonFilter(c.req.query("seasonId"));

  if (!parsedSeason.ok) {
    return c.json({ error: parsedSeason.error }, 400);
  }

  const result = exportSeasonCsv(getDb(), kind, parsedSeason.seasonId);

  if (!result.ok) {
    return c.json({ error: result.error }, result.status);
  }

  return new Response(result.payload.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.payload.filename}"`,
      "Cache-Control": "no-store",
    },
  });
};

export const createExportRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/orders", (c) => sendCsvResponse(c, getDb, "orders"))
    .get("/order-lines", (c) => sendCsvResponse(c, getDb, "order-lines"))
    .get("/payments", (c) => sendCsvResponse(c, getDb, "payments"));
