import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

import type { Db } from "./db/client";
import { createCustomerRoutes } from "./routes/customers";
import { createProductRoutes, createVariantRoutes } from "./routes/menu";
import { createOrderRoutes } from "./routes/orders";
import { createPrepRoutes } from "./routes/prep";
import { createSeasonRoutes } from "./routes/seasons";
import { createStockRoutes } from "./routes/stock";
import { createStockItemRoutes } from "./routes/stock-items";

export const createApp = (db: Db) =>
  new Hono()
    .basePath("/api")
    .onError((caught, c) => {
      if (caught instanceof HTTPException) {
        return c.json({ error: caught.message }, caught.status);
      }

      return c.json({ error: "Internal server error" }, 500);
    })
    .get("/health", (c) => c.json({ ok: true }))
    .route("/stock-items", createStockItemRoutes(db))
    .route("/stock", createStockRoutes(db))
    .route("/products", createProductRoutes(db))
    .route("/variants", createVariantRoutes(db))
    .route("/seasons", createSeasonRoutes(db))
    .route("/customers", createCustomerRoutes(db))
    .route("/orders", createOrderRoutes(db))
    .route("/prep", createPrepRoutes(db));

export type AppType = ReturnType<typeof createApp>;
