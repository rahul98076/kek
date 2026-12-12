import { useSyncExternalStore } from "react";
import { z } from "zod";

const errorCodeBodySchema = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
});

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);
const GENERATION_RE = /^(?<boot>[a-zA-Z0-9_-]+):(?<seq>\d+)$/u;

interface ParsedGeneration {
  raw: string;
  boot: string;
  seq: number;
}

export type MaintenanceErrorCode = "maintenance" | "generation_mismatch";

export type DbGenerationChangeReason = "restore" | "restart";

export class MaintenanceError extends Error {
  readonly code: MaintenanceErrorCode;

  constructor(
    code: MaintenanceErrorCode = "maintenance",
    message = code === "maintenance"
      ? "Restoring backup… Please wait and try again."
      : "Database was restored. Reloading latest data."
  ) {
    super(message);
    this.name = "MaintenanceError";
    this.code = code;
  }
}

let restoring = false;
let currentGeneration: ParsedGeneration | null = null;

const stateListeners = new Set<() => void>();

const generationListeners = new Set<
  (reason: DbGenerationChangeReason) => void
>();

export const getCurrentDbGeneration = (): string | null =>
  currentGeneration?.raw ?? null;

const emitStateChange = (): void => {
  for (const listener of stateListeners) {
    listener();
  }
};

export const setMaintenanceMode = (next: boolean): void => {
  if (restoring === next) {
    return;
  }

  restoring = next;
  emitStateChange();
};

const parseGenerationHeader = (
  headerValue: string | null
): ParsedGeneration | null => {
  if (headerValue === null) {
    return null;
  }

  const trimmed = headerValue.trim();
  const match = GENERATION_RE.exec(trimmed);

  if (match?.groups?.boot === undefined || match.groups.seq === undefined) {
    return null;
  }

  const seq = Number(match.groups.seq);

  if (!Number.isSafeInteger(seq)) {
    return null;
  }

  return { raw: trimmed, boot: match.groups.boot, seq };
};

/**
 * Advances the observed database generation:
 * - Within the same server boot, ignores delayed responses with `seq <= current.seq`.
 * - Across a server restart (different `boot` token), accepts the new generation
 *   even if the host clock stepped backward.
 */
export const observeDbGeneration = (headerValue: string | null): void => {
  const next = parseGenerationHeader(headerValue);

  if (next === null) {
    return;
  }

  if (currentGeneration === null) {
    currentGeneration = next;

    return;
  }

  if (
    next.boot === currentGeneration.boot &&
    next.seq <= currentGeneration.seq
  ) {
    return;
  }

  const isRestart =
    !restoring && next.boot !== currentGeneration.boot && next.seq === 0;

  const reason: DbGenerationChangeReason = isRestart ? "restart" : "restore";

  currentGeneration = next;

  for (const listener of generationListeners) {
    listener(reason);
  }
};

export const onDbGenerationChange = (
  listener: (reason: DbGenerationChangeReason) => void
): (() => void) => {
  generationListeners.add(listener);

  return () => {
    generationListeners.delete(listener);
  };
};

const subscribeMaintenance = (listener: () => void): (() => void) => {
  stateListeners.add(listener);

  return () => {
    stateListeners.delete(listener);
  };
};

const getMaintenanceSnapshot = (): boolean => restoring;

export const useMaintenanceMode = (): boolean =>
  useSyncExternalStore(subscribeMaintenance, getMaintenanceSnapshot);

const extractRequestUrl = (input: RequestInfo | URL): string => {
  if (input instanceof URL) {
    return input.pathname;
  }

  if (input instanceof Request) {
    return input.url;
  }

  return input;
};

const extractRequestMethod = (
  input: RequestInfo | URL,
  init?: RequestInit
): string => {
  if (init?.method !== undefined) {
    return init.method.toUpperCase();
  }

  if (input instanceof Request) {
    return input.method.toUpperCase();
  }

  return "GET";
};

const readResponseCode = async (response: Response): Promise<string | null> => {
  try {
    const text = await response.clone().text();
    const parsed = errorCodeBodySchema.safeParse(JSON.parse(text));

    return parsed.success ? (parsed.data.code ?? null) : null;
  } catch {
    return null;
  }
};

export const apiFetch = async (
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> => {
  const urlString = extractRequestUrl(input);
  const method = extractRequestMethod(input, init);
  let requestInit = init;

  if (
    currentGeneration !== null &&
    MUTATING_METHODS.has(method) &&
    !urlString.includes("/api/backups")
  ) {
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );

    if (!headers.has("X-Expected-DB-Generation")) {
      headers.set("X-Expected-DB-Generation", currentGeneration.raw);
    }

    requestInit = { ...init, headers };
  }

  const response = await fetch(input, requestInit);
  const generation = response.headers.get("X-DB-Generation");

  if (response.status === 503) {
    const code = await readResponseCode(response);

    if (code === "maintenance") {
      setMaintenanceMode(true);
      observeDbGeneration(generation);
      throw new MaintenanceError();
    }
  }

  if (response.status === 409) {
    const code = await readResponseCode(response);

    if (code === "generation_mismatch") {
      observeDbGeneration(generation);
      throw new MaintenanceError("generation_mismatch");
    }
  }

  if (
    !urlString.includes("/api/backups/status") &&
    !urlString.includes("/api/version") &&
    response.status !== 503
  ) {
    setMaintenanceMode(false);
  }

  observeDbGeneration(generation);

  return response;
};
