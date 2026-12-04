import { AlertTriangleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BackupItem } from "@/lib/api";

interface RestoreConfirmDialogProps {
  sourceLabel: string | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const RestoreConfirmDialog = ({
  sourceLabel,
  isPending,
  onClose,
  onConfirm,
}: RestoreConfirmDialogProps) => (
  <Dialog
    open={sourceLabel !== null}
    onOpenChange={(open) => {
      if (!open && !isPending) {
        onClose();
      }
    }}
  >
    <DialogContent>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <AlertTriangleIcon className="text-destructive size-5 shrink-0" />
          Restore database from backup?
        </DialogTitle>
        <DialogDescription>
          This replaces all current orders, customers, stock, and menu data with{" "}
          <span className="text-foreground font-mono font-medium">
            {sourceLabel}
          </span>
          .
        </DialogDescription>
      </DialogHeader>

      <div className="border-destructive/30 bg-destructive/5 rounded-lg border p-3 text-sm">
        <p className="text-foreground font-medium">What happens next</p>
        <ul className="text-muted-foreground mt-1.5 list-disc space-y-1 pl-5">
          <li>
            The server enters maintenance mode while active requests finish.
          </li>
          <li>
            A <span className="text-foreground font-medium">pre-restore</span>{" "}
            backup of your current database is saved automatically before
            anything changes.
          </li>
          <li>
            After restore completes, every open browser reloads the restored
            data.
          </li>
        </ul>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={onConfirm}
        >
          {isPending ? "Restoring…" : "Replace current data"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

interface DeleteBackupDialogProps {
  backup: BackupItem | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const DeleteBackupDialog = ({
  backup,
  isPending,
  onClose,
  onConfirm,
}: DeleteBackupDialogProps) => (
  <Dialog
    open={backup !== null}
    onOpenChange={(open) => {
      if (!open && !isPending) {
        onClose();
      }
    }}
  >
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Delete backup?</DialogTitle>
        <DialogDescription>
          Permanently delete{" "}
          <span className="text-foreground font-mono font-medium">
            {backup?.name}
          </span>{" "}
          from the server. This cannot be undone.
        </DialogDescription>
      </DialogHeader>

      {backup?.kind === "pre-restore" && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-200">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>
            This is a <strong>pre-restore</strong> safety backup created before
            a previous restore. Delete it only if you are sure you no longer
            need that snapshot.
          </p>
        </div>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={onConfirm}
        >
          {isPending ? "Deleting…" : "Delete backup"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
