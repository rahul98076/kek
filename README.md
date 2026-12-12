# kek

Order, kitchen prep, inventory, and payment tracker for Penny's Cakes.
Built with Bun, Hono, SQLite (Drizzle ORM), React, Vite, and Tailwind CSS, packaged in a single Docker container for home LAN and Tailscale use.

## Documentation wiki

| Guide                                                          | What it covers                                                                                                                                                                                                                                            |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [User guide (everyday use)](docs/USER-GUIDE.md)                | Step-by-step phone and desktop instructions for taking orders, prep, stock, packing, slips, WhatsApp, calendar, and reports. Also available inside the app at `/help` and as a [printable kitchen PDF](docs/user-guide/kek-user-guide.pdf).               |
| [What's new (changelog)](docs/CHANGELOG.md)                    | Plain-English release notes for every kek update, newest first. Also available inside the app at `/whats-new`.                                                                                                                                            |
| [Rebuild and migration runbook](docs/REBUILD-AND-MIGRATION.md) | Step-by-step procedures for fresh server installs, migrating to a new server, disaster recovery from `D:\kek-backups`, rolling back updates, moving the Windows backup PC, setting up new phones (with Tailscale and AdGuard DNS), and local development. |
| [Admin and operations guide](deploy/ADMIN-GUIDE.md)            | Managing the menu, box recipes, seasons (Christmas, Easter), business details, backups, and day-to-day Docker commands.                                                                                                                                   |
| [Windows off-server backups](deploy/windows/README.md)         | Setting up and scheduling `deploy/windows/pull-kek-backups.ps1` to copy finished backups onto a Windows PC (`D:\kek-backups`).                                                                                                                            |
| [Design document](DESIGN.md)                                   | Data model, status transition rules, integer math and rounding rules, SQLite locking, and architecture decisions.                                                                                                                                         |

## Features

- **Orders and customers:** Searchable, sortable orders list with filters, customer directory with autocomplete, per-season order numbers (`XMAS26-001`), duplicate-order warnings, and conflict checks when two devices edit at once.
- **Assorted and custom boxes:** Menu items and boxes break down into kitchen stock components, with a one-click eggless swap and a suggested custom box price.
- **Kitchen prep:** Aggregates what needs to be made per day across unpacked open orders, separating regular vs. eggless items and 1/2 kg vs. 1 kg cake tins.
- **Inventory and packing:** Tracks `Made → Packed → Picked up / Delivered`, batch logging, stock adjustments, cake size conversion, and edit-after-pack stock reconciliation.
- **Calendar, printing, and WhatsApp:** Month, week, day, and mobile list views, A4 packing slips and kitchen prep sheets, and one-tap WhatsApp order summaries.
- **Reports and installable app:** Billed, collected, outstanding, and cancelled-advance summaries, plus PWA install over Tailscale HTTPS.
- **Backup and restore:** Daily automatic integrity-checked SQLite backups (`VACUUM INTO`), manual download, safe in-app restore with maintenance mode and rollback, and CSV exports.

## Quick start (Docker)

```bash
git clone https://github.com/rahul98076/kek.git
cd kek
docker compose up -d --build
```

The app listens on port `3000` and stores its SQLite database and automatic backups in `./data`.
On first start with an empty database, kek applies migrations and seeds the starter menu.

Verify that the container is healthy:

```bash
curl http://localhost:3000/api/health
```

For HTTPS phone access over Tailscale, run:

```bash
sudo tailscale serve --bg 3000
```

There is no login screen, so never expose port `3000` to the public internet.

## Local development

Requires [Bun](https://bun.sh/).

```bash
bun install
bun run dev        # starts Hono API (:3000) and Vite web server (:5173)
```

Useful commands:

```bash
bun run check      # Ultracite lint + format check (Oxlint + Oxfmt)
bun run fix        # Auto-fix lint and formatting issues
bun run typecheck  # TypeScript strict check
bun test           # Domain math, prep, stock, backup, CSV, and parser tests
bun run build      # Build production web bundle into dist/web
```

For full rebuild, migration, and recovery steps, see [docs/REBUILD-AND-MIGRATION.md](docs/REBUILD-AND-MIGRATION.md).
