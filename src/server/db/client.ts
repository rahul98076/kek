import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";

import * as schema from "./schema";

const MIGRATIONS_FOLDER = path.join(import.meta.dir, "../../../drizzle");

export const DB_PATH = Bun.env.KEK_DB_PATH ?? "./data/kek.db";

export const openDatabase = (dbPath: string = DB_PATH) => {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath, { create: true, strict: true });
  // See DESIGN.md 9.4 for why each setting is needed.
  sqlite.run("PRAGMA journal_mode = WAL");
  sqlite.run("PRAGMA busy_timeout = 5000");
  sqlite.run("PRAGMA foreign_keys = ON");
  sqlite.run("PRAGMA synchronous = FULL");
  const db = drizzle({ client: sqlite, schema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  return { sqlite, db };
};

export type Db = ReturnType<typeof openDatabase>["db"];
