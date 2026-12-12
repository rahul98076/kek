import { SparklesIcon } from "lucide-react";
import { Link } from "react-router";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InlineText } from "@/routes/help/markdown";

import type { ChangelogRelease } from "../../../shared/changelog";

interface WhatsNewDialogProps {
  open: boolean;
  releases: readonly ChangelogRelease[];
  onDismiss: () => void;
}

export const WhatsNewDialog = ({
  open,
  releases,
  onDismiss,
}: WhatsNewDialogProps) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen) {
        onDismiss();
      }
    }}
  >
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <SparklesIcon className="text-primary size-4 shrink-0" />
          <span>What&apos;s new in kek</span>
        </DialogTitle>
        <DialogDescription>Here is what changed recently.</DialogDescription>
      </DialogHeader>

      <div className="max-h-[55dvh] space-y-3 overflow-y-auto pr-1">
        {releases.map((release) => (
          <section
            key={release.version}
            className="border-border bg-muted/30 space-y-2 rounded-lg border p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-foreground text-sm font-semibold">
                {release.title}
              </h3>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground text-xs">
                  {release.dateLabel}
                </span>
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {release.version}
                </Badge>
              </div>
            </div>

            <ul className="text-foreground/90 list-disc space-y-1.5 pl-4 text-sm leading-relaxed">
              {release.items.map((item) => (
                <li key={item}>
                  <InlineText text={item} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <DialogFooter>
        <Button variant="outline" asChild>
          <Link to="/whats-new" onClick={onDismiss}>
            See all updates
          </Link>
        </Button>
        <Button type="button" onClick={onDismiss}>
          Got it
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
