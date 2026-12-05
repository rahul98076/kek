# Off-server backup copy on Windows

`pull-kek-backups.ps1` copies finished kek backups from the home server to a Windows PC over Tailscale.
The PC pulls, so it does not need to be on at 03:00.
It catches up whenever it runs.

## What the script does

- Lists `kek-*.db` files in `/home/rahul/projects/kek/data/backups` on `rahul@servo1` over SSH.
- Copies only files this PC does not have yet, into `C:\kek-backups`.
- Downloads to `<name>.part` first, checks the size, then renames, so a broken copy never looks finished.
- Skips half-written `*.db.tmp` files.
- Keeps every copy. Each backup is a few MB.
- Writes `C:\kek-backups\pull.log`.
- Shows a warning box when the newest copy on this PC is more than 3 days old.

## Requirements

- Tailscale running on the PC and on `servo1`.
- The built-in Windows OpenSSH client (`ssh -V` in PowerShell prints a version).
- An SSH key on the PC that can log in to `rahul@servo1` without typing anything.
  If the key has a passphrase, load it into the Windows `ssh-agent` service:

  ```powershell
  Get-Service ssh-agent | Set-Service -StartupType Automatic
  Start-Service ssh-agent
  ssh-add $HOME\.ssh\id_ed25519
  ```

## Setup

1. Create the folder and download the script into it:

   ```powershell
   New-Item -ItemType Directory -Force C:\kek-backups
   Invoke-WebRequest https://raw.githubusercontent.com/rahul98076/kek/main/deploy/windows/pull-kek-backups.ps1 -OutFile C:\kek-backups\pull-kek-backups.ps1
   ```

2. Check that SSH works without a prompt:

   ```powershell
   ssh -o BatchMode=yes rahul@servo1 echo ok
   ```

   It must print `ok`.
   If it asks a yes/no host key question, run it once without `-o BatchMode=yes` and answer `yes`.

3. Run the script once by hand:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File C:\kek-backups\pull-kek-backups.ps1
   ```

   It prints `OK: ... new copied.` and the backups appear in `C:\kek-backups`.

4. Schedule it daily at 10:00 and two minutes after you log in.
   Missed runs start as soon as the PC is on.

   ```powershell
   $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\kek-backups\pull-kek-backups.ps1"'
   $daily = New-ScheduledTaskTrigger -Daily -At 10:00
   $logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
   $logon.Delay = "PT2M"
   $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
   Register-ScheduledTask -TaskName "kek backup pull" -Action $action -Trigger $daily, $logon -Settings $settings -Description "Copy kek backups from servo1"
   ```

5. Test the scheduled task:

   ```powershell
   Start-ScheduledTask -TaskName "kek backup pull"
   Get-Content C:\kek-backups\pull.log -Tail 5
   ```

## Restore from a Windows copy

Open kek, go to **Settings**, find **Restore from uploaded file**, and upload a `.db` file from `C:\kek-backups`.
The app checks the file and keeps a pre-restore backup of the current data first.

## Options

Change the defaults with parameters, for example a different folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\kek-backups\pull-kek-backups.ps1 -LocalDir D:\kek-backups
```

Parameters: `-Server`, `-RemoteDir`, `-LocalDir`, `-WarnAfterDays`.
