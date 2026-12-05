import userGuideMarkdown from "@docs/USER-GUIDE.md?raw";
import { PrinterIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MarkdownBlockList } from "@/routes/help/markdown";
import {
  buildImageAssetMap,
  parseGuideDocument,
} from "@/routes/help/markdown-parser";

const GUIDE_IMAGE_MODULES = import.meta.glob<string>(
  "@docs/user-guide/images/*.png",
  {
    eager: true,
    import: "default",
  }
);

const GUIDE_IMAGE_ASSETS = buildImageAssetMap(GUIDE_IMAGE_MODULES);
const PARSED_GUIDE = parseGuideDocument(userGuideMarkdown);

export const HelpPage = () => (
  <div className="space-y-6 print:space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight print:text-2xl">
          {PARSED_GUIDE.title}
        </h1>
        {PARSED_GUIDE.introBlocks.length > 0 ? (
          <div className="text-muted-foreground text-sm print:text-black">
            <MarkdownBlockList
              blocks={PARSED_GUIDE.introBlocks}
              imageAssets={GUIDE_IMAGE_ASSETS}
            />
          </div>
        ) : null}
      </div>

      <Button
        type="button"
        variant="outline"
        className="print:hidden"
        onClick={() => {
          window.print();
        }}
      >
        <PrinterIcon className="size-4" />
        Print / Save PDF
      </Button>
    </div>

    <Card className="print:hidden">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Jump to a task</CardTitle>
      </CardHeader>
      <CardContent>
        <nav aria-label="User guide sections">
          <ol className="grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">
            {PARSED_GUIDE.sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-primary hover:bg-muted block rounded-md px-2 py-1 font-medium transition-colors hover:underline"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </CardContent>
    </Card>

    <div className="space-y-8 print:space-y-0">
      {PARSED_GUIDE.sections.map((section) => (
        <section
          key={section.id}
          id={section.id}
          className="kek-guide-section border-border bg-card scroll-mt-20 space-y-3 rounded-xl border p-4 sm:p-6 print:rounded-none print:border-0 print:bg-white print:p-0"
        >
          <h2 className="border-border border-b pb-2 text-lg font-semibold tracking-tight print:border-black print:pb-1 print:text-base">
            {section.title}
          </h2>
          <MarkdownBlockList
            blocks={section.blocks}
            imageAssets={GUIDE_IMAGE_ASSETS}
          />
        </section>
      ))}
    </div>
  </div>
);
