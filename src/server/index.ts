import { serveStatic } from "@hono/bun";
import { Hono } from "hono";

import { createApp } from "./app";
import { createDbManager } from "./db/manager";
import { seedMenu } from "./db/seed";
import { startBackupScheduler } from "./services/backups";

const WEB_ROOT = "./dist/web";
const STATIC_FILE_EXT_RE = /\/[^/]+\.[a-z0-9]+$/iu;

const dbManager = createDbManager();

if (seedMenu(dbManager.getDb())) {
  console.log("Seeded starter menu.");
}

startBackupScheduler(dbManager);

const isNonSpaPath = (pathname: string): boolean =>
  pathname === "/api" ||
  pathname.startsWith("/api/") ||
  pathname.startsWith("/assets/") ||
  pathname.startsWith("/icons/") ||
  pathname.startsWith("/.well-known/") ||
  STATIC_FILE_EXT_RE.test(pathname);

const applyStaticHeaders = (pathname: string, headers: Headers): void => {
  if (pathname.startsWith("/assets/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");

    return;
  }

  if (pathname === "/manifest.webmanifest") {
    headers.set("Content-Type", "application/manifest+json; charset=utf-8");
    headers.set("Cache-Control", "no-cache");

    return;
  }

  if (pathname.startsWith("/icons/") || pathname === "/favicon.svg") {
    headers.set("Cache-Control", "public, max-age=86400");

    return;
  }

  if (pathname === "/" || pathname === "/index.html") {
    headers.set("Cache-Control", "no-cache");
  }
};

const serveIndex = serveStatic({ path: `${WEB_ROOT}/index.html` });

const server = new Hono()
  .route("/", createApp(dbManager))
  .use("*", async (c, proceed) => {
    await proceed();

    if (c.res.status === 200) {
      applyStaticHeaders(c.req.path, c.res.headers);
    }
  })
  .use("*", serveStatic({ root: WEB_ROOT }))
  .get("*", async (c, proceed) => {
    const pathname = c.req.path;

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return c.json({ error: "Not found" }, 404);
    }

    if (isNonSpaPath(pathname)) {
      return c.text("Not found", 404);
    }

    const response = await serveIndex(c, proceed);

    if (response !== undefined) {
      response.headers.set("Cache-Control", "no-cache");

      return response;
    }

    return c.text("Not found", 404);
  });

const MAX_REQUEST_BODY_BYTES = 205 * 1024 * 1024;
const port = Number(Bun.env.PORT ?? 3000);

Bun.serve({
  port,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  fetch: server.fetch,
});

console.log(`kek listening on http://localhost:${port}`);
