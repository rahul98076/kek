import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import {
  closeSync,
  constants as fsConstants,
  existsSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import path from "node:path";

import { getTableConfig } from "drizzle-orm/sqlite-core";
import { z } from "zod";

import {
  formatBackupFilename,
  isValidBackupFilename,
  msUntilNextKolkataTime,
  parseBackupFilename,
  selectBackupsToDelete,
} from "../../shared/backups";
import type { BackupKind } from "../../shared/backups";
import {
  getRollbackPath,
  MIGRATIONS_FOLDER,
  openDatabase,
  unlinkIfPresent,
} from "../db/client";
import type { SqliteDb } from "../db/client";
import type { DbManager } from "../db/manager";
import * as schema from "../db/schema";

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  sizeBytes: number;
  createdAt: number;
}

export interface BackupSchedulerHandle {
  stop: () => void;
}

export interface RestoreOptions {
  drainTimeoutMs?: number;
  afterCloseHook?: () => void;
}

export type CreateBackupResult =
  | { ok: true; backup: BackupInfo }
  | { ok: false; skipped: boolean; status: 503; error: string };

export type RestoreBackupResult =
  | {
      ok: true;
      generation: string;
      preRestoreBackup: BackupInfo;
    }
  | {
      ok: false;
      status: 400 | 404 | 500 | 503;
      code?: "maintenance";
      error: string;
    };

const SQLITE_MAGIC = Buffer.from("SQLite format 3\0", "ascii");
const MIN_SQLITE_FILE_BYTES = 100;
const COPY_CHUNK_BYTES = 1024 * 1024;
const STREAM_CHUNK_BYTES = 64 * 1024;
const DEFAULT_DRAIN_TIMEOUT_MS = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const APP_TABLES = [
  schema.seasons,
  schema.stockItems,
  schema.products,
  schema.variants,
  schema.variantComponents,
  schema.seasonVariants,
  schema.customers,
  schema.orders,
  schema.orderLines,
  schema.orderLineComponents,
  schema.payments,
  schema.stockMovements,
  schema.settings,
] as const;

const REQUIRED_SCHEMA_TABLES = APP_TABLES.map((table) => {
  const config = getTableConfig(table);

  return {
    name: config.name,
    columns: config.columns.map((column) => column.name),
  };
});

const journalSchema = z.object({
  entries: z.array(
    z.object({
      tag: z.string().min(1),
    })
  ),
});

const integrityRowSchema = z.array(
  z.object({
    integrity_check: z.string(),
  })
);

const tableRowSchema = z.array(
  z.object({
    name: z.string(),
  })
);

const tableInfoRowSchema = z.array(
  z.object({
    name: z.string(),
  })
);

const migrationHashRowSchema = z.array(
  z.object({
    hash: z.string(),
  })
);

let cachedMigrationHashes: ReadonlySet<string> | null = null;

const getKnownMigrationHashes = (): ReadonlySet<string> => {
  if (cachedMigrationHashes !== null) {
    return cachedMigrationHashes;
  }

  const journalPath = path.join(MIGRATIONS_FOLDER, "meta", "_journal.json");
  const rawJournal = readFileSync(journalPath, "utf-8");
  const parsed = journalSchema.parse(JSON.parse(rawJournal));
  const hashes = new Set<string>();

  for (const entry of parsed.entries) {
    const sqlPath = path.join(MIGRATIONS_FOLDER, `${entry.tag}.sql`);
    const sqlContent = readFileSync(sqlPath, "utf-8");
    const digest = createHash("sha256").update(sqlContent).digest("hex");
    hashes.add(digest);
  }

  cachedMigrationHashes = hashes;

  return hashes;
};

const safeUnlink = (filePath: string): void => {
  try {
    unlinkSync(filePath);
  } catch {
    // Ignore ENOENT or already-removed files during best-effort cleanup.
  }
};

const openRegularFileNoFollow = (filePath: string): number => {
  const fd = openSync(
    filePath,
    fsConstants.O_RDONLY + fsConstants.O_NOFOLLOW + fsConstants.O_NONBLOCK
  );

  try {
    const stats = fstatSync(fd);

    if (!stats.isFile()) {
      throw new Error("Path is not a regular file");
    }

    return fd;
  } catch (error) {
    closeSync(fd);
    throw error;
  }
};

const copyFileWithFsync = (sourcePath: string, destPath: string): void => {
  const srcFd = openRegularFileNoFollow(sourcePath);
  let destFd: number | null = null;

  try {
    destFd = openSync(destPath, "w");
    const buffer = Buffer.allocUnsafe(COPY_CHUNK_BYTES);
    let bytesRead = readSync(srcFd, buffer, 0, buffer.length, null);

    while (bytesRead > 0) {
      let written = 0;

      while (written < bytesRead) {
        written += writeSync(destFd, buffer, written, bytesRead - written);
      }

      bytesRead = readSync(srcFd, buffer, 0, buffer.length, null);
    }

    fsyncSync(destFd);
  } finally {
    closeSync(srcFd);

    if (destFd !== null) {
      closeSync(destFd);
    }
  }
};

const fsyncFilePath = (filePath: string): void => {
  const fd = openSync(filePath, "r+");

  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
};

const fsyncDirectory = (dirPath: string): void => {
  const fd = openSync(dirPath, fsConstants.O_RDONLY);

  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
};

const hasSqliteMagicHeader = (filePath: string): boolean => {
  const fd = openRegularFileNoFollow(filePath);

  try {
    const header = Buffer.alloc(SQLITE_MAGIC.length);
    const bytesRead = readSync(fd, header, 0, SQLITE_MAGIC.length, 0);

    return bytesRead === SQLITE_MAGIC.length && header.equals(SQLITE_MAGIC);
  } finally {
    closeSync(fd);
  }
};

const checkSqliteIntegrity = (sqlite: Database): boolean => {
  const rows = integrityRowSchema.safeParse(
    sqlite.query("PRAGMA integrity_check").all()
  );

  return (
    rows.success &&
    rows.data.length === 1 &&
    rows.data[0]?.integrity_check === "ok"
  );
};

const checkFileIntegrity = (filePath: string): boolean => {
  const ro = new Database(filePath, { readonly: true, strict: true });

  try {
    return checkSqliteIntegrity(ro);
  } finally {
    ro.close(true);
  }
};

const verifySchemaColumns = (
  sqlite: Database
): { ok: true } | { ok: false; error: string } => {
  for (const table of REQUIRED_SCHEMA_TABLES) {
    const info = tableInfoRowSchema.safeParse(
      sqlite.query(`PRAGMA table_info("${table.name}")`).all()
    );

    if (!info.success) {
      return {
        ok: false,
        error: `Unable to inspect columns for table ${table.name}`,
      };
    }

    const existingCols = new Set(info.data.map((col) => col.name));

    for (const col of table.columns) {
      if (!existingCols.has(col)) {
        return {
          ok: false,
          error: `Backup schema is missing required column ${table.name}.${col}`,
        };
      }
    }
  }

  return { ok: true };
};

export const resolveBackupPath = (
  backupsDir: string,
  name: string
): string | null => {
  if (!isValidBackupFilename(name)) {
    return null;
  }

  const baseDir = path.resolve(backupsDir);
  const fullPath = path.resolve(baseDir, name);

  if (path.dirname(fullPath) !== baseDir) {
    return null;
  }

  return fullPath;
};

/**
 * Resolves an existing backup path and rejects symlinks or paths escaping `backupsDir`.
 */
export const resolveExistingRegularBackupPath = (
  backupsDir: string,
  name: string
):
  | { ok: true; filePath: string }
  | { ok: false; status: 400 | 404; error: string } => {
  const fullPath = resolveBackupPath(backupsDir, name);

  if (fullPath === null) {
    return { ok: false, status: 400, error: "Invalid backup filename" };
  }

  if (!existsSync(fullPath)) {
    return { ok: false, status: 404, error: "Backup not found" };
  }

  try {
    const lstat = lstatSync(fullPath);

    if (!lstat.isFile()) {
      return {
        ok: false,
        status: 400,
        error: "Backup path is not a regular file",
      };
    }

    const realBase = realpathSync(backupsDir);
    const realFile = realpathSync(fullPath);

    if (path.dirname(realFile) !== realBase) {
      return { ok: false, status: 400, error: "Invalid backup path" };
    }

    return { ok: true, filePath: realFile };
  } catch {
    return { ok: false, status: 404, error: "Backup not found" };
  }
};

/**
 * Opens an existing backup file once with O_NOFOLLOW, verifies it is a regular
 * file, and returns a Web ReadableStream backed by that descriptor.
 */
export const openBackupDownloadStream = (
  backupsDir: string,
  name: string
):
  | { ok: true; stream: ReadableStream<Uint8Array>; sizeBytes: number }
  | { ok: false; status: 400 | 404; error: string } => {
  const fullPath = resolveBackupPath(backupsDir, name);

  if (fullPath === null) {
    return { ok: false, status: 400, error: "Invalid backup filename" };
  }

  if (!existsSync(fullPath)) {
    return { ok: false, status: 404, error: "Backup not found" };
  }

  let fd: number;

  try {
    fd = openRegularFileNoFollow(fullPath);
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Backup path is not a regular file",
    };
  }

  const sizeBytes = fstatSync(fd).size;
  let closed = false;

  const closeOnce = (): void => {
    if (!closed) {
      closed = true;
      closeSync(fd);
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = Buffer.allocUnsafe(STREAM_CHUNK_BYTES);

      try {
        const bytesRead = readSync(fd, chunk, 0, chunk.length, null);

        if (bytesRead === 0) {
          closeOnce();
          controller.close();

          return;
        }

        controller.enqueue(new Uint8Array(chunk.subarray(0, bytesRead)));
      } catch (error) {
        closeOnce();
        controller.error(error);
      }
    },
    cancel() {
      closeOnce();
    },
  });

  return { ok: true, stream, sizeBytes };
};

export const listBackups = (backupsDir: string): BackupInfo[] => {
  if (!existsSync(backupsDir)) {
    return [];
  }

  const entries = readdirSync(backupsDir);
  const results: BackupInfo[] = [];

  for (const entry of entries) {
    const parsed = parseBackupFilename(entry);

    if (parsed === null) {
      continue;
    }

    const fullPath = path.join(backupsDir, entry);

    try {
      // Use lstatSync so symlinks in the backup directory are never listed.
      const stats = lstatSync(fullPath);

      if (!stats.isFile()) {
        continue;
      }

      results.push({
        name: parsed.name,
        kind: parsed.kind,
        sizeBytes: stats.size,
        createdAt: parsed.timestampMs,
      });
    } catch {
      // Ignore files removed concurrently between readdir and lstat.
    }
  }

  return results.toSorted((a, b) => {
    if (b.createdAt !== a.createdAt) {
      return b.createdAt - a.createdAt;
    }

    return b.name.localeCompare(a.name);
  });
};

export const deleteBackupFile = (
  backupsDir: string,
  name: string
): { ok: true } | { ok: false; status: 400 | 404; error: string } => {
  const resolved = resolveExistingRegularBackupPath(backupsDir, name);

  if (!resolved.ok) {
    return resolved;
  }

  unlinkSync(resolved.filePath);

  return { ok: true };
};

export const validateBackupFile = (
  filePath: string
): { ok: true } | { ok: false; error: string } => {
  if (!existsSync(filePath)) {
    return { ok: false, error: "Backup file not found" };
  }

  let sizeBytes = 0;

  try {
    const stats = lstatSync(filePath);

    if (!stats.isFile()) {
      return { ok: false, error: "Backup path is not a regular file" };
    }

    sizeBytes = stats.size;
  } catch {
    return { ok: false, error: "Unable to read backup file" };
  }

  if (sizeBytes < MIN_SQLITE_FILE_BYTES) {
    return { ok: false, error: "File is not a valid SQLite database" };
  }

  if (!hasSqliteMagicHeader(filePath)) {
    return { ok: false, error: "File is not a valid SQLite database" };
  }

  let ro: Database | null = null;

  try {
    ro = new Database(filePath, { readonly: true, strict: true });

    if (!checkSqliteIntegrity(ro)) {
      return { ok: false, error: "Backup failed SQLite integrity check" };
    }

    const tablesResult = tableRowSchema.safeParse(
      ro.query("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    );

    if (!tablesResult.success) {
      return { ok: false, error: "Unable to inspect backup tables" };
    }

    const tableNames = new Set(tablesResult.data.map((row) => row.name));

    if (!tableNames.has("__drizzle_migrations")) {
      return {
        ok: false,
        error: "File is not a kek database (missing migrations table)",
      };
    }

    for (const table of REQUIRED_SCHEMA_TABLES) {
      if (!tableNames.has(table.name)) {
        return {
          ok: false,
          error: `File is not a kek database (missing table ${table.name})`,
        };
      }
    }

    const appliedResult = migrationHashRowSchema.safeParse(
      ro.query("SELECT hash FROM __drizzle_migrations").all()
    );

    if (!appliedResult.success || appliedResult.data.length === 0) {
      return {
        ok: false,
        error: "Backup has no recorded database migrations",
      };
    }

    const knownHashes = getKnownMigrationHashes();

    for (const row of appliedResult.data) {
      if (!knownHashes.has(row.hash)) {
        return {
          ok: false,
          error:
            "Backup was created by a newer or incompatible version of kek and cannot be restored here",
        };
      }
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "File could not be opened as a SQLite database",
    };
  } finally {
    if (ro !== null) {
      ro.close(true);
    }
  }
};

/**
 * Copies the validated source into `swapTmpPath` in the DB directory,
 * runs pending migrations on that staged copy, checks integrity, foreign keys,
 * and every required table/column from the Drizzle schema, checkpoints WAL,
 * closes cleanly in `finally`, and fsyncs — all BEFORE closing the live DB.
 */
const stageAndVerifyCandidate = (
  sourcePath: string,
  swapTmpPath: string
): { ok: true } | { ok: false; error: string } => {
  let stagedSqlite: SqliteDb | null = null;
  let succeeded = false;

  try {
    copyFileWithFsync(sourcePath, swapTmpPath);

    // Validate the private staged copy BEFORE running migrations so a
    // concurrent truncation or swap of sourcePath can never initialize an empty DB.
    const stagedValidation = validateBackupFile(swapTmpPath);

    if (!stagedValidation.ok) {
      return stagedValidation;
    }

    const opened = openDatabase(swapTmpPath);
    stagedSqlite = opened.sqlite;

    if (!checkSqliteIntegrity(stagedSqlite)) {
      return {
        ok: false,
        error: "Staged backup failed SQLite integrity check",
      };
    }

    const fkErrors = stagedSqlite.query("PRAGMA foreign_key_check").all();

    if (fkErrors.length > 0) {
      return {
        ok: false,
        error: "Backup contains foreign key constraint violations",
      };
    }

    const schemaCheck = verifySchemaColumns(stagedSqlite);

    if (!schemaCheck.ok) {
      return schemaCheck;
    }

    stagedSqlite.run("PRAGMA wal_checkpoint(TRUNCATE)");
    stagedSqlite.close(true);
    stagedSqlite = null;

    unlinkIfPresent(`${swapTmpPath}-wal`);
    unlinkIfPresent(`${swapTmpPath}-shm`);
    fsyncFilePath(swapTmpPath);
    succeeded = true;

    return { ok: true };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to prepare backup for restore";

    return { ok: false, error: message };
  } finally {
    if (stagedSqlite !== null) {
      try {
        stagedSqlite.close(true);
      } catch {
        // Ignore close error while unwinding failed staging.
      }

      stagedSqlite = null;
    }

    if (!succeeded) {
      safeUnlink(swapTmpPath);
      safeUnlink(`${swapTmpPath}-wal`);
      safeUnlink(`${swapTmpPath}-shm`);
    }
  }
};

const runVacuumBackup = (
  sqlite: SqliteDb,
  backupsDir: string,
  kind: BackupKind
): BackupInfo => {
  mkdirSync(backupsDir, { recursive: true });

  const existingNames = new Set(readdirSync(backupsDir));
  const now = new Date();
  const name = formatBackupFilename(kind, now, existingNames);
  const finalPath = path.join(backupsDir, name);
  const tmpPath = `${finalPath}.tmp`;

  try {
    sqlite.query("VACUUM INTO ?").run(tmpPath);

    if (!checkFileIntegrity(tmpPath)) {
      throw new Error("Backup failed PRAGMA integrity_check");
    }

    renameSync(tmpPath, finalPath);

    const parsed = parseBackupFilename(name);
    const stats = statSync(finalPath);

    return {
      name,
      kind,
      sizeBytes: stats.size,
      createdAt: parsed?.timestampMs ?? now.getTime(),
    };
  } catch (error) {
    safeUnlink(tmpPath);
    throw error;
  }
};

export const applyRetentionInDir = (backupsDir: string): string[] => {
  const existing = listBackups(backupsDir);
  const entries = [];

  for (const item of existing) {
    const parsed = parseBackupFilename(item.name);

    if (parsed !== null) {
      entries.push(parsed);
    }
  }

  const toDelete = selectBackupsToDelete(entries);

  for (const name of toDelete) {
    const resolved = resolveExistingRegularBackupPath(backupsDir, name);

    if (resolved.ok) {
      safeUnlink(resolved.filePath);
    }
  }

  return toDelete;
};

export const createBackup = async (
  manager: DbManager,
  kind: BackupKind
): Promise<CreateBackupResult> => {
  const skipIfBusy = kind === "auto";
  const release = await manager.tryAcquireBackupLock(skipIfBusy);

  if (release === null) {
    return {
      ok: false,
      skipped: true,
      status: 503,
      error: "Another backup or restore is currently in progress",
    };
  }

  try {
    const backup = runVacuumBackup(
      manager.getSqlite(),
      manager.backupsDir,
      kind
    );

    manager.getSqlite().run("PRAGMA wal_checkpoint(TRUNCATE)");

    if (kind === "auto") {
      applyRetentionInDir(manager.backupsDir);
    }

    return { ok: true, backup };
  } finally {
    release();
  }
};

export const restoreFromFile = async (
  manager: DbManager,
  sourcePath: string,
  sourceLabel: string,
  options?: RestoreOptions
): Promise<RestoreBackupResult> => {
  const drainTimeoutMs = options?.drainTimeoutMs ?? DEFAULT_DRAIN_TIMEOUT_MS;

  const initialCheck = validateBackupFile(sourcePath);

  if (!initialCheck.ok) {
    return { ok: false, status: 400, error: initialCheck.error };
  }

  const release = await manager.acquireRestoreLock();

  if (release === null) {
    return {
      ok: false,
      status: 503,
      code: "maintenance",
      error: "Another restore is already in progress",
    };
  }

  const dbDir = path.dirname(manager.dbPath);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const swapTmpPath = `${manager.dbPath}.restore-${stamp}.tmp`;
  const rollbackPath = getRollbackPath(manager.dbPath);

  try {
    const recheck = validateBackupFile(sourcePath);

    if (!recheck.ok) {
      return { ok: false, status: 400, error: recheck.error };
    }

    // Stage, migrate, and validate the candidate copy BEFORE entering maintenance or closing the live DB.
    const staged = stageAndVerifyCandidate(sourcePath, swapTmpPath);

    if (!staged.ok) {
      return { ok: false, status: 400, error: staged.error };
    }

    // Step 1 & 2 (DESIGN.md 9.4): enter maintenance mode.
    manager.setState("restoring");

    // Step 3: wait for in-flight API requests to finish (up to 10 s).
    const drained = await manager.waitForDrain(drainTimeoutMs);

    if (!drained) {
      const error =
        "Restore cancelled: timed out waiting for active requests to finish";

      manager.setLastRestore({
        at: Date.now(),
        source: sourceLabel,
        ok: false,
        error,
      });

      return { ok: false, status: 503, error };
    }

    // Step 4: truncate WAL before taking pre-restore backup.
    manager.getSqlite().run("PRAGMA wal_checkpoint(TRUNCATE)");

    // Step 5a: create integrity-checked pre-restore backup via VACUUM INTO.
    const preRestoreBackup = runVacuumBackup(
      manager.getSqlite(),
      manager.backupsDir,
      "pre-restore"
    );

    // Step 5b: force-close the live handle before touching DB/WAL/SHM files.
    manager.close();

    let movedAside = false;

    try {
      // Remove stale rollback file if any, atomically move live DB aside, and sync directory.
      unlinkIfPresent(rollbackPath);
      renameSync(manager.dbPath, rollbackPath);
      movedAside = true;
      fsyncDirectory(dbDir);

      // Mandatory sidecar cleanup (abort on errors other than ENOENT).
      unlinkIfPresent(`${manager.dbPath}-wal`);
      unlinkIfPresent(`${manager.dbPath}-shm`);

      if (options?.afterCloseHook !== undefined) {
        options.afterCloseHook();
      }

      // Atomically publish the pre-staged, pre-fsynced, pre-migrated candidate and sync directory.
      renameSync(swapTmpPath, manager.dbPath);
      fsyncDirectory(dbDir);

      // Step 6: reopen with standard connection settings, run migrations, bump generation.
      manager.reopen();
      const generation = manager.bumpGeneration();

      // Only remove rollback copy after reopen + migrations + directory sync succeed.
      safeUnlink(rollbackPath);

      manager.setLastRestore({
        at: Date.now(),
        source: sourceLabel,
        ok: true,
        error: null,
      });

      return {
        ok: true,
        generation,
        preRestoreBackup,
      };
    } catch (error) {
      safeUnlink(swapTmpPath);
      safeUnlink(`${swapTmpPath}-wal`);
      safeUnlink(`${swapTmpPath}-shm`);

      const restoreMessage =
        error instanceof Error ? error.message : "Unexpected restore error";

      try {
        // Mandatory sidecar cleanup before reopening original DB.
        unlinkIfPresent(`${manager.dbPath}-wal`);
        unlinkIfPresent(`${manager.dbPath}-shm`);

        if (movedAside && existsSync(rollbackPath)) {
          unlinkIfPresent(manager.dbPath);
          renameSync(rollbackPath, manager.dbPath);
          fsyncDirectory(dbDir);
        }

        manager.reopen();
      } catch (rollbackError) {
        const rollbackMessage =
          rollbackError instanceof Error
            ? rollbackError.message
            : "Unknown rollback error";

        const fatalError = `Restore failed (${restoreMessage}) and automatic rollback also failed (${rollbackMessage}). Manual recovery required.`;

        manager.setLastRestore({
          at: Date.now(),
          source: sourceLabel,
          ok: false,
          error: fatalError,
        });

        return { ok: false, status: 500, error: fatalError };
      }

      manager.setLastRestore({
        at: Date.now(),
        source: sourceLabel,
        ok: false,
        error: restoreMessage,
      });

      return {
        ok: false,
        status: 500,
        error: `Restore failed and original database was kept: ${restoreMessage}`,
      };
    }
  } finally {
    safeUnlink(swapTmpPath);
    safeUnlink(`${swapTmpPath}-wal`);
    safeUnlink(`${swapTmpPath}-shm`);

    // Step 7: only advertise ready if the database handle is open and healthy.
    if (manager.isOpen()) {
      manager.setState("ready");
    }

    release();
  }
};

export const runStartupBackupIfNeeded = async (
  manager: DbManager
): Promise<BackupInfo | null> => {
  const [newest] = listBackups(manager.backupsDir);

  if (newest !== undefined && Date.now() - newest.createdAt <= DAY_MS) {
    return null;
  }

  const result = await createBackup(manager, "auto");

  return result.ok ? result.backup : null;
};

export const startBackupScheduler = (
  manager: DbManager
): BackupSchedulerHandle => {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const runStartupCheck = async (): Promise<void> => {
    try {
      await runStartupBackupIfNeeded(manager);
    } catch (error) {
      console.error("Startup backup failed:", error);
    }
  };

  const runScheduledTick = async (): Promise<void> => {
    try {
      await createBackup(manager, "auto");
    } catch (error) {
      console.error("Scheduled backup failed:", error);
    } finally {
      scheduleNext();
    }
  };

  const scheduleNext = (): void => {
    if (stopped) {
      return;
    }

    const delayMs = msUntilNextKolkataTime(new Date(), 3, 0);

    timer = setTimeout(() => {
      timer = null;

      if (stopped) {
        return;
      }

      void runScheduledTick();
    }, delayMs);
  };

  void runStartupCheck();
  scheduleNext();

  return {
    stop: () => {
      stopped = true;

      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
};
