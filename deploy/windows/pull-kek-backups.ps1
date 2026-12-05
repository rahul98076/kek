# Pulls finished kek backups from the home server to this Windows PC.
# Runs on Windows PowerShell 5.1 (Windows 10). Keep this file ASCII-only.
# Setup and scheduling: see deploy/windows/README.md.

param(
  [string]$Server = "rahul@servo1",
  [string]$RemoteDir = "/home/rahul/projects/kek/data/backups",
  [string]$LocalDir = "D:\kek-backups",
  [int]$WarnAfterDays = 3
)

$ErrorActionPreference = "Stop"

# Matches finished backups only; half-written "*.db.tmp" files never match.
$BackupNamePattern = '^kek-\d{4}-\d{2}-\d{2}-\d{4}(-\d{2})?-(auto|manual|pre-restore)\.db$'
$LogPath = Join-Path $LocalDir "pull.log"
$SshOptions = @("-o", "BatchMode=yes", "-o", "ConnectTimeout=15")

function Write-Log([string]$Message) {
  $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
  Add-Content -Path $LogPath -Value $line
  Write-Output $line
}

function Get-RemoteBackups {
  # One line per file: "<size> <name>". Quoted pattern, so the remote shell never globs it.
  $command = "find '$RemoteDir' -maxdepth 1 -type f -name 'kek-*.db' -printf '%s %f\n'"
  $lines = & ssh @SshOptions $Server $command
  if ($LASTEXITCODE -ne 0) {
    throw "ssh to $Server failed (exit $LASTEXITCODE). Check Tailscale and your SSH key."
  }

  $backups = @()
  foreach ($line in $lines) {
    $parts = "$line".Trim().Split(" ", 2)
    if ($parts.Count -eq 2 -and $parts[1] -match $BackupNamePattern) {
      $backups += [pscustomobject]@{ Name = $parts[1]; Size = [int64]$parts[0] }
    }
  }
  return $backups
}

function Copy-RemoteBackup($Backup) {
  $target = Join-Path $LocalDir $Backup.Name
  $partial = "$target.part"
  if (Test-Path $partial) { Remove-Item $partial -Force }

  & scp @SshOptions -p -q "${Server}:$RemoteDir/$($Backup.Name)" $partial
  if ($LASTEXITCODE -ne 0) {
    if (Test-Path $partial) { Remove-Item $partial -Force }
    throw "scp failed for $($Backup.Name) (exit $LASTEXITCODE)."
  }

  $copiedSize = (Get-Item $partial).Length
  if ($copiedSize -ne $Backup.Size) {
    Remove-Item $partial -Force
    throw "Size mismatch for $($Backup.Name): expected $($Backup.Size), got $copiedSize."
  }

  Move-Item -Path $partial -Destination $target
}

function Show-Warning([string]$Message) {
  $shell = New-Object -ComObject WScript.Shell
  [void]$shell.Popup($Message, 0, "kek backups", 48)
}

New-Item -ItemType Directory -Force -Path $LocalDir | Out-Null

$failed = $false
try {
  $remote = @(Get-RemoteBackups)
  $missing = @($remote | Where-Object { -not (Test-Path (Join-Path $LocalDir $_.Name)) })
  foreach ($backup in $missing) {
    Copy-RemoteBackup $backup
    Write-Log "Copied $($backup.Name) ($($backup.Size) bytes)"
  }
  Write-Log ("OK: {0} on server, {1} new copied." -f $remote.Count, $missing.Count)
} catch {
  $failed = $true
  Write-Log "ERROR: $($_.Exception.Message)"
}

$newest = Get-ChildItem -Path $LocalDir -File |
  Where-Object { $_.Name -match $BackupNamePattern } |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if ($null -eq $newest) {
  Write-Log "WARNING: no kek backups in $LocalDir yet."
  Show-Warning "No kek backups have been copied to $LocalDir yet. Check $LogPath."
  exit 2
}

$ageDays = ((Get-Date) - $newest.LastWriteTime).TotalDays
if ($ageDays -gt $WarnAfterDays) {
  $message = "The newest kek backup on this PC is {0:N1} days old ({1}). Check that the server is on and see {2}." -f $ageDays, $newest.Name, $LogPath
  Write-Log "WARNING: $message"
  Show-Warning $message
  exit 2
}

if ($failed) { exit 1 }
exit 0
