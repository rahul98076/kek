import { z } from "zod";

export const BACKUP_KINDS = ["auto", "manual", "pre-restore"] as const;

export type BackupKind = (typeof BACKUP_KINDS)[number];

export interface ParsedBackupFilename {
  name: string;
  kind: BackupKind;
  dateIso: string;
  timestampMs: number;
}

export interface BackupRetentionEntry {
  name: string;
  kind: BackupKind;
  dateIso: string;
  timestampMs: number;
}

const BACKUP_FILENAME_RE =
  /^kek-(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})-(?<hour>\d{2})(?<minute>\d{2})(?:-(?<second>\d{2}))?-(?<kind>auto|manual|pre-restore)\.db$/u;

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_DAILY_RETENTION = 14;
export const DEFAULT_WEEKLY_RETENTION = 8;

const kolkataPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const isValidCalendarDate = (
  year: number,
  month: number,
  day: number
): boolean => {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));

  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
};

const parseBackupKind = (raw: string | undefined): BackupKind | null => {
  const found = BACKUP_KINDS.find((item) => item === raw);

  return found ?? null;
};

/**
 * Parses a backup filename matching `kek-YYYY-MM-DD-HHmm[-ss]-<kind>.db`.
 * Rejects path traversal, extra extensions, and invalid calendar dates/times.
 */
export const parseBackupFilename = (
  name: string
): ParsedBackupFilename | null => {
  const match = BACKUP_FILENAME_RE.exec(name);

  if (match?.groups === undefined) {
    return null;
  }

  const kind = parseBackupKind(match.groups.kind);

  if (kind === null) {
    return null;
  }

  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);
  const hour = Number(match.groups.hour);
  const minute = Number(match.groups.minute);

  const second =
    match.groups.second === undefined ? 0 : Number(match.groups.second);

  if (!isValidCalendarDate(year, month, day)) {
    return null;
  }

  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const dateIso = `${match.groups.year}-${match.groups.month}-${match.groups.day}`;

  const timestampMs =
    Date.UTC(year, month - 1, day, hour, minute, second) - IST_OFFSET_MS;

  return {
    name,
    kind,
    dateIso,
    timestampMs,
  };
};

export const isValidBackupFilename = (name: string): boolean =>
  parseBackupFilename(name) !== null;

const extractKolkataParts = (date: Date) => {
  const parts = kolkataPartsFormatter.formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "00";

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
};

/**
 * Formats a backup filename in Asia/Kolkata time, avoiding collisions
 * with any names already in `existingNames`.
 */
export const formatBackupFilename = (
  kind: BackupKind,
  date: Date = new Date(),
  existingNames?: ReadonlySet<string>
): string => {
  const baseParts = extractKolkataParts(date);
  const minuteName = `kek-${baseParts.year}-${baseParts.month}-${baseParts.day}-${baseParts.hour}${baseParts.minute}-${kind}.db`;

  if (existingNames === undefined || !existingNames.has(minuteName)) {
    return minuteName;
  }

  let candidateMs = date.getTime();

  for (let offset = 0; offset < 3600; offset += 1) {
    const parts = extractKolkataParts(new Date(candidateMs));
    const withSeconds = `kek-${parts.year}-${parts.month}-${parts.day}-${parts.hour}${parts.minute}-${parts.second}-${kind}.db`;

    if (!existingNames.has(withSeconds)) {
      return withSeconds;
    }

    candidateMs += 1000;
  }

  throw new Error("Unable to allocate a unique backup filename");
};

/**
 * Computes the ISO 8601 week key (`YYYY-Www`) for a `YYYY-MM-DD` date.
 */
export const isoWeekKey = (dateIso: string): string => {
  const match = ISO_DATE_RE.exec(dateIso);

  if (match?.groups === undefined) {
    return dateIso;
  }

  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);

  const date = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayOfWeek);

  const isoYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));

  const weekNumber = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7
  );

  return `${String(isoYear).padStart(4, "0")}-W${String(weekNumber).padStart(2, "0")}`;
};

/**
 * Retention policy (DESIGN.md 9.1):
 * Applies to `auto` backups only — keeps the newest 14 daily backups
 * plus the newest backup in each of the last 8 ISO weeks.
 * Never deletes `manual` or `pre-restore` backups.
 */
export const selectBackupsToDelete = (
  backups: readonly BackupRetentionEntry[],
  options?: {
    dailyKeep?: number;
    weeklyKeep?: number;
  }
): string[] => {
  const dailyKeep = options?.dailyKeep ?? DEFAULT_DAILY_RETENTION;
  const weeklyKeep = options?.weeklyKeep ?? DEFAULT_WEEKLY_RETENTION;

  const autoBackups = backups
    .filter((entry) => entry.kind === "auto")
    .toSorted((a, b) => {
      if (b.timestampMs !== a.timestampMs) {
        return b.timestampMs - a.timestampMs;
      }

      return b.name.localeCompare(a.name);
    });

  const keepNames = new Set<string>();
  const keptDays = new Set<string>();
  const keptWeeks = new Set<string>();

  for (const entry of autoBackups) {
    if (keptDays.size < dailyKeep && !keptDays.has(entry.dateIso)) {
      keptDays.add(entry.dateIso);
      keepNames.add(entry.name);
    }

    const week = isoWeekKey(entry.dateIso);

    if (keptWeeks.size < weeklyKeep && !keptWeeks.has(week)) {
      keptWeeks.add(week);
      keepNames.add(entry.name);
    }
  }

  const toDelete: string[] = [];

  for (const entry of autoBackups) {
    if (!keepNames.has(entry.name)) {
      toDelete.push(entry.name);
    }
  }

  return toDelete.toReversed();
};

/**
 * Returns milliseconds until the next occurrence of `targetHour:targetMinute`
 * in Asia/Kolkata (fixed UTC+05:30, no DST).
 */
export const msUntilNextKolkataTime = (
  now: Date = new Date(),
  targetHour = 3,
  targetMinute = 0
): number => {
  const istNowMs = now.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istNowMs);

  let targetIstMs = Date.UTC(
    istDate.getUTCFullYear(),
    istDate.getUTCMonth(),
    istDate.getUTCDate(),
    targetHour,
    targetMinute,
    0,
    0
  );

  if (targetIstMs <= istNowMs) {
    targetIstMs += DAY_MS;
  }

  return targetIstMs - istNowMs;
};

export const restoreBackupByNameSchema = z.object({
  name: z
    .string()
    .trim()
    .refine(isValidBackupFilename, "Invalid backup filename"),
});
