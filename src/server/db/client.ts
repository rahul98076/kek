import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";

import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { z } from "zod";

import * as schema from "./schema";

export const MIGRATIONS_FOLDER = path.join(import.meta.dir, "../../../drizzle");

export const DB_PATH = Bun.env.KEK_DB_PATH ?? "./data/kek.db";

const fsErrorSchema = z.object({
  code: z.string().optional(),
});

export const getRollbackPath = (dbPath: string): string =>
  `${dbPath}.restore-rollback`;

export const unlinkIfPresent = (filePath: string): void => {
  try {
    unlinkSync(filePath);
  } catch (error) {
    const parsed = fsErrorSchema.safeParse(error);

    if (!parsed.success || parsed.data.code !== "ENOENT") {
      throw error;
    }
  }
};

/**
 * If a previous restore was interrupted after moving the live DB aside,
 * recover the rollback file before opening with `create: true` so the
 * server never boots into an empty database.
 */
export const recoverInterruptedRestore = (dbPath: string): boolean => {
  const rollbackPath = getRollbackPath(dbPath);

  if (!existsSync(dbPath) && existsSync(rollbackPath)) {
    unlinkIfPresent(`${dbPath}-wal`);
    unlinkIfPresent(`${dbPath}-shm`);
    renameSync(rollbackPath, dbPath);

    return true;
  }

  return false;
};

export const openDatabase = (dbPath: string = DB_PATH) => {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  recoverInterruptedRestore(dbPath);

  const sqlite = new Database(dbPath, { create: true, strict: true });

  try {
    // See DESIGN.md 9.4 for why each setting is needed.
    sqlite.run("PRAGMA journal_mode = WAL");
    sqlite.run("PRAGMA busy_timeout = 5000");
    sqlite.run("PRAGMA foreign_keys = ON");
    sqlite.run("PRAGMA synchronous = FULL");
    const db = drizzle({ client: sqlite, schema });
    migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    return { sqlite, db };
  } catch (error) {
    sqlite.close(true);
    throw error;
  }
};

export type Db = ReturnType<typeof openDatabase>["db"];

export type SqliteDb = ReturnType<typeof openDatabase>["sqlite"];
