import { SparklesIcon } from "lucide-react";
import { useEffect } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InlineText } from "@/routes/help/markdown";

import { CHANGELOG_RELEASES, markLatestChangelogSeen } from "./whats-new-data";

export const WhatsNewPage = () => {
  useEffect(() => {
    markLatestChangelogSeen();
  }, []);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <SparklesIcon className="text-primary size-5 shrink-0" />
          <h1 className="text-2xl font-semibold tracking-tight">
            What&apos;s new
          </h1>
        </div>
        <p className="text-muted-foreground text-sm">
          Recent improvements and updates to kek, newest first.
        </p>
      </div>

      <div className="space-y-4">
        {CHANGELOG_RELEASES.map((release, index) => (
          <Card key={release.version}>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{release.title}</CardTitle>
                  {index === 0 ? <Badge>Current</Badge> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-xs">
                    {release.dateLabel}
                  </span>
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {release.version}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="text-foreground/90 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
                {release.items.map((item) => (
                  <li key={item}>
                    <InlineText text={item} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
