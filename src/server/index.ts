import { serveStatic } from "@hono/bun";
import { Hono } from "hono";

import { createApp } from "./app";
import { createDbManager } from "./db/manager";
import { seedMenu } from "./db/seed";
import { startBackupScheduler } from "./services/backups";

const WEB_ROOT = "./dist/web";

const dbManager = createDbManager();

if (seedMenu(dbManager.getDb())) {
  console.log("Seeded starter menu.");
}

startBackupScheduler(dbManager);

const server = new Hono()
  .route("/", createApp(dbManager))
  .use("*", serveStatic({ root: WEB_ROOT }))
  .get("*", serveStatic({ path: `${WEB_ROOT}/index.html` }));

const MAX_REQUEST_BODY_BYTES = 205 * 1024 * 1024;
const port = Number(Bun.env.PORT ?? 3000);

Bun.serve({
  port,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  fetch: server.fetch,
});

console.log(`kek listening on http://localhost:${port}`);
