import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

import type { DbManager } from "./db/manager";
import { createBackupRoutes } from "./routes/backups";
import { createCustomerRoutes } from "./routes/customers";
import { createExportRoutes } from "./routes/exports";
import { createProductRoutes, createVariantRoutes } from "./routes/menu";
import { createOrderRoutes } from "./routes/orders";
import { createPackingRoutes } from "./routes/packing";
import { createPrepRoutes } from "./routes/prep";
import { createReportsRoutes } from "./routes/reports";
import { createSeasonRoutes } from "./routes/seasons";
import { createSettingsRoutes } from "./routes/settings";
import { createStockRoutes } from "./routes/stock";
import { createStockItemRoutes } from "./routes/stock-items";

export interface BuildInfo {
  buildId: string;
  latestVersion: string | null;
}

const DEFAULT_BUILD_INFO: BuildInfo = {
  buildId: "dev",
  latestVersion: null,
};

const MAINTENANCE_EXEMPT_PATHS = new Set([
  "/api/health",
  "/api/backups/status",
  "/api/version",
]);

const RESTORE_TRIGGER_PATHS = new Set([
  "/api/backups/restore",
  "/api/backups/restore-upload",
]);

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

const normalizePath = (rawPath: string): string =>
  rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;

export const createApp = (
  dbManager: DbManager,
  buildInfo: BuildInfo = DEFAULT_BUILD_INFO
) => {
  const getDb = () => dbManager.getDb();

  return new Hono()
    .basePath("/api")
    .onError((caught, c) => {
      c.header("X-DB-Generation", dbManager.getGeneration());

      if (caught instanceof HTTPException) {
        return c.json({ error: caught.message }, caught.status);
      }

      return c.json({ error: "Internal server error" }, 500);
    })
    .use("*", async (c, proceed) => {
      const reqPath = normalizePath(c.req.path);
      const isExempt = MAINTENANCE_EXEMPT_PATHS.has(reqPath);

      if (dbManager.getState() === "restoring" && !isExempt) {
        c.header("X-DB-Generation", dbManager.getGeneration());

        return c.json({ code: "maintenance", error: "Restoring backup" }, 503);
      }

      const expectedGeneration = c.req.header("x-expected-db-generation");

      if (
        expectedGeneration !== undefined &&
        MUTATING_METHODS.has(c.req.method) &&
        !reqPath.startsWith("/api/backups") &&
        expectedGeneration !== dbManager.getGeneration()
      ) {
        c.header("X-DB-Generation", dbManager.getGeneration());

        return c.json(
          {
            code: "generation_mismatch",
            error: "Database was restored. Reloading latest data.",
          },
          409
        );
      }

      const trackInFlight = !isExempt && !RESTORE_TRIGGER_PATHS.has(reqPath);

      if (trackInFlight) {
        dbManager.beginRequest();
      }

      try {
        await proceed();
      } finally {
        if (trackInFlight) {
          dbManager.endRequest();
        }
      }

      c.res.headers.set("X-DB-Generation", dbManager.getGeneration());

      return c.res;
    })
    .get("/health", (c) => c.json({ ok: true }))
    .get("/version", (c) => {
      c.header("Cache-Control", "no-store");

      return c.json(buildInfo);
    })
    .route("/stock-items", createStockItemRoutes(getDb))
    .route("/stock", createStockRoutes(getDb))
    .route("/products", createProductRoutes(getDb))
    .route("/variants", createVariantRoutes(getDb))
    .route("/seasons", createSeasonRoutes(getDb))
    .route("/customers", createCustomerRoutes(getDb))
    .route("/orders", createOrderRoutes(getDb))
    .route("/packing", createPackingRoutes(getDb))
    .route("/prep", createPrepRoutes(getDb))
    .route("/reports", createReportsRoutes(getDb))
    .route("/backups", createBackupRoutes(dbManager))
    .route("/exports", createExportRoutes(getDb))
    .route("/settings", createSettingsRoutes(getDb));
};

export type AppType = ReturnType<typeof createApp>;
