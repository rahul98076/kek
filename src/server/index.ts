import { readFileSync } from "node:fs";

import { serveStatic } from "@hono/bun";
import { Hono } from "hono";
import { z } from "zod";

import { createApp } from "./app";
import type { BuildInfo } from "./app";
import { createDbManager } from "./db/manager";
import { seedMenu } from "./db/seed";
import { startBackupScheduler } from "./services/backups";

const WEB_ROOT = "./dist/web";
const STATIC_FILE_EXT_RE = /\/[^/]+\.[a-z0-9]+$/iu;

const buildInfoSchema = z.object({
  buildId: z.string().min(1),
  latestVersion: z.string().min(1).nullable(),
});

const readBuildInfo = (webRoot: string): BuildInfo => {
  try {
    const raw = readFileSync(`${webRoot}/build.json`, "utf-8");
    const parsed = buildInfoSchema.safeParse(JSON.parse(raw));

    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Development runs without a production web bundle fall back to dev mode.
  }

  return { buildId: "dev", latestVersion: null };
};

const buildInfo = readBuildInfo(WEB_ROOT);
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

  if (
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname === "/build.json"
  ) {
    headers.set("Cache-Control", "no-cache");
  }
};

const serveIndex = serveStatic({ path: `${WEB_ROOT}/index.html` });

const server = new Hono()
  .route("/", createApp(dbManager, buildInfo))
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
