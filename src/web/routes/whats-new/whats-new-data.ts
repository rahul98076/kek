import changelogMarkdown from "@docs/CHANGELOG.md?raw";
import { useSyncExternalStore } from "react";

import {
  compareChangelogVersions,
  parseChangelog,
} from "../../../shared/changelog";

export const SEEN_CHANGELOG_STORAGE_KEY = "kek-seen-changelog";
export const CHANGELOG_RELEASES = parseChangelog(changelogMarkdown);
export const LATEST_CHANGELOG_VERSION = CHANGELOG_RELEASES[0]?.version ?? null;

const readStoredSeenVersion = (): string | null => {
  try {
    return window.localStorage.getItem(SEEN_CHANGELOG_STORAGE_KEY);
  } catch {
    return null;
  }
};

let currentSeenVersion: string | null = readStoredSeenVersion();
const listeners = new Set<() => void>();

const emitChange = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

const syncFromStorage = (): void => {
  const stored = readStoredSeenVersion();

  if (stored === currentSeenVersion) {
    return;
  }

  currentSeenVersion = stored;
  emitChange();
};

const handleStorageEvent = (event: StorageEvent): void => {
  if (event.key === null || event.key === SEEN_CHANGELOG_STORAGE_KEY) {
    syncFromStorage();
  }
};

const subscribeSeenChangelog = (listener: () => void): (() => void) => {
  if (listeners.size === 0) {
    currentSeenVersion = readStoredSeenVersion();
    window.addEventListener("storage", handleStorageEvent);
  }

  listeners.add(listener);

  return () => {
    listeners.delete(listener);

    if (listeners.size === 0) {
      window.removeEventListener("storage", handleStorageEvent);
    }
  };
};

export const getSeenChangelogVersion = (): string | null => currentSeenVersion;

export const useSeenChangelogVersion = (): string | null =>
  useSyncExternalStore(subscribeSeenChangelog, getSeenChangelogVersion);

export const markLatestChangelogSeen = (): void => {
  if (LATEST_CHANGELOG_VERSION === null) {
    return;
  }

  const latestKnown = readStoredSeenVersion() ?? currentSeenVersion;

  if (
    latestKnown !== null &&
    compareChangelogVersions(latestKnown, LATEST_CHANGELOG_VERSION) >= 0
  ) {
    if (currentSeenVersion !== latestKnown) {
      currentSeenVersion = latestKnown;
      emitChange();
    }

    return;
  }

  currentSeenVersion = LATEST_CHANGELOG_VERSION;

  try {
    window.localStorage.setItem(
      SEEN_CHANGELOG_STORAGE_KEY,
      LATEST_CHANGELOG_VERSION
    );
  } catch {
    // Keep the seen marker in memory when storage writes are blocked.
  }

  emitChange();
};
