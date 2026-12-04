import { describe, expect, it } from "bun:test";

import {
  formatBackupFilename,
  isValidBackupFilename,
  isoWeekKey,
  msUntilNextKolkataTime,
  parseBackupFilename,
  selectBackupsToDelete,
} from "./backups";
import type { BackupRetentionEntry } from "./backups";
import { addDaysIso } from "./order-logic";

const makeEntry = (
  dateIso: string,
  kind: "auto" | "manual" | "pre-restore" = "auto",
  hourMinute = "0300",
  second?: string
): BackupRetentionEntry => {
  const secPart = second === undefined ? "" : `-${second}`;
  const name = `kek-${dateIso}-${hourMinute}${secPart}-${kind}.db`;
  const parsed = parseBackupFilename(name);

  if (parsed === null) {
    throw new Error(`Invalid test fixture filename: ${name}`);
  }

  return parsed;
};

describe("backup filename parsing and formatting", () => {
  it("parses valid minute and second filenames across all kinds", () => {
    const auto = parseBackupFilename("kek-2026-12-15-0300-auto.db");
    expect(auto).not.toBeNull();
    expect(auto?.kind).toBe("auto");
    expect(auto?.dateIso).toBe("2026-12-15");

    const manual = parseBackupFilename("kek-2026-12-15-1435-22-manual.db");
    expect(manual).not.toBeNull();
    expect(manual?.kind).toBe("manual");

    const pre = parseBackupFilename("kek-2026-12-15-2359-59-pre-restore.db");
    expect(pre).not.toBeNull();
    expect(pre?.kind).toBe("pre-restore");
  });

  it("rejects path traversal, extra extensions, and invalid dates", () => {
    expect(isValidBackupFilename("../kek-2026-12-15-0300-auto.db")).toBe(false);
    expect(isValidBackupFilename("sub/kek-2026-12-15-0300-auto.db")).toBe(
      false
    );
    expect(isValidBackupFilename("kek-2026-12-15-0300-auto.db.tmp")).toBe(
      false
    );
    expect(isValidBackupFilename("kek-2026-02-30-0300-auto.db")).toBe(false);
    expect(isValidBackupFilename("kek-2026-12-15-2500-auto.db")).toBe(false);
    expect(isValidBackupFilename("kek-2026-12-15-0300-other.db")).toBe(false);
    expect(isValidBackupFilename("kek.db")).toBe(false);
  });

  it("formats filenames in Asia/Kolkata and avoids collisions", () => {
    // 2026-12-14T21:30:12Z is 2026-12-15 03:00:12 IST
    const instant = new Date("2026-12-14T21:30:12.000Z");

    const first = formatBackupFilename("manual", instant);
    expect(first).toBe("kek-2026-12-15-0300-manual.db");

    const existing = new Set([first]);
    const second = formatBackupFilename("manual", instant, existing);
    expect(second).toBe("kek-2026-12-15-0300-12-manual.db");

    existing.add(second);
    const third = formatBackupFilename("manual", instant, existing);
    expect(third).toBe("kek-2026-12-15-0300-13-manual.db");
    expect(isValidBackupFilename(third)).toBe(true);
  });
});

describe("ISO week calculation", () => {
  it("handles year boundaries according to ISO 8601", () => {
    expect(isoWeekKey("2026-12-28")).toBe("2026-W53");
    expect(isoWeekKey("2026-12-31")).toBe("2026-W53");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
    expect(isoWeekKey("2027-01-04")).toBe("2027-W01");
  });
});

describe("selectBackupsToDelete retention policy", () => {
  it("keeps 14 daily + 8 weekly auto backups and prunes older ones", () => {
    // 90 consecutive daily auto backups ending 2026-12-31
    const entries: BackupRetentionEntry[] = [];
    const endDate = "2026-12-31";

    for (let i = 0; i < 90; i += 1) {
      entries.push(makeEntry(addDaysIso(endDate, -i), "auto"));
    }

    const toDelete = new Set(selectBackupsToDelete(entries));
    const kept = entries.filter((entry) => !toDelete.has(entry.name));

    // Newest 14 days must all be kept
    for (let i = 0; i < 14; i += 1) {
      const dateIso = addDaysIso(endDate, -i);
      expect(kept.some((entry) => entry.dateIso === dateIso)).toBe(true);
    }

    // Distinct ISO weeks covered by kept backups must be at least 8
    const keptWeeks = new Set(kept.map((entry) => isoWeekKey(entry.dateIso)));
    expect(keptWeeks.size).toBe(8);

    // Backups older than 8 ISO weeks must be pruned
    expect(toDelete.size).toBeGreaterThan(50);
    expect(kept.length).toBeLessThanOrEqual(14 + 8);
  });

  it("never deletes manual or pre-restore backups regardless of age", () => {
    const entries: BackupRetentionEntry[] = [
      makeEntry("2025-01-01", "manual"),
      makeEntry("2025-01-02", "pre-restore"),
    ];

    for (let i = 0; i < 30; i += 1) {
      entries.push(makeEntry(addDaysIso("2026-12-31", -i), "auto"));
    }

    const toDelete = selectBackupsToDelete(entries);
    expect(toDelete).not.toContain("kek-2025-01-01-0300-manual.db");
    expect(toDelete).not.toContain("kek-2025-01-02-0300-pre-restore.db");
  });

  it("keeps only the newest auto backup when multiple run on the same day", () => {
    const entries: BackupRetentionEntry[] = [
      makeEntry("2026-12-31", "auto", "0300"),
      makeEntry("2026-12-31", "auto", "0900"),
      makeEntry("2026-12-31", "auto", "1500"),
    ];

    const toDelete = selectBackupsToDelete(entries);
    expect(toDelete).toEqual([
      "kek-2026-12-31-0300-auto.db",
      "kek-2026-12-31-0900-auto.db",
    ]);
  });
});

describe("msUntilNextKolkataTime", () => {
  it("schedules same-day 03:00 IST when before 03:00 IST", () => {
    // 02:15 IST = 20:45 UTC previous day
    const now = new Date("2026-12-14T20:45:00.000Z");
    expect(msUntilNextKolkataTime(now, 3, 0)).toBe(45 * 60 * 1000);
  });

  it("schedules next-day 03:00 IST when at or after 03:00 IST", () => {
    // Exactly 03:00 IST = 21:30 UTC previous day
    const exact = new Date("2026-12-14T21:30:00.000Z");
    expect(msUntilNextKolkataTime(exact, 3, 0)).toBe(24 * 60 * 60 * 1000);

    // 04:00 IST = 22:30 UTC previous day
    const after = new Date("2026-12-14T22:30:00.000Z");
    expect(msUntilNextKolkataTime(after, 3, 0)).toBe(23 * 60 * 60 * 1000);
  });
});
