import { serveStatic } from "@hono/bun";
import { Hono } from "hono";

import { createApp } from "./app";
import { openDatabase } from "./db/client";
import { seedMenu } from "./db/seed";

const WEB_ROOT = "./dist/web";

const { db } = openDatabase();

if (seedMenu(db)) {
  console.log("Seeded starter menu.");
}

const server = new Hono()
  .route("/", createApp(db))
  .use("*", serveStatic({ root: WEB_ROOT }))
  .get("*", serveStatic({ path: `${WEB_ROOT}/index.html` }));

const port = Number(Bun.env.PORT ?? 3000);

Bun.serve({ port, fetch: server.fetch });

console.log(`kek listening on http://localhost:${port}`);
