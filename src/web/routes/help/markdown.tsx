import {
  parseInlineTokens,
  resolveGuideImageSrc,
} from "@/routes/help/markdown-parser";
import type { MarkdownBlock } from "@/routes/help/markdown-parser";

export const InlineText = ({ text }: { text: string }) => {
  const tokens = parseInlineTokens(text);

  return (
    <>
      {tokens.map((token, index) => {
        const key = `${token.type}-${index}-${token.value.slice(0, 12)}`;

        if (token.type === "bold") {
          return (
            <strong key={key} className="text-foreground font-semibold">
              {token.value}
            </strong>
          );
        }

        if (token.type === "code") {
          return (
            <code
              key={key}
              className="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-[0.85em] print:border print:border-neutral-300 print:bg-neutral-50"
            >
              {token.value}
            </code>
          );
        }

        return <span key={key}>{token.value}</span>;
      })}
    </>
  );
};

interface MarkdownBlockListProps {
  blocks: readonly MarkdownBlock[];
  imageAssets: ReadonlyMap<string, string>;
}

const MarkdownListBlock = ({
  block,
}: {
  block: Extract<MarkdownBlock, { type: "list" }>;
}) => {
  const items = block.items.map((item, idx) => (
    <li key={`${idx}-${item.text.slice(0, 16)}`} className="space-y-1.5">
      <div>
        <InlineText text={item.text} />
      </div>
      {item.subItems.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm print:text-[10pt]">
          {item.subItems.map((sub, subIdx) => (
            <li key={`${subIdx}-${sub.slice(0, 16)}`}>
              <InlineText text={sub} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  ));

  if (block.ordered) {
    return (
      <ol
        start={block.start}
        className="list-decimal space-y-2 pl-5 text-sm leading-relaxed print:space-y-1.5 print:text-[10.5pt]"
      >
        {items}
      </ol>
    );
  }

  return (
    <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed print:space-y-1.5 print:text-[10.5pt]">
      {items}
    </ul>
  );
};

const MarkdownBlockItem = ({
  block,
  imageAssets,
}: {
  block: MarkdownBlock;
  imageAssets: ReadonlyMap<string, string>;
}) => {
  if (block.type === "heading") {
    return (
      <h3
        id={block.id}
        className="text-foreground scroll-mt-20 pt-2 text-base font-semibold tracking-tight print:pt-1 print:text-sm"
      >
        <InlineText text={block.text} />
      </h3>
    );
  }

  if (block.type === "paragraph") {
    return (
      <p className="text-foreground/90 text-sm leading-relaxed print:text-[10.5pt] print:text-black">
        <InlineText text={block.text} />
      </p>
    );
  }

  if (block.type === "hr") {
    return <hr className="border-border my-4" />;
  }

  if (block.type === "blockquote") {
    return (
      <blockquote className="kek-guide-callout border-primary/40 bg-muted/40 rounded-r-lg border-l-4 px-3.5 py-2.5 text-sm leading-relaxed print:border-black print:bg-neutral-50 print:text-[10pt]">
        <div className="space-y-1">
          {block.lines.map((line, index) => (
            <p key={`${index}-${line.slice(0, 16)}`}>
              <InlineText text={line} />
            </p>
          ))}
        </div>
      </blockquote>
    );
  }

  if (block.type === "image") {
    const resolvedSrc = resolveGuideImageSrc(block.src, imageAssets);

    if (resolvedSrc === null) {
      return null;
    }

    return (
      <figure className="kek-guide-figure my-3 flex flex-col items-center gap-1.5 print:my-2">
        <img
          src={resolvedSrc}
          alt={block.alt}
          className="border-border max-h-[520px] w-auto max-w-full rounded-lg border shadow-xs print:border-neutral-300 print:shadow-none"
        />
        {block.alt.length > 0 ? (
          <figcaption className="text-muted-foreground text-center text-xs print:text-[9pt] print:text-neutral-700">
            {block.alt}
          </figcaption>
        ) : null}
      </figure>
    );
  }

  if (block.type === "list") {
    return <MarkdownListBlock block={block} />;
  }

  return (
    <div className="border-border overflow-x-auto rounded-lg border print:overflow-visible print:border-neutral-400">
      <table className="kek-guide-table w-full border-collapse text-left text-sm print:text-[9.5pt]">
        <thead className="bg-muted/50 border-border border-b text-xs print:border-neutral-400 print:bg-neutral-100">
          <tr>
            {block.headers.map((header, index) => (
              <th
                key={`${index}-${header}`}
                className="px-3 py-2 font-semibold print:px-2.5 print:py-1.5"
              >
                <InlineText text={header} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-border divide-y print:divide-neutral-300">
          {block.rows.map((row, rowIndex) => (
            <tr key={`${rowIndex}-${row[0] ?? ""}`} className="align-top">
              {row.map((cell, cellIndex) => (
                <td
                  key={`${rowIndex}-${cellIndex}`}
                  className="px-3 py-2.5 leading-relaxed print:px-2.5 print:py-1.5"
                >
                  <InlineText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const MarkdownBlockList = ({
  blocks,
  imageAssets,
}: MarkdownBlockListProps) => (
  <div className="space-y-3 print:space-y-2">
    {blocks.map((block, index) => (
      <MarkdownBlockItem
        key={`${block.type}-${index}`}
        block={block}
        imageAssets={imageAssets}
      />
    ))}
  </div>
);
