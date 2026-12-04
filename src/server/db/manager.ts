import { randomUUID } from "node:crypto";
import path from "node:path";

import { DB_PATH, openDatabase } from "./client";
import type { Db, SqliteDb } from "./client";

export type ServerMaintenanceState = "ready" | "restoring";

export interface RestoreResult {
  at: number;
  source: string;
  ok: boolean;
  error: string | null;
}

export interface DbManager {
  readonly dbPath: string;
  readonly backupsDir: string;
  isOpen: () => boolean;
  getDb: () => Db;
  getSqlite: () => SqliteDb;
  getGeneration: () => string;
  getState: () => ServerMaintenanceState;
  getInFlightCount: () => number;
  getLastRestore: () => RestoreResult | null;
  setLastRestore: (result: RestoreResult) => void;
  setState: (state: ServerMaintenanceState) => void;
  bumpGeneration: () => string;
  beginRequest: () => void;
  endRequest: () => void;
  waitForDrain: (timeoutMs: number) => Promise<boolean>;
  tryAcquireBackupLock: (skipIfBusy: boolean) => Promise<(() => void) | null>;
  acquireRestoreLock: () => Promise<(() => void) | null>;
  close: () => void;
  reopen: () => void;
}

type ActiveMaintenanceOp = "none" | "backup" | "restore";

export const createDbManager = (dbPath: string = DB_PATH): DbManager => {
  const resolvedDbPath = path.resolve(dbPath);
  const backupsDir = path.join(path.dirname(resolvedDbPath), "backups");

  const bootId = randomUUID().slice(0, 8);

  let handle: { sqlite: SqliteDb; db: Db } | null =
    openDatabase(resolvedDbPath);

  let generationSeq = 0;
  let state: ServerMaintenanceState = "ready";
  let inFlightRequests = 0;
  let lastRestore: RestoreResult | null = null;
  let activeOp: ActiveMaintenanceOp = "none";
  let restoreQueued = false;
  let activeOpDeferred: PromiseWithResolvers<null> | null = null;

  const drainWaiters = new Set<() => void>();

  const startOp = (op: "backup" | "restore"): (() => void) => {
    activeOp = op;
    const deferred = Promise.withResolvers<null>();
    activeOpDeferred = deferred;
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      activeOp = "none";
      activeOpDeferred = null;
      deferred.resolve(null);
    };
  };

  const waitUntilLockFree = async (): Promise<void> => {
    const current = activeOpDeferred;

    if (current === null) {
      return;
    }

    await current.promise;
    await waitUntilLockFree();
  };

  const isRestoringOrQueued = (): boolean =>
    state === "restoring" || activeOp === "restore" || restoreQueued;

  const isLockFree = (): boolean => activeOp === "none";

  const getHandle = (): { sqlite: SqliteDb; db: Db } => {
    if (handle === null) {
      throw new Error("Database is closed for maintenance");
    }

    return handle;
  };

  return {
    dbPath: resolvedDbPath,
    backupsDir,
    isOpen: () => handle !== null,
    getDb: () => getHandle().db,
    getSqlite: () => getHandle().sqlite,
    getGeneration: () => `${bootId}:${generationSeq}`,
    getState: () => state,
    getInFlightCount: () => inFlightRequests,
    getLastRestore: () => lastRestore,
    setLastRestore: (result) => {
      lastRestore = result;
    },
    setState: (nextState) => {
      state = nextState;
    },
    bumpGeneration: () => {
      generationSeq += 1;

      return `${bootId}:${generationSeq}`;
    },
    beginRequest: () => {
      inFlightRequests += 1;
    },
    endRequest: () => {
      inFlightRequests = Math.max(0, inFlightRequests - 1);

      if (inFlightRequests === 0) {
        for (const notify of drainWaiters) {
          notify();
        }

        drainWaiters.clear();
      }
    },
    waitForDrain: async (timeoutMs) => {
      if (inFlightRequests === 0) {
        return true;
      }

      const deferred = Promise.withResolvers<boolean>();
      let settled = false;

      const onDrained = (): void => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(timer);
        drainWaiters.delete(onDrained);
        deferred.resolve(true);
      };

      const timer = setTimeout(() => {
        if (settled) {
          return;
        }

        settled = true;
        drainWaiters.delete(onDrained);
        deferred.resolve(inFlightRequests === 0);
      }, timeoutMs);

      drainWaiters.add(onDrained);

      return await deferred.promise;
    },
    tryAcquireBackupLock: async (skipIfBusy) => {
      // Scheduled backups skip their turn whenever a restore or backup is active/queued.
      if (isRestoringOrQueued()) {
        return null;
      }

      if (activeOp === "backup") {
        if (skipIfBusy) {
          return null;
        }

        await waitUntilLockFree();

        if (isRestoringOrQueued() || !isLockFree()) {
          return null;
        }
      }

      if (!isLockFree()) {
        return null;
      }

      return startOp("backup");
    },
    acquireRestoreLock: async () => {
      if (activeOp === "restore" || restoreQueued) {
        return null;
      }

      restoreQueued = true;

      try {
        await waitUntilLockFree();

        if (!isLockFree()) {
          return null;
        }

        return startOp("restore");
      } finally {
        restoreQueued = false;
      }
    },
    close: () => {
      if (handle !== null) {
        const current = handle;
        handle = null;
        current.sqlite.close(true);
      }
    },
    reopen: () => {
      if (handle !== null) {
        const current = handle;
        handle = null;
        current.sqlite.close(true);
      }

      handle = openDatabase(resolvedDbPath);
    },
  };
};
