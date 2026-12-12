# Admin guide

This guide covers day-to-day admin tasks for kek: menu setup, business settings, backups, and server maintenance on `servo1`.
For fresh installs, server migrations, and disaster recovery, see the [Rebuild and migration runbook](../docs/REBUILD-AND-MIGRATION.md).
For everyday order and kitchen tasks, see [Mom's User Guide](../docs/USER-GUIDE.md).

## Menu, prices, boxes, and seasons

Open **Menu** from the sidebar to manage products, kitchen stock items, and seasons.

### Edit products, prices, and box contents

1. Open **Menu → Products**.
2. Click **Add product** to create a new product, or click **Edit** next to an existing product to rename it or change its category.
3. Click **Add variant** on a product to add a size or eggless option, or click **Edit** next to an existing variant to change its **Price (Rs.)** or kitchen components.
4. For an assorted box (such as **Assorted Sweets Box**), edit the variant's component list to change the stock items and gram or piece quantities packed in each box.
5. Use **Deactivate** instead of deleting when you want to hide an old product or variant from new orders while keeping past orders intact.
6. Open **Menu → Stock items** to add or edit kitchen stock items, set their unit (`g` or `pc`), link an eggless counterpart, or update reference prices used by **Suggest price**.

### Set up a new season (for example, Easter)

1. Open **Menu → Seasons** and click **Add season**.
2. Enter the season **Name** (for example, `Easter 2027`), **Order prefix** (for example, `EAST27`), and optional start and end dates, then click **Save season**.
3. Click **Menu variants** on the new season, select the variants to offer on that season's menu, and click **Save menu**.
4. Click **Set active** when the new season begins.
   Setting a season active makes it the default on **Prep**, **Reports**, and new orders whose due date falls outside other season date ranges.

## Business details and WhatsApp settings

1. Open **Settings** and find the **Business details** card.
2. Set **Business name** and **Business phone** (printed on packing slips).
3. Set **Payment details (optional)** for your UPI line (for example, `UPI: name@bank`), which appears in WhatsApp order summaries.
4. Set **WhatsApp header line (optional)** (leave blank to use the business name) and **WhatsApp footer line** (for example, `Thank you`).
5. Click **Save details**.

## Backups and restore

### Automatic and manual backups

- Automatic backups run daily at **03:00 IST** and at server startup if the newest backup is older than 24 hours.
- Backups are stored in `./data/backups/` on `servo1` as `kek-YYYY-MM-DD-HHMM-<kind>.db`.
- To take a manual backup before a big change, open **Settings → Backups** and click **Back up now**.

### Restore from the app

- **From the server list:** In **Settings → Backups**, click **Restore** on a backup and confirm.
- **From a downloaded file:** In **Settings → Restore from uploaded file**, choose a `.db` file and click **Restore uploaded file**.
- Every in-app restore verifies SQLite integrity and schema version first, saves a `pre-restore` backup of the current database, and reloads connected browsers automatically.

### Off-server copies on `fox2`

The Windows PC (`fox2`) pulls new backups daily into `D:\kek-backups` using `deploy/windows/pull-kek-backups.ps1` (setup in `deploy/windows/README.md`).
To check the latest pull on `fox2`, run in PowerShell:

```powershell
Get-Content D:\kek-backups\pull.log -Tail 10
Get-ChildItem D:\kek-backups\kek-*.db | Sort-Object LastWriteTime -Descending | Select-Object -First 5
```

Never copy `./data/kek.db`, `./data/kek.db-wal`, or `./data/kek.db-shm` directly while the container is running.

## Server maintenance (`servo1`)

Run these commands from `/home/rahul/projects/kek` on `servo1`.

### Release checklist

1. Add a plain-English entry at the top of `docs/CHANGELOG.md` with today's date (`## YYYY.MM.DD — Title`, or `## YYYY.MM.DD-2 — Title`, `-3`, and so on for additional releases on the same day).
2. Commit and push to `main`.
3. Rebuild on `servo1` with `docker compose up -d --build` (each build gets a fresh build ID automatically, prompting open devices to reload).

### Update and rebuild

```bash
git pull && docker compose up -d --build
```

### Check logs and container status

```bash
docker compose ps
docker compose logs -f
```

### Restart the app

```bash
docker compose restart
```

### Manual restore when the app does not start

Run this block in Bash.
If a move or copy fails, leave the container stopped and inspect `$SAVE_DIR` and `./data` before restarting.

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

### Check Tailscale Serve

Verify that Tailscale is publishing `http://localhost:3000` to your tailnet (`https://servo1.<your-tailnet>.ts.net/`):

```bash
tailscale serve status
```
