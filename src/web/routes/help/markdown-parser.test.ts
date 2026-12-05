import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  buildImageAssetMap,
  parseGuideDocument,
  parseInlineTokens,
  resolveGuideImageSrc,
  slugifyHeading,
} from "./markdown-parser";

describe("markdown-parser", () => {
  test("parses headings, lists with continuations, blockquotes, tables, and images", () => {
    const sample = `# Sample Guide

Intro line one.
Intro line two.

## 1. First task

1. Tap **New order**.
   Continue the first step.
   - Sub bullet with \`code\`.
2. Tap **Save order**.

![Orders screen](user-guide/images/01-mobile-orders.png)

> Note line one.
> Note line two.

## 2. Quick table

| Issue | Fix |
| --- | --- |
| **Offline** | Check \`Tailscale\` |
`;

    const doc = parseGuideDocument(sample);

    expect(doc.title).toBe("Sample Guide");
    expect(doc.introBlocks).toEqual([
      { type: "paragraph", text: "Intro line one. Intro line two." },
    ]);
    expect(doc.sections).toHaveLength(2);
    expect(doc.sections[0]?.id).toBe("1-first-task");
    expect(doc.sections[0]?.blocks).toEqual([
      {
        type: "list",
        ordered: true,
        start: 1,
        items: [
          {
            text: "Tap **New order**. Continue the first step.",
            subItems: ["Sub bullet with `code`."],
          },
          { text: "Tap **Save order**.", subItems: [] },
        ],
      },
      {
        type: "image",
        alt: "Orders screen",
        src: "user-guide/images/01-mobile-orders.png",
      },
      {
        type: "blockquote",
        lines: ["Note line one.", "Note line two."],
      },
    ]);
    expect(doc.sections[1]?.blocks).toEqual([
      {
        type: "table",
        headers: ["Issue", "Fix"],
        rows: [["**Offline**", "Check `Tailscale`"]],
      },
    ]);
  });

  test("parses bold and inline code tokens", () => {
    expect(parseInlineTokens("Tap **OK** or press `Enter`.")).toEqual([
      { type: "text", value: "Tap " },
      { type: "bold", value: "OK" },
      { type: "text", value: " or press " },
      { type: "code", value: "Enter" },
      { type: "text", value: "." },
    ]);
  });

  test("generates stable heading slugs", () => {
    expect(slugifyHeading("12. Something looks wrong")).toBe(
      "12-something-looks-wrong"
    );
    expect(slugifyHeading("5. See what to make today (Prep)")).toBe(
      "5-see-what-to-make-today-prep"
    );
  });

  test("resolves guide image paths against Vite glob map", () => {
    const assets = buildImageAssetMap({
      "/docs/user-guide/images/01-mobile-orders.png":
        "/assets/01-mobile-orders-abc123.png",
    });

    expect(
      resolveGuideImageSrc("user-guide/images/01-mobile-orders.png", assets)
    ).toBe("/assets/01-mobile-orders-abc123.png");
    expect(resolveGuideImageSrc("user-guide/images/missing.png", assets)).toBe(
      null
    );
  });

  test("parses docs/USER-GUIDE.md into all 12 sections with existing images", () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");

    const markdown = readFileSync(
      path.join(repoRoot, "docs/USER-GUIDE.md"),
      "utf-8"
    );

    const doc = parseGuideDocument(markdown);

    expect(doc.sections).toHaveLength(12);

    const imageRefs = doc.sections.flatMap((section) =>
      section.blocks.flatMap((block) =>
        block.type === "image" ? [block.src] : []
      )
    );

    expect(imageRefs.length).toBeGreaterThanOrEqual(10);

    for (const ref of imageRefs) {
      const fullPath = path.join(repoRoot, "docs", ref);
      expect(readFileSync(fullPath).byteLength).toBeGreaterThan(0);
    }
  });
});
