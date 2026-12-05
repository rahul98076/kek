export type InlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "code"; value: string };

export interface MarkdownListItem {
  text: string;
  subItems: string[];
}

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string; id: string }
  | { type: "paragraph"; text: string }
  | { type: "image"; alt: string; src: string }
  | { type: "list"; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "hr" };

export interface MarkdownSection {
  id: string;
  title: string;
  blocks: MarkdownBlock[];
}

export interface ParsedGuideDocument {
  title: string;
  introBlocks: MarkdownBlock[];
  sections: MarkdownSection[];
}

interface ParsedBlockStep {
  block: MarkdownBlock;
  nextIndex: number;
}

const HEADING_RE = /^(?<hashes>#{1,3})\s+(?<text>.+)$/u;
const IMAGE_RE = /^!\[(?<alt>[^\]]*)\]\((?<src>[^)]+)\)$/u;
const HR_RE = /^-{3,}$/u;
const ORDERED_ITEM_RE = /^(?<num>\d+)\.\s+(?<text>.+)$/u;
const UNORDERED_ITEM_RE = /^-\s+(?<text>.+)$/u;
const INDENTED_SUBITEM_RE = /^\s{2,}-\s+(?<text>.+)$/u;
const INDENTED_CONT_RE = /^\s{2,}(?<text>\S.*)$/u;
const BLOCKQUOTE_RE = /^>\s?(?<text>.*)$/u;
const TABLE_SEP_RE = /^\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/u;
const NON_ALNUM_RE = /[^a-z0-9]+/gu;
const EDGE_HYPHEN_RE = /^-+|-+$/gu;

const toHeadingLevel = (hashes: string): 1 | 2 | 3 => {
  if (hashes.length === 1) {
    return 1;
  }

  if (hashes.length === 2) {
    return 2;
  }

  return 3;
};

export const slugifyHeading = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(NON_ALNUM_RE, "-")
    .replaceAll(EDGE_HYPHEN_RE, "");

export const parseInlineTokens = (text: string): InlineToken[] => {
  const tokens: InlineToken[] = [];
  const pattern = /\*\*(?<bold>[^*]+)\*\*|`(?<code>[^`]+)`/gu;
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index;

    if (start > lastIndex) {
      tokens.push({ type: "text", value: text.slice(lastIndex, start) });
    }

    const boldText = match.groups?.bold;
    const codeText = match.groups?.code;

    if (boldText !== undefined) {
      tokens.push({ type: "bold", value: boldText });
    } else if (codeText !== undefined) {
      tokens.push({ type: "code", value: codeText });
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: "text", value: text.slice(lastIndex) });
  }

  return tokens;
};

const splitTableRow = (line: string): string[] => {
  const trimmed = line.trim().replace(/^\|/u, "").replace(/\|$/u, "");

  return trimmed.split("|").map((cell) => cell.trim());
};

const isBlockStarter = (
  line: string,
  nextLine: string | undefined
): boolean => {
  const trimmed = line.trim();

  if (trimmed.length === 0) {
    return true;
  }

  if (
    HEADING_RE.test(trimmed) ||
    IMAGE_RE.test(trimmed) ||
    HR_RE.test(trimmed) ||
    ORDERED_ITEM_RE.test(trimmed) ||
    UNORDERED_ITEM_RE.test(trimmed) ||
    BLOCKQUOTE_RE.test(trimmed)
  ) {
    return true;
  }

  return (
    trimmed.includes("|") &&
    nextLine !== undefined &&
    TABLE_SEP_RE.test(nextLine.trim())
  );
};

const parseTableBlock = (
  lines: readonly string[],
  startIndex: number
): ParsedBlockStep => {
  const headerLine = lines[startIndex] ?? "";
  const headers = splitTableRow(headerLine);
  const rows: string[][] = [];
  let index = startIndex + 2;

  while (index < lines.length) {
    const raw = lines[index] ?? "";

    if (raw.trim().length === 0 || !raw.includes("|")) {
      break;
    }

    rows.push(splitTableRow(raw));
    index += 1;
  }

  return { block: { type: "table", headers, rows }, nextIndex: index };
};

const parseListBlock = (
  lines: readonly string[],
  startIndex: number,
  ordered: boolean
): ParsedBlockStep => {
  const items: MarkdownListItem[] = [];
  let start = 1;
  let index = startIndex;

  while (index < lines.length) {
    const raw = lines[index] ?? "";

    if (raw.trim().length === 0) {
      break;
    }

    const itemMatch = ordered
      ? ORDERED_ITEM_RE.exec(raw)
      : UNORDERED_ITEM_RE.exec(raw);

    if (itemMatch !== null) {
      if (ordered && items.length === 0) {
        start = Number(itemMatch.groups?.num ?? "1");
      }

      const content = itemMatch.groups?.text ?? "";
      items.push({ text: content.trim(), subItems: [] });
      index += 1;
      continue;
    }

    const currentItem = items.at(-1);

    if (currentItem === undefined) {
      break;
    }

    const subMatch = INDENTED_SUBITEM_RE.exec(raw);

    if (subMatch !== null) {
      currentItem.subItems.push((subMatch.groups?.text ?? "").trim());
      index += 1;
      continue;
    }

    const contMatch = INDENTED_CONT_RE.exec(raw);

    if (contMatch !== null) {
      const contText = (contMatch.groups?.text ?? "").trim();

      if (currentItem.subItems.length > 0) {
        const lastSubIdx = currentItem.subItems.length - 1;
        currentItem.subItems[lastSubIdx] =
          `${currentItem.subItems[lastSubIdx]} ${contText}`;
      } else {
        currentItem.text = `${currentItem.text} ${contText}`;
      }

      index += 1;
      continue;
    }

    break;
  }

  return {
    block: { type: "list", ordered, start, items },
    nextIndex: index,
  };
};

const parseBlockquote = (
  lines: readonly string[],
  startIndex: number
): ParsedBlockStep => {
  const quoteLines: string[] = [];
  let index = startIndex;

  while (index < lines.length) {
    const match = BLOCKQUOTE_RE.exec((lines[index] ?? "").trim());

    if (match === null) {
      break;
    }

    const content = (match.groups?.text ?? "").trim();

    if (content.length > 0) {
      quoteLines.push(content);
    }

    index += 1;
  }

  return { block: { type: "blockquote", lines: quoteLines }, nextIndex: index };
};

const parseParagraph = (
  lines: readonly string[],
  startIndex: number
): ParsedBlockStep => {
  const parts: string[] = [];
  let index = startIndex;

  while (index < lines.length) {
    const raw = lines[index] ?? "";

    if (index > startIndex && isBlockStarter(raw, lines[index + 1])) {
      break;
    }

    parts.push(raw.trim());
    index += 1;
  }

  return {
    block: { type: "paragraph", text: parts.join(" ") },
    nextIndex: index,
  };
};

const parseNextBlock = (
  lines: readonly string[],
  index: number
): ParsedBlockStep => {
  const raw = lines[index] ?? "";
  const trimmed = raw.trim();

  const headingMatch = HEADING_RE.exec(trimmed);

  if (headingMatch !== null) {
    const hashes = headingMatch.groups?.hashes ?? "#";
    const text = (headingMatch.groups?.text ?? "").trim();

    return {
      block: {
        type: "heading",
        level: toHeadingLevel(hashes),
        text,
        id: slugifyHeading(text),
      },
      nextIndex: index + 1,
    };
  }

  if (HR_RE.test(trimmed)) {
    return { block: { type: "hr" }, nextIndex: index + 1 };
  }

  const imageMatch = IMAGE_RE.exec(trimmed);

  if (imageMatch !== null) {
    return {
      block: {
        type: "image",
        alt: (imageMatch.groups?.alt ?? "").trim(),
        src: (imageMatch.groups?.src ?? "").trim(),
      },
      nextIndex: index + 1,
    };
  }

  if (BLOCKQUOTE_RE.test(trimmed)) {
    return parseBlockquote(lines, index);
  }

  const nextLine = lines[index + 1];

  if (
    trimmed.includes("|") &&
    nextLine !== undefined &&
    TABLE_SEP_RE.test(nextLine.trim())
  ) {
    return parseTableBlock(lines, index);
  }

  if (ORDERED_ITEM_RE.test(raw)) {
    return parseListBlock(lines, index, true);
  }

  if (UNORDERED_ITEM_RE.test(raw)) {
    return parseListBlock(lines, index, false);
  }

  return parseParagraph(lines, index);
};

export const parseMarkdownBlocks = (markdown: string): MarkdownBlock[] => {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    if ((lines[index] ?? "").trim().length === 0) {
      index += 1;
      continue;
    }

    const parsed = parseNextBlock(lines, index);
    blocks.push(parsed.block);
    index = parsed.nextIndex;
  }

  return blocks;
};

export const parseGuideDocument = (markdown: string): ParsedGuideDocument => {
  const blocks = parseMarkdownBlocks(markdown);
  let title = "User Guide";
  const introBlocks: MarkdownBlock[] = [];
  const sections: MarkdownSection[] = [];
  let currentSection: MarkdownSection | null = null;

  for (const block of blocks) {
    if (
      block.type === "heading" &&
      block.level === 1 &&
      sections.length === 0
    ) {
      title = block.text;
      continue;
    }

    if (block.type === "heading" && block.level === 2) {
      currentSection = {
        id: block.id,
        title: block.text,
        blocks: [],
      };
      sections.push(currentSection);
      continue;
    }

    if (currentSection === null) {
      introBlocks.push(block);
    } else {
      currentSection.blocks.push(block);
    }
  }

  return { title, introBlocks, sections };
};

export const buildImageAssetMap = (
  globModules: Readonly<Record<string, string>>
): ReadonlyMap<string, string> => {
  const map = new Map<string, string>();

  for (const [modulePath, assetUrl] of Object.entries(globModules)) {
    const fileName = modulePath.split("/").at(-1);

    if (fileName !== undefined && fileName.length > 0) {
      map.set(fileName, assetUrl);
    }
  }

  return map;
};

export const resolveGuideImageSrc = (
  markdownSrc: string,
  assetMap: ReadonlyMap<string, string>
): string | null => {
  const fileName = markdownSrc.split("/").at(-1);

  if (fileName === undefined || fileName.length === 0) {
    return null;
  }

  return assetMap.get(fileName) ?? null;
};
