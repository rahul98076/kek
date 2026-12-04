import { Hono } from "hono";

export const createApp = () =>
  new Hono().basePath("/api").get("/health", (c) => c.json({ ok: true }));

export type AppType = ReturnType<typeof createApp>;
