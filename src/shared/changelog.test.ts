import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  compareChangelogVersions,
  parseChangelog,
  selectUnseenReleases,
} from "./changelog";
import type { ChangelogRelease } from "./changelog";

const VERSION_RE = /^\d{4}\.\d{2}\.\d{2}(?:-\d+)?$/u;

const SAMPLE_RELEASES: ChangelogRelease[] = [
  {
    version: "2026.12.12-2",
    dateLabel: "12 Dec 2026",
    title: "Release 5",
    items: ["Item 5"],
  },
  {
    version: "2026.12.12",
    dateLabel: "12 Dec 2026",
    title: "Release 4",
    items: ["Item 4"],
  },
  {
    version: "2026.12.11-2",
    dateLabel: "11 Dec 2026",
    title: "Release 3",
    items: ["Item 3"],
  },
  {
    version: "2026.12.11",
    dateLabel: "11 Dec 2026",
    title: "Release 2",
    items: ["Item 2"],
  },
  {
    version: "2026.12.04",
    dateLabel: "4 Dec 2026",
    title: "Release 1",
    items: ["Item 1"],
  },
];

describe("parseChangelog", () => {
  it("parses docs/CHANGELOG.md with valid unique versions in descending order", () => {
    const changelogPath = path.resolve(
      import.meta.dirname,
      "../../docs/CHANGELOG.md"
    );

    const markdown = readFileSync(changelogPath, "utf-8");
    const releases = parseChangelog(markdown);

    expect(releases.length).toBeGreaterThanOrEqual(8);

    const seenVersions = new Set<string>();

    for (let index = 0; index < releases.length; index += 1) {
      const release = releases[index];

      if (release === undefined) {
        continue;
      }

      expect(VERSION_RE.test(release.version)).toBe(true);
      expect(seenVersions.has(release.version)).toBe(false);
      seenVersions.add(release.version);
      expect(release.title.length).toBeGreaterThan(0);
      expect(release.items.length).toBeGreaterThan(0);

      const previous = releases[index - 1];

      if (previous !== undefined) {
        expect(
          compareChangelogVersions(previous.version, release.version)
        ).toBeGreaterThan(0);
      }
    }

    expect(releases.at(-1)?.version).toBe("2026.12.04");
    expect(releases.at(-1)?.dateLabel).toBe("4 Dec 2026");
  });

  it("supports em dash and hyphen separators, CRLF endings, and continuation lines", () => {
    const markdown = [
      "# What's new",
      "",
      "## 2026.12.12-2 — Em dash title",
      "- First sentence.",
      "  Second sentence on continuation line.",
      "- Second bullet",
      "",
      "## 2026.12.04 - Hyphen title",
      "- Older bullet",
    ].join("\r\n");

    const releases = parseChangelog(markdown);

    expect(releases).toEqual([
      {
        version: "2026.12.12-2",
        dateLabel: "12 Dec 2026",
        title: "Em dash title",
        items: [
          "First sentence. Second sentence on continuation line.",
          "Second bullet",
        ],
      },
      {
        version: "2026.12.04",
        dateLabel: "4 Dec 2026",
        title: "Hyphen title",
        items: ["Older bullet"],
      },
    ]);
  });

  it("falls back to raw version when the date is not a valid calendar date", () => {
    const releases = parseChangelog(
      "## 2026.02.30 — Invalid date\n- Test bullet"
    );

    expect(releases[0]?.dateLabel).toBe("2026.02.30");
  });
});

describe("compareChangelogVersions", () => {
  it("orders dates and same-day suffixes chronologically", () => {
    expect(
      compareChangelogVersions("2026.12.12-2", "2026.12.12")
    ).toBeGreaterThan(0);
    expect(
      compareChangelogVersions("2026.12.12-10", "2026.12.12-2")
    ).toBeGreaterThan(0);
    expect(compareChangelogVersions("2026.12.11", "2026.12.12")).toBeLessThan(
      0
    );
    expect(compareChangelogVersions("2026.12.12", "2026.12.12")).toBe(0);
  });
});

describe("selectUnseenReleases", () => {
  it("returns empty array when there are no releases", () => {
    expect(selectUnseenReleases([], null)).toEqual([]);
    expect(selectUnseenReleases([], "2026.12.12-2")).toEqual([]);
  });

  it("returns only the newest initialLimit releases when lastSeenVersion is null", () => {
    const unseen = selectUnseenReleases(SAMPLE_RELEASES, null);

    expect(unseen.map((release) => release.version)).toEqual([
      "2026.12.12-2",
      "2026.12.12",
      "2026.12.11-2",
    ]);
  });

  it("returns empty array when lastSeenVersion is already the latest", () => {
    expect(selectUnseenReleases(SAMPLE_RELEASES, "2026.12.12-2")).toEqual([]);
  });

  it("returns all newer releases when lastSeenVersion is older", () => {
    const unseen = selectUnseenReleases(SAMPLE_RELEASES, "2026.12.11-2");

    expect(unseen.map((release) => release.version)).toEqual([
      "2026.12.12-2",
      "2026.12.12",
    ]);
  });

  it("returns newest initialLimit releases when lastSeenVersion is unknown and older", () => {
    const unseen = selectUnseenReleases(SAMPLE_RELEASES, "2025.01.01");

    expect(unseen.map((release) => release.version)).toEqual([
      "2026.12.12-2",
      "2026.12.12",
      "2026.12.11-2",
    ]);
  });

  it("returns empty array when lastSeenVersion is newer than the bundled releases", () => {
    expect(selectUnseenReleases(SAMPLE_RELEASES, "2026.12.15")).toEqual([]);
  });
});
