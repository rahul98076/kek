export interface ChangelogRelease {
  version: string;
  dateLabel: string;
  title: string;
  items: string[];
}

const RELEASE_HEADING_RE = /^##\s+(?<version>\S+)\s+[—-]\s+(?<title>.+)$/u;
const BULLET_ITEM_RE = /^-\s+(?<text>.+)$/u;
const CONTINUATION_LINE_RE = /^\s{2,}(?<text>\S.*)$/u;

const VERSION_DATE_RE =
  /^(?<year>\d{4})\.(?<month>\d{2})\.(?<day>\d{2})(?:-(?<seq>\d+))?$/u;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

interface ParsedVersion {
  year: number;
  month: number;
  day: number;
  seq: number;
}

const parseVersionParts = (version: string): ParsedVersion | null => {
  const match = VERSION_DATE_RE.exec(version);

  if (match?.groups === undefined) {
    return null;
  }

  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);
  const seq = match.groups.seq === undefined ? 1 : Number(match.groups.seq);

  if (month < 1 || month > 12 || day < 1 || day > 31 || seq < 1) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day, seq };
};

export const compareChangelogVersions = (a: string, b: string): number => {
  if (a === b) {
    return 0;
  }

  const parsedA = parseVersionParts(a);
  const parsedB = parseVersionParts(b);

  if (parsedA === null || parsedB === null) {
    return a.localeCompare(b);
  }

  if (parsedA.year !== parsedB.year) {
    return parsedA.year - parsedB.year;
  }

  if (parsedA.month !== parsedB.month) {
    return parsedA.month - parsedB.month;
  }

  if (parsedA.day !== parsedB.day) {
    return parsedA.day - parsedB.day;
  }

  return parsedA.seq - parsedB.seq;
};

const formatVersionDateLabel = (version: string): string => {
  const parsed = parseVersionParts(version);

  if (parsed === null) {
    return version;
  }

  const monthName = MONTHS[parsed.month - 1];

  return monthName === undefined
    ? version
    : `${parsed.day} ${monthName} ${parsed.year}`;
};

export const parseChangelog = (markdown: string): ChangelogRelease[] => {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const releases: ChangelogRelease[] = [];
  let current: ChangelogRelease | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const headingMatch = RELEASE_HEADING_RE.exec(trimmed);

    if (headingMatch?.groups !== undefined) {
      const version = (headingMatch.groups.version ?? "").trim();
      const title = (headingMatch.groups.title ?? "").trim();

      if (version.length > 0 && title.length > 0) {
        current = {
          version,
          dateLabel: formatVersionDateLabel(version),
          title,
          items: [],
        };
        releases.push(current);
      }

      continue;
    }

    if (current === null) {
      continue;
    }

    const bulletMatch = BULLET_ITEM_RE.exec(trimmed);

    if (bulletMatch?.groups !== undefined) {
      const text = (bulletMatch.groups.text ?? "").trim();

      if (text.length > 0) {
        current.items.push(text);
      }

      continue;
    }

    const continuationMatch = CONTINUATION_LINE_RE.exec(rawLine);

    if (continuationMatch?.groups !== undefined && current.items.length > 0) {
      const text = (continuationMatch.groups.text ?? "").trim();

      if (text.length > 0) {
        const lastIndex = current.items.length - 1;
        current.items[lastIndex] = `${current.items[lastIndex]} ${text}`;
      }
    }
  }

  return releases;
};

export const selectUnseenReleases = (
  releases: readonly ChangelogRelease[],
  lastSeenVersion: string | null,
  initialLimit = 3
): ChangelogRelease[] => {
  if (releases.length === 0) {
    return [];
  }

  const limit = Math.max(0, initialLimit);

  if (lastSeenVersion === null) {
    return releases.slice(0, limit);
  }

  const seenIndex = releases.findIndex(
    (release) => release.version === lastSeenVersion
  );

  if (seenIndex === 0) {
    return [];
  }

  if (seenIndex > 0) {
    return releases.slice(0, seenIndex);
  }

  const [newest] = releases;

  if (
    newest !== undefined &&
    compareChangelogVersions(lastSeenVersion, newest.version) >= 0
  ) {
    return [];
  }

  return releases.slice(0, limit);
};
