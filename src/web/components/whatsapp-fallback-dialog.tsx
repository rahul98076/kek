import { ExternalLinkIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { WhatsAppFallbackState } from "@/lib/use-whatsapp-copy";

interface WhatsAppFallbackDialogProps {
  fallback: WhatsAppFallbackState | null;
  onClose: () => void;
}

export const WhatsAppFallbackDialog = ({
  fallback,
  onClose,
}: WhatsAppFallbackDialogProps) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const open = fallback !== null;

  useEffect(() => {
    if (!open) {
      return () => {
        // Dialog closed; nothing to cancel.
      };
    }

    const frameId = requestAnimationFrame(() => {
      const element = textareaRef.current;

      if (element !== null) {
        element.focus();
        element.select();
        element.setSelectionRange(0, element.value.length);
      }
    });

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [open]);

  if (fallback === null) {
    return null;
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Copy WhatsApp summary ({fallback.orderNo})</DialogTitle>
          <DialogDescription>
            Automatic clipboard copy was blocked by the browser. The text below
            is selected so you can copy it manually.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          ref={textareaRef}
          readOnly
          value={fallback.text}
          rows={12}
          aria-label="WhatsApp order summary text"
          className="font-mono text-xs"
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />

        <DialogFooter className="gap-2 sm:justify-between">
          {fallback.whatsappUrl === null ? (
            <div />
          ) : (
            <Button asChild variant="outline">
              <a
                href={fallback.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLinkIcon className="size-4" />
                Open in WhatsApp
              </a>
            </Button>
          )}
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
