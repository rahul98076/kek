# Rebuild and migration runbook

This runbook gives step-by-step instructions to rebuild, move, or recover kek in every common scenario.
Keep your off-server backups in `D:\kek-backups` on the Windows PC so you can always recover your data even if the server fails.

## Scenarios

1. [Fresh Linux server install from scratch](#1-fresh-linux-server-install-from-scratch)
2. [Migrate kek to a new server](#2-migrate-kek-to-a-new-server)
3. [Disaster recovery after total server loss](#3-disaster-recovery-after-total-server-loss)
4. [Recover in place when kek does not start](#4-recover-in-place-when-kek-does-not-start)
5. [Update kek or roll back an update](#5-update-kek-or-roll-back-an-update)
6. [Move or rebuild the Windows backup PC](#6-move-or-rebuild-the-windows-backup-pc)
7. [Set up a phone (Tailscale, AdGuard DNS, and Home Screen app)](#7-set-up-a-phone-tailscale-adguard-dns-and-home-screen-app)
8. [Run locally without Docker (development)](#8-run-locally-without-docker-development)

---

## 1. Fresh Linux server install from scratch

Use this on a fresh Ubuntu or Debian Linux machine.

### Install Git and Docker Engine

```bash
sudo apt update
sudo apt install -y git ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
sudo systemctl enable --now docker
```

Log out and log back in so your user picks up the `docker` group, then check:

```bash
docker ps
```

### Install Tailscale and enable HTTPS Serve

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

In the Tailscale admin console under **DNS**, ensure **MagicDNS** and **HTTPS Certificates** are enabled.
Then publish port `3000` over HTTPS on your tailnet:

```bash
sudo tailscale serve --bg 3000
tailscale serve status
```

Note the printed HTTPS URL (`https://<hostname>.<your-tailnet>.ts.net/`).

### Clone and start kek

```bash
mkdir -p ~/projects
cd ~/projects
git clone https://github.com/rahul98076/kek.git
cd kek
docker compose up -d --build
```

Check that the container is healthy and serves requests:

```bash
docker compose ps
curl http://127.0.0.1:3000/api/health
```

On an empty `./data` directory, kek creates `./data/kek.db`, runs migrations, seeds the starter menu, and writes an initial automatic backup in `./data/backups/`.
If you are keeping this fresh install for real use, open **Settings** in the browser and fill in your business details, phone, and WhatsApp footer.

---

## 2. Migrate kek to a new server

Use this when moving kek from an old working server to a new server without losing orders, menu edits, or settings.

### Step 1: Take a clean backup on the old server

1. Open kek on the old server and go to **Settings → Backups**.
2. Click **Back up now** and wait for the manual backup to appear in the list.
3. Click **Download** on that backup (or copy the newest `.db` file from `./data/backups/`).
   Never copy `kek.db`, `kek.db-wal`, or `kek.db-shm` directly while kek is running.
4. Stop the old container so no one enters orders on the old machine while you switch:

   ```bash
   cd ~/projects/kek
   docker compose down
   sudo tailscale serve --https=443 off
   ```

### Step 2: Set up kek on the new server

Follow [Scenario 1](#1-fresh-linux-server-install-from-scratch) on the new server until `curl http://127.0.0.1:3000/api/health` returns `{"ok":true}`.

### Step 3: Restore your backup on the new server

1. Open the new server's kek URL (`https://<new-server>.<your-tailnet>.ts.net/settings`).
2. Under **Restore from uploaded file**, upload the `.db` backup from Step 1 and confirm.
3. Wait for the page to reload, then verify your orders, menu, stock, and business settings.

### Step 4: Update off-server backups and phones

- On the Windows PC (`fox2`), if the server username, hostname, or repo path changed, update the scheduled task with `-Server user@new-host` and `-RemoteDir /path/to/kek/data/backups` (see [Scenario 6](#6-move-or-rebuild-the-windows-backup-pc)).
- On each phone, if the hostname changed, open the new `https://<new-server>.<your-tailnet>.ts.net/` URL and re-install the Home Screen app.

---

## 3. Disaster recovery after total server loss

Use this if the server disk dies or the server cannot boot.
Your data is safe in `D:\kek-backups` on the Windows PC (`fox2`).

1. Build a replacement server using [Scenario 1](#1-fresh-linux-server-install-from-scratch).
2. On the Windows PC, open `D:\kek-backups` and locate the newest `kek-YYYY-MM-DD-HHMM-*.db` file.
3. Open the new server's kek URL and go to **Settings → Restore from uploaded file**.
4. Upload that `.db` file and confirm the restore.
5. Check **Orders**, **Prep**, **Inventory**, **Menu**, and **Settings** to confirm your latest orders and settings are back.
6. Update the Windows scheduled task on `fox2` if the server hostname or user changed, and run one test pull (`Start-ScheduledTask -TaskName "kek backup pull"`).

---

## 4. Recover in place when kek does not start

Use this if the container crashes on startup or the live database file is damaged on an existing server.

1. Check the container logs first:

   ```bash
   cd ~/projects/kek
   docker compose logs --tail 50
   ```

2. Pick a finished backup file from `./data/backups/` (or copy the newest `.db` file from `D:\kek-backups` on `fox2` to the server).
3. Run this fail-fast Bash block to stop kek, move the broken files into a timestamped folder, copy the backup into `./data/kek.db`, and start kek again:

   ```bash
   (
     set -euo pipefail
     BACKUP=./data/backups/kek-YYYY-MM-DD-0300-auto.db
     test -s "$BACKUP"
     docker compose down
     SAVE_DIR="./data/before-manual-restore-$(date +%Y%m%d-%H%M%S)"
     mkdir "$SAVE_DIR"
     for f in ./data/kek.db ./data/kek.db-wal ./data/kek.db-shm; do
       if [ -e "$f" ]; then mv -n "$f" "$SAVE_DIR/"; fi
     done
     cp "$BACKUP" ./data/kek.db
     docker compose up -d
     docker compose logs --tail 30
   )
   ```

   If any command stops partway, leave the container stopped and inspect `$SAVE_DIR` and `./data` before starting it again.

4. Confirm `curl http://127.0.0.1:3000/api/health` returns `{"ok":true}` and check your orders in the browser.

---

## 5. Update kek or roll back an update

### Normal update

1. Open **Settings → Backups** and click **Back up now** before updating.
2. Pull and rebuild on the server:

   ```bash
   cd ~/projects/kek
   git pull
   docker compose up -d --build
   docker compose ps
   ```

   Your `./data` directory stays intact across rebuilds, and migrations run automatically at startup.

### Roll back a bad update

1. Check recent commits and pick the previous good commit hash:

   ```bash
   cd ~/projects/kek
   git log --oneline -10
   ```

2. Stop kek, check out the earlier commit, and rebuild:

   ```bash
   docker compose down
   git checkout <good-commit-hash>
   docker compose up -d --build
   ```

3. If the newer version ran a database migration that the older code does not understand, restore the backup you took in step 1 using [Scenario 4](#4-recover-in-place-when-kek-does-not-start).
4. When you are ready to return to `main`, run `git checkout main`.

---

## 6. Move or rebuild the Windows backup PC

Use this when setting up `fox2` again or moving off-server backups to a different Windows PC.
Full details live in [deploy/windows/README.md](../deploy/windows/README.md).

1. Install Tailscale on the Windows PC and sign in to your tailnet.
2. Verify OpenSSH is available (`ssh -V`) and that passwordless SSH works:

   ```powershell
   ssh -o BatchMode=yes rahul@servo1 echo ok
   ```

   If you are on a new PC without an SSH key yet, generate one (`ssh-keygen -t ed25519`), add the public key (`$HOME\.ssh\id_ed25519.pub`) to `~/.ssh/authorized_keys` on the server, and if you set a passphrase, enable `ssh-agent` and run `ssh-add`.

3. Create `D:\kek-backups` and download the pull script:

   ```powershell
   New-Item -ItemType Directory -Force D:\kek-backups
   Invoke-WebRequest https://raw.githubusercontent.com/rahul98076/kek/main/deploy/windows/pull-kek-backups.ps1 -OutFile D:\kek-backups\pull-kek-backups.ps1
   ```

4. If migrating from an older Windows PC, copy the existing `.db` files into `D:\kek-backups` to keep historical backups.
5. Run the script once by hand and confirm it prints `OK: ...`:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File D:\kek-backups\pull-kek-backups.ps1
   ```

6. Register the daily + logon scheduled task:

   ```powershell
   Unregister-ScheduledTask -TaskName "kek backup pull" -Confirm:$false -ErrorAction SilentlyContinue
   $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "D:\kek-backups\pull-kek-backups.ps1"'
   $daily = New-ScheduledTaskTrigger -Daily -At 10:00
   $logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
   $logon.Delay = "PT2M"
   $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
   Register-ScheduledTask -TaskName "kek backup pull" -Action $action -Trigger $daily, $logon -Settings $settings -Description "Copy kek backups from servo1"
   ```

7. Trigger one test run and check the log:

   ```powershell
   Start-ScheduledTask -TaskName "kek backup pull"
   Start-Sleep 10
   Get-Content D:\kek-backups\pull.log -Tail 3
   ```

---

## 7. Set up a phone (Tailscale, AdGuard DNS, and Home Screen app)

1. Install the **Tailscale** app on the phone and sign in to your tailnet.
2. **Android Private DNS note:** If the phone has **Settings → Network & internet → Private DNS** set to a custom hostname (such as `dns.adguard.com`), change it to **Automatic** or **Off**.
   Custom Private DNS hostnames conflict with Tailscale DNS and cause a "no internet" failure.
3. **Keeping AdGuard ad blocking with Tailscale:** In the Tailscale admin console under **DNS → Nameservers**, add AdGuard's custom nameservers (`94.140.14.14`, `94.140.15.15`, `2a10:50c0::ad1:ff`, `2a10:50c0::ad2:ff`) and enable **Override DNS servers** while keeping **MagicDNS** enabled.
   Ensure **Use Tailscale DNS** is enabled in the phone's Tailscale app.
4. Open `https://<server>.<your-tailnet>.ts.net/` in Chrome (Android) or Safari (iPhone).
5. Install kek to the Home Screen:
   - **Android (Chrome):** Menu (`⋮`) → **Add to Home screen** → **Install**.
   - **iPhone (Safari):** **Share** → **Add to Home Screen** → **Add**.

---

## 8. Run locally without Docker (development)

Use this to develop, edit code, or run checks directly on Linux without Docker.

1. Install Bun:

   ```bash
   curl -fsSL https://bun.sh/install | bash
   ```

2. Install dependencies and start the dev servers:

   ```bash
   cd ~/projects/kek
   bun install
   bun run dev
   ```

   The Hono API runs on `http://localhost:3000` and the Vite dev server proxies `/api` on `http://localhost:5173`.
   To test against a throwaway database without touching `./data/kek.db`, set `KEK_DB_PATH=/tmp/kek-dev.db`.

3. Run verification before committing:

   ```bash
   bun run check
   bun run typecheck
   bun test
   bun run build
   ```

4. **Older CPU note:** `package.json` pins `oxlint@1.94.0`, `oxfmt@0.79.0`, and `ultracite@8.3.1` because newer Oxlint prebuilt binaries crash with `SIGILL` on CPUs without AVX2/BMI2 (such as Intel Sandy Bridge / Ivy Bridge).
   Do not upgrade those three packages on older hardware until upstream `oxc-project/oxc#30164` is fixed.
