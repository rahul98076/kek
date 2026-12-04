import { mkdirSync, unlinkSync } from "node:fs";
import path from "node:path";

import { Hono } from "hono";

import { restoreBackupByNameSchema } from "../../shared/backups";
import type { DbManager } from "../db/manager";
import { isCrossSiteBrowserRequest, jsonValidator } from "../lib/http";
import {
  createBackup,
  deleteBackupFile,
  listBackups,
  openBackupDownloadStream,
  resolveExistingRegularBackupPath,
  restoreFromFile,
} from "../services/backups";

const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

const safeUnlink = (filePath: string): void => {
  try {
    unlinkSync(filePath);
  } catch {
    // Ignore cleanup errors for already-removed temp files.
  }
};

export const createBackupRoutes = (dbManager: DbManager) =>
  new Hono()
    .get("/", (c) => {
      const backups = listBackups(dbManager.backupsDir);

      return c.json({ backups });
    })
    .get("/status", (c) =>
      c.json({
        state: dbManager.getState(),
        generation: dbManager.getGeneration(),
        lastRestore: dbManager.getLastRestore(),
      })
    )
    .post("/", async (c) => {
      if (isCrossSiteBrowserRequest(c.req.raw.headers)) {
        return c.json({ error: "Cross-site requests are not allowed" }, 403);
      }

      const result = await createBackup(dbManager, "manual");

      if (!result.ok) {
        return c.json(
          { code: "maintenance", error: result.error },
          result.status
        );
      }

      return c.json({ backup: result.backup }, 201);
    })
    .get("/:name/download", (c) => {
      const name = c.req.param("name");

      const opened = openBackupDownloadStream(dbManager.backupsDir, name);

      if (!opened.ok) {
        return c.json({ error: opened.error }, opened.status);
      }

      return new Response(opened.stream, {
        headers: {
          "Content-Type": "application/vnd.sqlite3",
          "Content-Length": String(opened.sizeBytes),
          "Content-Disposition": `attachment; filename="${name}"`,
          "Cache-Control": "no-store",
        },
      });
    })
    .delete("/:name", (c) => {
      if (isCrossSiteBrowserRequest(c.req.raw.headers)) {
        return c.json({ error: "Cross-site requests are not allowed" }, 403);
      }

      const name = c.req.param("name");
      const result = deleteBackupFile(dbManager.backupsDir, name);

      if (!result.ok) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ deleted: name });
    })
    .post("/restore", jsonValidator(restoreBackupByNameSchema), async (c) => {
      if (isCrossSiteBrowserRequest(c.req.raw.headers)) {
        return c.json({ error: "Cross-site requests are not allowed" }, 403);
      }

      const { name } = c.req.valid("json");

      const resolved = resolveExistingRegularBackupPath(
        dbManager.backupsDir,
        name
      );

      if (!resolved.ok) {
        return c.json({ error: resolved.error }, resolved.status);
      }

      const result = await restoreFromFile(dbManager, resolved.filePath, name);

      if (!result.ok) {
        if (result.code !== undefined) {
          return c.json(
            { code: result.code, error: result.error },
            result.status
          );
        }

        return c.json({ error: result.error }, result.status);
      }

      return c.json({
        restored: name,
        generation: result.generation,
        preRestoreBackup: result.preRestoreBackup,
      });
    })
    .post("/restore-upload", async (c) => {
      if (isCrossSiteBrowserRequest(c.req.raw.headers)) {
        return c.json({ error: "Cross-site requests are not allowed" }, 403);
      }

      const contentLengthHeader = c.req.header("content-length");

      if (contentLengthHeader !== undefined) {
        const declaredLength = Number(contentLengthHeader);

        if (
          Number.isFinite(declaredLength) &&
          declaredLength > MAX_UPLOAD_BYTES + 5 * 1024 * 1024
        ) {
          return c.json(
            { error: "Uploaded file exceeds the 200 MB size limit" },
            413
          );
        }
      }

      let formData: FormData;

      try {
        formData = await c.req.formData();
      } catch {
        return c.json({ error: "Expected multipart form data" }, 400);
      }

      const uploaded = formData.get("file");

      if (!(uploaded instanceof File)) {
        return c.json({ error: "Missing backup file upload" }, 400);
      }

      if (uploaded.size === 0) {
        return c.json({ error: "Uploaded file is empty" }, 400);
      }

      if (uploaded.size > MAX_UPLOAD_BYTES) {
        return c.json(
          { error: "Uploaded file exceeds the 200 MB size limit" },
          413
        );
      }

      mkdirSync(dbManager.backupsDir, { recursive: true });

      const tmpName = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db.tmp`;
      const uploadTmpPath = path.join(dbManager.backupsDir, tmpName);

      try {
        await Bun.write(uploadTmpPath, uploaded);

        const label =
          uploaded.name.trim().length > 0
            ? uploaded.name.trim()
            : "uploaded backup";

        const result = await restoreFromFile(dbManager, uploadTmpPath, label);

        if (!result.ok) {
          if (result.code !== undefined) {
            return c.json(
              { code: result.code, error: result.error },
              result.status
            );
          }

          return c.json({ error: result.error }, result.status);
        }

        return c.json({
          restored: label,
          generation: result.generation,
          preRestoreBackup: result.preRestoreBackup,
        });
      } finally {
        safeUnlink(uploadTmpPath);
      }
    });
