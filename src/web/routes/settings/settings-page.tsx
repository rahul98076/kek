import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2Icon,
  DatabaseBackupIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  HardDriveDownloadIcon,
  InfoIcon,
  RotateCcwIcon,
  Trash2Icon,
  UploadIcon,
  XCircleIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { z } from "zod";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, backupQueryKeys, menuQueryKeys, readApiError } from "@/lib/api";
import type { BackupItem, BackupStatusData } from "@/lib/api";
import { formatBytes, formatTimestamp } from "@/lib/format";
import {
  apiFetch,
  MaintenanceError,
  setMaintenanceMode,
} from "@/lib/maintenance";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { BACKUP_KINDS } from "../../../shared/backups";
import type { BackupKind } from "../../../shared/backups";
import { DeleteBackupDialog, RestoreConfirmDialog } from "./backup-dialogs";
import { BusinessDetailsCard } from "./business-details-card";

type RestoreTarget =
  | { kind: "existing"; name: string }
  | { kind: "upload"; file: File };

const restoreResponseSchema = z.object({
  restored: z.string(),
  generation: z.string(),
  preRestoreBackup: z.object({
    name: z.string(),
    kind: z.enum(BACKUP_KINDS),
    sizeBytes: z.number(),
    createdAt: z.number(),
  }),
});

const BACKUP_KIND_LABELS: Record<BackupKind, string> = {
  auto: "Auto",
  manual: "Manual",
  "pre-restore": "Pre-restore",
};

const BACKUP_KIND_STYLES: Record<BackupKind, string> = {
  auto: "border-border bg-muted/60 text-foreground",
  manual: "border-sky-500/30 bg-sky-500/10 text-sky-900 dark:text-sky-200",
  "pre-restore":
    "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200",
};

const BackupKindBadge = ({ kind }: { kind: BackupKind }) => (
  <Badge variant="outline" className={BACKUP_KIND_STYLES[kind]}>
    {BACKUP_KIND_LABELS[kind]}
  </Badge>
);

const buildExportHref = (
  kind: "orders" | "order-lines" | "payments",
  seasonId: string
): string => {
  const query =
    seasonId === "all" ? "" : `?seasonId=${encodeURIComponent(seasonId)}`;

  return `/api/exports/${kind}${query}`;
};

const getRestoreSourceLabel = (target: RestoreTarget | null): string | null => {
  if (target === null) {
    return null;
  }

  return target.kind === "existing" ? target.name : target.file.name;
};

const LastRestoreBanner = ({
  lastRestore,
}: {
  lastRestore: NonNullable<BackupStatusData["lastRestore"]>;
}) => (
  <div
    className={
      lastRestore.ok
        ? "border-border bg-card flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm"
        : "border-destructive/30 bg-destructive/5 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm"
    }
  >
    {lastRestore.ok ? (
      <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
    ) : (
      <XCircleIcon className="text-destructive mt-0.5 size-4 shrink-0" />
    )}
    <div className="min-w-0">
      <p className="font-medium">
        {lastRestore.ok ? "Last restore succeeded" : "Last restore failed"}
      </p>
      <p className="text-muted-foreground mt-0.5 text-xs break-all">
        Source: <span className="font-mono">{lastRestore.source}</span> ·{" "}
        {formatTimestamp(lastRestore.at)}
      </p>
      {lastRestore.error !== null && (
        <p className="text-destructive mt-1 text-xs">{lastRestore.error}</p>
      )}
    </div>
  </div>
);

interface BackupListContentProps {
  backups: BackupItem[];
  isPending: boolean;
  isBusy: boolean;
  onRestore: (name: string) => void;
  onDelete: (backup: BackupItem) => void;
}

const BackupListContent = ({
  backups,
  isPending,
  isBusy,
  onRestore,
  onDelete,
}: BackupListContentProps) => {
  if (isPending) {
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">
        Loading backups…
      </p>
    );
  }

  if (backups.length === 0) {
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">
        No backups yet. Click &quot;Back up now&quot; to create one.
      </p>
    );
  }

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-border text-muted-foreground border-b text-left text-xs font-medium">
              <th className="py-2 pr-3">File</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Size</th>
              <th className="px-3 py-2">Created (IST)</th>
              <th className="py-2 pl-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {backups.map((backup) => (
              <tr key={backup.name}>
                <td className="py-2.5 pr-3 font-mono text-xs">{backup.name}</td>
                <td className="px-3 py-2.5">
                  <BackupKindBadge kind={backup.kind} />
                </td>
                <td className="text-muted-foreground px-3 py-2.5 whitespace-nowrap">
                  {formatBytes(backup.sizeBytes)}
                </td>
                <td className="text-muted-foreground px-3 py-2.5 whitespace-nowrap">
                  {formatTimestamp(backup.createdAt)}
                </td>
                <td className="py-2.5 pl-3">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button type="button" variant="outline" size="sm" asChild>
                      <a
                        href={`/api/backups/${encodeURIComponent(backup.name)}/download`}
                        download={backup.name}
                      >
                        <DownloadIcon className="size-3.5" />
                        Download
                      </a>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => {
                        onRestore(backup.name);
                      }}
                    >
                      <RotateCcwIcon className="size-3.5" />
                      Restore
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Delete ${backup.name}`}
                      disabled={isBusy}
                      onClick={() => {
                        onDelete(backup);
                      }}
                    >
                      <Trash2Icon className="size-3.5" />
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {backups.map((backup) => (
          <div
            key={backup.name}
            className="border-border rounded-lg border p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 font-mono text-xs font-medium break-all">
                {backup.name}
              </p>
              <BackupKindBadge kind={backup.kind} />
            </div>
            <p className="text-muted-foreground mt-1.5 text-xs">
              {formatBytes(backup.sizeBytes)} ·{" "}
              {formatTimestamp(backup.createdAt)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                asChild
              >
                <a
                  href={`/api/backups/${encodeURIComponent(backup.name)}/download`}
                  download={backup.name}
                >
                  <DownloadIcon className="size-3.5" />
                  Download
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                disabled={isBusy}
                onClick={() => {
                  onRestore(backup.name);
                }}
              >
                <RotateCcwIcon className="size-3.5" />
                Restore
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                aria-label={`Delete ${backup.name}`}
                disabled={isBusy}
                onClick={() => {
                  onDelete(backup);
                }}
              >
                <Trash2Icon className="size-3.5" />
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
};

const runRestoreRequest = async (target: RestoreTarget) => {
  setMaintenanceMode(true);

  if (target.kind === "existing") {
    const response = await api.api.backups.restore.$post({
      json: { name: target.name },
    });

    if (!response.ok) {
      throw new Error(await readApiError(response, "Restore failed"));
    }

    return await response.json();
  }

  const formData = new FormData();
  formData.append("file", target.file);

  const response = await apiFetch("/api/backups/restore-upload", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await readApiError(response, "Restore failed"));
  }

  return restoreResponseSchema.parse(await response.json());
};

export const SettingsPage = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(
    null
  );

  const [deleteTarget, setDeleteTarget] = useState<BackupItem | null>(null);
  const [exportSeasonId, setExportSeasonId] = useState<string>("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const backupsQuery = useQuery({
    queryKey: backupQueryKeys.list,
    queryFn: async () => {
      const response = await api.api.backups.$get();

      if (!response.ok) {
        throw new Error(await readApiError(response, "Failed to load backups"));
      }

      return await response.json();
    },
  });

  const statusQuery = useQuery({
    queryKey: backupQueryKeys.status,
    queryFn: async () => {
      const response = await api.api.backups.status.$get();

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Failed to load backup status")
        );
      }

      return await response.json();
    },
  });

  const seasonsQuery = useQuery({
    queryKey: menuQueryKeys.seasons,
    queryFn: async () => {
      const response = await api.api.seasons.$get();

      if (!response.ok) {
        throw new Error(await readApiError(response, "Failed to load seasons"));
      }

      return await response.json();
    },
  });

  const createBackupMutation = useMutation({
    mutationFn: async () => {
      const response = await api.api.backups.$post();

      if (!response.ok) {
        throw new Error(await readApiError(response, "Backup failed"));
      }

      return await response.json();
    },
    onSuccess: (data) => {
      setActionError(null);
      setNotice(`Created backup ${data.backup.name}.`);
      void queryClient.invalidateQueries({ queryKey: backupQueryKeys.list });
    },
    onError: (error) => {
      if (error instanceof MaintenanceError) {
        return;
      }

      setNotice(null);
      setActionError(error instanceof Error ? error.message : "Backup failed");
    },
  });

  const deleteBackupMutation = useMutation({
    mutationFn: async (name: string) => {
      const response = await api.api.backups[":name"].$delete({
        param: { name },
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Failed to delete backup")
        );
      }

      return await response.json();
    },
    onSuccess: (data) => {
      setDeleteTarget(null);
      setActionError(null);
      setNotice(`Deleted backup ${data.deleted}.`);
      void queryClient.invalidateQueries({ queryKey: backupQueryKeys.list });
    },
    onError: (error) => {
      setDeleteTarget(null);

      if (error instanceof MaintenanceError) {
        return;
      }

      setNotice(null);
      setActionError(
        error instanceof Error ? error.message : "Failed to delete backup"
      );
    },
  });

  const restoreMutation = useMutation({
    mutationFn: runRestoreRequest,
    onSuccess: (data) => {
      setRestoreTarget(null);
      setSelectedFile(null);

      if (fileInputRef.current !== null) {
        fileInputRef.current.value = "";
      }

      setActionError(null);
      setNotice(
        `Restored ${data.restored}. Pre-restore backup saved as ${data.preRestoreBackup.name}.`
      );
      void queryClient.invalidateQueries({ queryKey: backupQueryKeys.all });
    },
    onError: (error) => {
      setRestoreTarget(null);

      if (error instanceof MaintenanceError) {
        return;
      }

      setNotice(null);
      setActionError(error instanceof Error ? error.message : "Restore failed");
      void queryClient.invalidateQueries({ queryKey: backupQueryKeys.status });
    },
    onSettled: () => {
      setMaintenanceMode(false);
    },
  });

  const backups = backupsQuery.data?.backups ?? [];
  const lastRestore = statusQuery.data?.lastRestore ?? null;
  const seasons = seasonsQuery.data?.seasons ?? [];
  const restoreSourceLabel = getRestoreSourceLabel(restoreTarget);

  const isBusy = restoreMutation.isPending || deleteBackupMutation.isPending;

  const listErrorMessage =
    backupsQuery.error instanceof Error &&
    !(backupsQuery.error instanceof MaintenanceError)
      ? backupsQuery.error.message
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Business details, automatic and manual backups, safe restore, and CSV
          exports.
        </p>
      </div>

      <BusinessDetailsCard />

      {notice !== null && (
        <output className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-950 dark:text-emerald-200">
          <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </output>
      )}

      {actionError !== null && <ErrorBanner message={actionError} />}
      {listErrorMessage !== null && <ErrorBanner message={listErrorMessage} />}
      {lastRestore !== null && <LastRestoreBanner lastRestore={lastRestore} />}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <DatabaseBackupIcon className="size-4 shrink-0" />
              Backups
            </CardTitle>
            <CardDescription className="mt-1">
              Automatic backups run daily at 03:00 IST and at server start if
              the newest backup is older than 24 hours.
            </CardDescription>
          </div>
          <Button
            type="button"
            className="w-full sm:w-auto"
            disabled={
              createBackupMutation.isPending || restoreMutation.isPending
            }
            onClick={() => {
              setNotice(null);
              setActionError(null);
              createBackupMutation.mutate();
            }}
          >
            <HardDriveDownloadIcon className="size-4" />
            {createBackupMutation.isPending ? "Backing up…" : "Back up now"}
          </Button>
        </CardHeader>
        <CardContent>
          <BackupListContent
            backups={backups}
            isPending={backupsQuery.isPending}
            isBusy={isBusy}
            onRestore={(name) => {
              setRestoreTarget({ kind: "existing", name });
            }}
            onDelete={(backup) => {
              setDeleteTarget(backup);
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UploadIcon className="size-4 shrink-0" />
            Restore from uploaded file
          </CardTitle>
          <CardDescription>
            Upload a previously downloaded kek SQLite backup file (up to 200
            MB). The server validates integrity and schema version before
            replacing data.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="backup-upload-input">Backup file (.db)</Label>
              <Input
                ref={fileInputRef}
                id="backup-upload-input"
                type="file"
                accept=".db,.sqlite,.sqlite3,application/x-sqlite3,application/vnd.sqlite3"
                disabled={restoreMutation.isPending}
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setSelectedFile(file);
                }}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              disabled={selectedFile === null || restoreMutation.isPending}
              onClick={() => {
                if (selectedFile !== null) {
                  setRestoreTarget({ kind: "upload", file: selectedFile });
                }
              }}
            >
              <RotateCcwIcon className="size-4" />
              Restore uploaded file
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheetIcon className="size-4 shrink-0" />
            CSV export
          </CardTitle>
          <CardDescription>
            Download plain-text CSV files formatted for Excel (UTF-8 with BOM).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="export-season-select">Season</Label>
            <select
              id="export-season-select"
              value={exportSeasonId}
              onChange={(event) => {
                setExportSeasonId(event.target.value);
              }}
              className="border-input bg-background ring-offset-background focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="all">All seasons</option>
              {seasons.map((season) => (
                <option key={season.id} value={String(season.id)}>
                  {season.name} ({season.orderPrefix})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button type="button" variant="outline" asChild>
              <a href={buildExportHref("orders", exportSeasonId)} download>
                <DownloadIcon className="size-4" />
                Orders CSV
              </a>
            </Button>
            <Button type="button" variant="outline" asChild>
              <a href={buildExportHref("order-lines", exportSeasonId)} download>
                <DownloadIcon className="size-4" />
                Order lines CSV
              </a>
            </Button>
            <Button type="button" variant="outline" asChild>
              <a href={buildExportHref("payments", exportSeasonId)} download>
                <DownloadIcon className="size-4" />
                Payments CSV
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <InfoIcon className="size-4 shrink-0" />
            Off-server copy and manual restore
          </CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-3 text-sm">
          <div>
            <p className="text-foreground font-medium">Off-server copy</p>
            <p className="mt-1">
              Backups on the same disk do not survive a disk failure. Copy{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                ./data/backups
              </code>{" "}
              to another machine. The Windows PC pulls new backups daily with{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                deploy/windows/pull-kek-backups.ps1
              </code>{" "}
              into{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                D:\kek-backups
              </code>{" "}
              (setup in{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                deploy/windows/README.md
              </code>
              ). Never copy{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                kek.db
              </code>
              ,{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                kek.db-wal
              </code>
              , or{" "}
              <code className="bg-muted rounded px-1 py-0.5 text-xs">
                kek.db-shm
              </code>{" "}
              directly while the app runs.
            </p>
          </div>

          <div>
            <p className="text-foreground font-medium">
              Manual restore (when the app will not start)
            </p>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              <li>Stop the container.</li>
              <li>
                Copy a finished backup file from{" "}
                <code className="bg-muted rounded px-1 py-0.5 text-xs">
                  ./data/backups
                </code>{" "}
                to{" "}
                <code className="bg-muted rounded px-1 py-0.5 text-xs">
                  ./data/kek.db
                </code>
                .
              </li>
              <li>
                Delete{" "}
                <code className="bg-muted rounded px-1 py-0.5 text-xs">
                  ./data/kek.db-wal
                </code>{" "}
                and{" "}
                <code className="bg-muted rounded px-1 py-0.5 text-xs">
                  ./data/kek.db-shm
                </code>
                .
              </li>
              <li>Start the container.</li>
            </ol>
          </div>
        </CardContent>
      </Card>

      <RestoreConfirmDialog
        sourceLabel={restoreSourceLabel}
        isPending={restoreMutation.isPending}
        onClose={() => {
          setRestoreTarget(null);
        }}
        onConfirm={() => {
          if (restoreTarget !== null) {
            restoreMutation.mutate(restoreTarget);
          }
        }}
      />

      <DeleteBackupDialog
        backup={deleteTarget}
        isPending={deleteBackupMutation.isPending}
        onClose={() => {
          setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget !== null) {
            deleteBackupMutation.mutate(deleteTarget.name);
          }
        }}
      />
    </div>
  );
};
