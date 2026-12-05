# kek — design document

Order, prep, and stock tracker for Penny's Cakes.
Two users (you and your mom), self-hosted on a Linux home server with Docker.
Access is over the home LAN and optionally over Tailscale.

## 1. Goals

- Record, edit, cancel, and complete customer orders.
- Show what needs to be made by each date, including the sweets inside assorted and custom boxes.
- Track finished stock through `Made → Packed → Picked up / Delivered`.
- Track money in rupees: totals, advances, partial payments, and balances.
- Support many seasons (Christmas, Easter, year-round) with an editable menu.
- Never lose data: automatic backups, manual download, and safe restore.

## 2. Non-goals

- No raw-ingredient tracking (flour, butter, sugar).
- No customer-facing ordering site.
- No login or user accounts.
- No internal cost or margin tracking (internal cost sheets are only used for box weights).
- No public internet exposure. Access is LAN or Tailscale only.

## 3. Tech stack

| Area                        | Choice                                                | Reason                                                                           |
| --------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| Runtime and package manager | Bun                                                   | Fast installs, runs TypeScript directly, built-in SQLite driver and test runner. |
| Language                    | TypeScript (`strict`)                                 | Type safety from database to UI.                                                 |
| API server                  | Hono on Bun                                           | Small, typed routes; serves the API and the built UI from one process.           |
| Database                    | SQLite via `bun:sqlite`                               | One file, no extra container, simple and reliable backups.                       |
| ORM and migrations          | Drizzle ORM + drizzle-kit                             | Typed schema, versioned SQL migrations.                                          |
| Validation                  | Zod                                                   | Shared schemas for forms and API payloads.                                       |
| UI                          | React + Vite                                          | Mature ecosystem for tables, calendars, and forms.                               |
| Routing and data            | React Router + TanStack Query                         | Simple routing; cached server data with automatic refresh.                       |
| Tables                      | TanStack Table                                        | Sort, filter, and search on any column.                                          |
| Calendar                    | FullCalendar (React, MIT core)                        | Month, week, and day views.                                                      |
| Styling and components      | Tailwind CSS + shadcn/ui                              | Responsive layouts and print styles.                                             |
| Lint and format             | Ultracite (Oxlint + Oxfmt backend)                    | Zero-config strict preset; writes agent rules to `AGENTS.md`.                    |
| Extra lint rules            | anti-slop Oxlint rules (Ultracite `anti-slop` preset) | Rejects unsafe casts and low-evidence TypeScript patterns.                       |
| Packaging                   | Docker + Docker Compose                               | One container, one data volume.                                                  |
| Mobile                      | PWA (installable web app)                             | Home-screen icon and full-screen mode on phones.                                 |

Tooling notes:

- Ultracite uses the Oxlint backend, and its bundled `anti-slop` preset enables the anti-slop rules in `oxlint.config.ts`. No vendored plugin copy is needed.
- Run `bun run check` to lint and check formatting, and `bun run fix` to auto-fix.
- `oxfmt.config.ts` sets `proseWrap: "preserve"` so Markdown keeps one sentence per line.
- **Version pins for old CPUs:** The home server CPU (Intel i3-2328M, Sandy Bridge) has no AVX2 or BMI2. `oxlint` 1.95+ crashes with `SIGILL` on such CPUs ([oxc#30164](https://github.com/oxc-project/oxc/issues/30164)). The project pins `oxlint@1.94.0`, `oxfmt@0.79.0`, and `ultracite@8.3.1` (the last Ultracite release whose rules exist in Oxlint 1.94). Lift the pins after the upstream fix ships.

## 4. Domain model

### 4.1 Core idea: sellable variants vs. stock items

The app separates **what customers buy** from **what the kitchen makes**.

- A **variant** is a sellable menu entry with a price (for example, `Marzipan 1/4 kg — Rs. 600`).
- A **stock item** is a thing the kitchen makes and counts (for example, `Marzipan` in grams).
- Every variant has a **component list** that says which stock items it uses.

Examples:

| Variant                   | Components                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Marzipan 1/4 kg           | 250 g Marzipan                                                                                                     |
| Marzipan (Eggless) 1/2 kg | 500 g Marzipan (Eggless)                                                                                           |
| Dark Fruit Rum Cake 1 kg  | 1 pc Dark Fruit Rum Cake 1 kg (square)                                                                             |
| Nevries 1 dozen           | 12 pc Nevries                                                                                                      |
| Assorted Box — Small      | 150 g Box Dark Fruit Cake, 50 g Marzipan, 75 g Guava Cheese, 75 g Jujubes, 50 g Plain Chocolates, 2 pc Nevries     |
| Assorted Box — Large      | 300 g Box Dark Fruit Cake, 100 g Marzipan, 200 g Guava Cheese, 150 g Jujubes, 100 g Plain Chocolates, 4 pc Nevries |

The prep view, inventory, and packing all work from components.
This makes plain items, assorted boxes, and custom boxes behave the same way.

### 4.2 Units

- Weights are stored as integer **grams**.
- Counts are stored as integer **pieces** (cakes, Nevries, brownie boxes, macaron boxes, wine bottles).
- Money is stored as integer **rupees**.
- Dates use the `Asia/Kolkata` time zone.

### 4.3 Seed stock items

| Group                       | Stock item                                                                                             | Unit         |
| --------------------------- | ------------------------------------------------------------------------------------------------------ | ------------ |
| Cakes, 1/2 kg rectangle bar | Dark Fruit Rum, Dark Fruit Rum (Eggless), Date & Walnut, Date & Walnut (Eggless), Light Fruit, Coconut | pc           |
| Cakes, 1 kg square          | Same six as above                                                                                      | pc           |
| Box cake                    | Box Dark Fruit Cake, Box Dark Fruit Cake (Eggless)                                                     | g            |
| Sweets                      | Marzipan, Marzipan (Eggless), Milkcream, Guava Cheese, Jujubes, Marshmallows                           | g            |
| Chocolates                  | Almond Rocks, Rum n Raisin, Plain Chocolates (box-only)                                                | g            |
| Pieces                      | Nevries                                                                                                | pc           |
| Baked treats                | Brownies (6 pc box), Macarons (6 pc box)                                                               | pc (boxes)   |
| Drinks                      | Black Raisin Wine 1 L                                                                                  | pc (bottles) |

Assorted boxes contain no Milkcream.
Box cake is baked as its own batch, separate from the 1/2 kg and 1 kg retail cakes.

### 4.4 Tables

**`seasons`**
`id, name ("Christmas 2026"), order_prefix ("XMAS26"), next_order_seq, starts_on, ends_on, is_active`

**`products`**
`id, name, category (cake | sweet | chocolate | baked | box | drink | other), notes, is_active`

**`variants`**
`id, product_id, label ("1/2 kg", "Small box"), price, is_eggless, is_active, sort_order`

**`variant_components`**
`variant_id, stock_item_id, quantity`

**`season_variants`**
`season_id, variant_id` — which variants appear on each season's menu.

**`stock_items`**
`id, name, unit (g | pc), is_eggless, group, is_active, eggless_counterpart_id (nullable), ref_price (nullable), ref_qty (nullable)`
`ref_price` per `ref_qty` units feeds the suggested custom box price (see 6.1).

**`customers`**
`id, name, phone (normalized, unique when present), alt_phone, address, notes, created_at`

**`orders`**
`id, order_no, idempotency_key (unique), season_id, customer_id, placed_on, due_on, due_time (nullable exact time), due_slot (nullable, e.g. Morning, Afternoon, Evening, or Night), fulfilment (pickup | delivery), delivery_address, delivery_partner (Wefast | Rapido | other | null), delivery_fee (nullable), delivery_fee_mode (on_bill | paid_to_rider | null), discount (nullable), status (open | completed | cancelled), special_requests, remarks, created_at, updated_at, cancelled_at`

- `order_no` uses a per-season prefix and running number, for example `XMAS26-042` or `EAST27-007`. The prefix is set on the season.
- Due date is required. Exact time and slot are both optional, and you can fill either or both.
- Discount and delivery fee are optional and default to empty (treated as 0).

**`order_lines`**
`id, order_id, variant_id (nullable for custom items), name_snapshot, quantity, unit_price, is_eggless, is_custom_box, notes, packed_at (nullable)`

**`order_line_components`**
`order_line_id, stock_item_id, quantity_per_unit`
Copied from the variant at order time, then editable per order.
Custom boxes and one-off items write their own components here.

**`payments`**
`id, order_id, amount, paid_on, method (cash | UPI | bank | other), note`

**`stock_movements`** (append-only ledger)
`id, stock_item_id, delta, reason (batch | pack | unpack | adjust | convert | restock_cancel), order_line_id (nullable), note, created_at`

**`settings`**
`key, value` — business name, phone, WhatsApp template, backup retention.

### 4.5 Snapshots and history

- Order lines copy the item name, price, and components at the moment of ordering.
- Later menu or price changes never alter old orders.
- Deleting menu items only deactivates them, so old orders stay readable.

## 5. Order lifecycle

### 5.1 Order status

```text
Confirmed ──► Packed ──► Completed (picked up / delivered)
    │            │
    └────────────┴──► Cancelled
```

- **Confirmed:** Order is saved. Advance payment is optional.
- **Packed:** Every line is packed.
- **Completed:** Customer picked up, or the delivery left.
- **Cancelled:** Kept for history. Hidden from prep and calendar by default.

#### Status transition rules

The database stores only `orders.status ∈ {open, completed, cancelled}`.
`Confirmed` and `Packed` are never stored. They are derived from the lines on every read:

```text
open + at least one line + every line has packed_at  → Packed
open + otherwise                                     → Confirmed
completed                                            → Completed
cancelled                                            → Cancelled
```

Because `Packed` is derived, the order status can never disagree with line-level `packed_at`.

| Action               | Allowed from                 | Result                                                                                                                                 |
| -------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Pack line / pack all | Confirmed, Packed            | Sets `packed_at`, writes `pack` movements. Shows Packed when the last line is packed.                                                  |
| Unpack line          | Confirmed, Packed            | Clears `packed_at`, writes `unpack` movements. Shows Confirmed again.                                                                  |
| Edit a packed line   | Confirmed, Packed            | Unpacks the line, applies the edit, leaves it unpacked. Order shows Confirmed.                                                         |
| Add a line           | Confirmed, Packed            | New line is unpacked. Order shows Confirmed.                                                                                           |
| Remove a line        | Confirmed, Packed            | Unpacks it first if packed, then deletes it. Status is derived from the remaining lines. An order needs at least one line.             |
| Mark completed       | Confirmed, Packed            | Sets `status = completed`. Completing an order with unpacked lines asks for confirmation and packs them first, so stock stays correct. |
| Reopen               | Completed                    | Sets `status = open`. Line `packed_at` values stay.                                                                                    |
| Cancel               | Confirmed, Packed, Completed | Sets `status = cancelled`. Asks whether to return packed stock (writes `restock_cancel` movements).                                    |
| Restore              | Cancelled                    | Sets `status = open`. Lines whose stock was returned are unpacked.                                                                     |

Edit locks:

- **Completed:** Items, quantities, and box contents are locked, because the goods have left the house. Prices, payments, fees, discount, notes, and remarks stay editable. To change items, reopen the order first.
- **Cancelled:** Only notes, remarks, and payments (for refunds) are editable. To change anything else, restore the order first.

Every status change and the related stock movements run in one database transaction.

Payment status is derived, never typed in:

- `Unpaid` when paid = 0.
- `Partial` when 0 < paid < total.
- `Paid` when paid ≥ total.

### 5.2 Stock flow (`Made → Packed → Picked up / Delivered`)

1. **Made:** You log a batch in Inventory (for example, `+2000 g Marzipan`). This adds a `batch` movement.
2. **Packed:** You tick a line (or the whole order) as packed. The app subtracts that line's components from stock with `pack` movements.
3. **Picked up / Delivered:** You mark the order completed. Stock does not change at this step.

Rules:

- Packing is allowed even when stock would go negative, but the app shows a warning. Real kitchens sometimes pack before logging the batch.
- Unpacking a line adds its components back with `unpack` movements.
- Cancelling a packed order asks: "Return packed items to stock?"
- **Convert** handles the worst case of cutting a 1 kg square into two 1/2 kg pieces: `-1 pc 1 kg` and `+2 pc 1/2 kg` in one action.
- **Adjust** fixes counts after a stock check (breakage, tasting, miscount) and requires a note.

### 5.3 Editing orders

- You can edit every field: customer, dates, items, quantities, prices, box contents, fees, discount, remarks, and special requests.
- Unit price on each line is editable. The menu price only fills the default.
- If you edit a line that is already packed, the app unpacks it first (returns its stock), applies the edit, and marks the line as not packed. You then repack it. This keeps stock counts correct. See the status transition rules in 5.1.
- Every save records `updated_at`.
- **Two people editing at once:** The edit form sends the `updated_at` value it loaded. If the order changed since then, the server rejects the save with `409 Conflict`. The app shows "This order was changed on another device" and reloads the latest version.

### 5.4 Deleting orders

- **Cancel** is the default action and keeps history.
- **Delete** is available for mistakes (such as a test or duplicate entry). It asks for confirmation, reverses any pack movements, and removes the order and its payments.

### 5.5 Duplicate check

Before saving a new order, the app looks for non-cancelled orders where:

- The same customer (matched by phone, or by name when no phone) has an order due on the same date, or
- The same customer placed an order with the same items in the last 3 days.

If it finds a match, it shows the existing order with three choices: open the existing order, save as a separate order, or go back.

Scope and rules:

- The check is a **warning only**. It never blocks a save. Repeat customers with several orders on one day save in one extra tap, and each order gets its own number.
- The check runs on create, and on edit only when the customer or due date changes.
- **Phone match:** Digits only, then the last 10 digits (strips `+91`, `0`, spaces, and dashes).
- **Name match:** Trimmed, lowercase, repeated spaces collapsed.
- **Same items:** The same set of variants with the same quantities. Prices and notes are ignored. "Last 3 days" uses `placed_on`.
- **Double-submit guard:** The order form generates one idempotency key per new order. If the server receives a second create with the same key (for example, a double tap on a slow phone), it returns the first order instead of creating another.
- **Order numbers:** Assigned inside the create transaction from `seasons.next_order_seq`. Numbers are never reused, so a deleted order leaves a gap.

### 5.6 Boxes

- **Assorted box:** Pick `Small` or `Large`. The app copies the standard component list onto the line.
- **Custom box:** Start empty or from a template. Add stock items and amounts. Set the price by hand, or use a suggested price.
- **Eggless swap:** One button replaces every component that has an eggless counterpart (Box Dark Fruit Cake, Marzipan) with the eggless version.
- Box contents are editable per order line.

## 6. Money

```text
Subtotal  = Σ (quantity × unit_price)
Total     = Subtotal − discount + delivery_fee (only when mode is on_bill)
Paid      = Σ payments.amount
Balance   = Total − Paid
```

- Advance is just the first payment. Long-time clients can have zero advance.
- Payments are a list, so you can record an advance, then the balance on pickup.

### 6.1 Integer and rounding rules

All stored amounts are integers: rupees, grams, and pieces.
No floating-point values are stored or summed.

- **Quantities:** Line quantity is an integer ≥ 1. Component amounts are integers ≥ 1.
- **Prices:** Unit price is an integer ≥ 0 (0 allows a free gift item).
- **Discount:** Integer rupees, from 0 up to the subtotal, so the total is never negative. If a discount is typed as a percentage, the app converts it to rupees once at entry (round half up) and stores only the rupee amount.
- **Delivery fee:** Integer rupees ≥ 0.
- **Overpayment:** Balance can go below 0. The order then shows "Paid" with "Overpaid by Rs. X".
- **Splitting grams across items** (for example, a custom box that splits a weight between Almond Rocks and Rum n Raisin): each item gets `floor(total ÷ n)` grams, and the leftover grams go 1 g each to items in their listed order. Example: 75 g split 2 ways → 38 g and 37 g. The parts always add up to the original total.
- **Suggested custom box price:** Each stock item has an optional reference price (for example, Rs. 1,550 per 1000 g). The app multiplies all components first, divides once at the end, and rounds half up to the nearest rupee. The suggestion only fills the price field, which you can change.
- **Display only:** Grams of 1000 or more can show as kg with up to 2 decimals (for example, `2.35 kg`). This formatting never feeds back into calculations.

## 7. Screens

### 7.1 Orders list (home)

- Columns: order no, customer, phone, due date and slot, items summary, total, paid, balance, payment status, order status, pickup or delivery, eggless badge.
- Search across customer name, phone, order no, item names, remarks, and special requests.
- Sort by any column.
- Filters: season, date range, order status, payment status, pickup or delivery, eggless only.
- Row actions: open, edit, pack all, mark completed, add payment, copy WhatsApp summary, print packing slip, cancel.
- Mobile layout shows cards instead of a wide table.

### 7.2 Order form (create and edit)

- Season picker. On a new order it defaults to the season whose dates include the due date. If no season matches (for example, a January order), it defaults to the active season. You can change it on any order.
- The order number comes from the season chosen at the first save. Changing the season later keeps the number, so printed slips and WhatsApp messages stay correct.
- Customer autocomplete by name or phone. Creates a new customer inline when there is no match.
- Placed date (defaults to today), due date, optional exact time, optional slot dropdown (Morning, Afternoon, Evening, Night), pickup or delivery, address (prefilled from customer), delivery partner.
- Optional delivery fee with a choice: "Add to bill" (counts in total and balance) or "Customer pays rider" (shown on the order, not counted in total).
- Line items: variant picker grouped by category, quantity, editable unit price, eggless toggle (when an eggless variant exists), per-line notes.
- Box builder for assorted and custom boxes, with the eggless swap button.
- Special requests and remarks as separate text areas.
- Optional discount field (blank by default).
- Payments section: add, edit, or remove payments.
- Live totals panel: subtotal, discount, delivery, total, paid, balance.
- Duplicate check runs on save.

### 7.3 Calendar

- Month, week, and day views by due date.
- Each entry shows customer, item count, and status color.
- Color by order status. Badge for eggless and for unpaid balance.
- Click opens the order.

### 7.4 Prep (what to make)

- Pick a date range. The default runs from today to the later of the season end date and the latest due date of any open order in that season, so late orders (such as a January Christmas order) still appear.
- For each stock item:
  - **Needed:** Sum of components from unpacked lines on non-cancelled orders due in range. Boxes are broken down into their sweets.
  - **In stock:** Current on-hand from the ledger.
  - **To make:** `max(0, Needed − In stock)`.
- Daily breakdown columns show what is due on each date.
- Regular and eggless items appear as separate rows.
- 1/2 kg and 1 kg cakes appear as separate rows.
- Print layout for the kitchen.

### 7.5 Inventory

- On-hand list per stock item, grouped by category.
- Actions: log batch, adjust, convert.
- Movement history per item, with links to the related order.

### 7.6 Menu

- Manage products, variants, prices, components, and eggless flags.
- Manage seasons and which variants appear on each season menu.
- Deactivate instead of delete.

### 7.7 Customers

- List with search.
- Customer page shows contact details, notes, and past orders with totals.

### 7.8 Reports

- Filter by season or date range.
- Totals: billed, collected, outstanding balance.
- Breakdown by item and by payment method.
- List of orders with outstanding balance.

### 7.9 Settings and backups

- Business details and WhatsApp template.
- Backup list with download buttons.
- "Back up now" button.
- Restore from an uploaded file or an existing backup.

## 8. Printing and sharing

- **Packing slip:** Order no, customer, phone, due date and slot, pickup or delivery, address, items, box contents, eggless badges, special requests, and balance due.
- **Kitchen prep sheet:** The prep view in a print-friendly layout.
- **WhatsApp summary:** One button copies plain text to the clipboard, for example:

```text
Penny's Cakes — Order #0042
Pickup: Sat 20 Dec, evening

2 × Dark Fruit Rum Cake 1 kg — Rs. 3,100
1 × Assorted Box (Small) — Rs. 850
1 × Marzipan (Eggless) 1/4 kg — Rs. 600

Total: Rs. 4,550
Paid: Rs. 2,000
Balance: Rs. 2,550

Thank you!
```

## 9. Backup and restore

### 9.1 Backups

- **Automatic:** Daily at a set time, and at server start when the last backup is older than 24 hours.
- **Method:** SQLite `VACUUM INTO` writes a consistent copy while the app runs.
- **Check:** Every backup runs `PRAGMA integrity_check` before it is kept.
- **Location:** `/data/backups/kek-YYYY-MM-DD-HHmm.db` inside the data volume.
- **Retention:** Keep 14 daily and 8 weekly backups. Never delete pre-restore backups automatically.
- **Manual:** "Back up now" and "Download" buttons in Settings.
- **Off-server copy:** Copy `./data/backups` to another machine. Backups on the same disk do not survive a disk failure. The chosen setup is a Windows PC that pulls new files daily (see section 11).
- **Never copy the live database:** External jobs copy only finished files in `/data/backups`. They never copy `kek.db`, `kek.db-wal`, or `kek.db-shm` directly, because a copy taken mid-write can be corrupt.
- Backups write to a temporary name first (`*.db.tmp`) and are renamed only after `integrity_check` passes, so a copy job never picks up a half-written file.

### 9.2 Restore

1. You pick a backup file or upload one.
2. The server checks the file: SQLite header, `integrity_check`, and a known migration version.
3. The server enters **maintenance mode** and waits for in-flight requests to finish (see 9.4).
4. The server makes a **pre-restore backup** of the current database, then closes it.
5. The server swaps in the restored file, runs pending migrations, and reopens.
6. If any step fails, the server puts the pre-restore backup back and shows the error.
7. The server leaves maintenance mode, and every open browser reloads its data.

**Manual restore (fallback):** Stop the container, copy a backup file to `./data/kek.db`, delete `./data/kek.db-wal` and `./data/kek.db-shm`, and start the container. Use it when the app itself does not start.

### 9.4 Database connection and locking

The app runs as a single Bun process that owns the database file.
Bun handles one request at a time on one thread, and `bun:sqlite` calls are synchronous.

**Connection settings** (applied every time the database opens):

```sql
PRAGMA journal_mode = WAL;     -- readers never block the writer
PRAGMA busy_timeout = 5000;    -- wait up to 5 s for a lock instead of failing
PRAGMA foreign_keys = ON;      -- enforce links between tables
PRAGMA synchronous = FULL;     -- no lost orders after a power cut
```

`synchronous = FULL` is slower than `NORMAL`, but this app writes only a few times per minute, and losing a saved order after a power cut is not acceptable.

**Write rules:**

- Every multi-step write runs inside one `BEGIN IMMEDIATE` transaction. Examples: saving an order with its lines, components, and stock movements; packing; converting; cancelling.
- Code inside a transaction never uses `await`. This keeps another request from running in the middle of a transaction.
- Backup and restore share one maintenance lock. A scheduled backup skips its turn while a restore runs, and a restore waits for a running backup to finish.
- After each backup, the server runs `PRAGMA wal_checkpoint(TRUNCATE)` to keep the WAL file small.

**Restore lock:**

1. Set the server state to `restoring`.
2. Middleware answers every API request with `503` and `{ "code": "maintenance" }`, except `/api/health` and the restore status endpoint.
3. Wait until the in-flight request counter reaches 0. Give up after 10 s and cancel the restore.
4. Run `PRAGMA wal_checkpoint(TRUNCATE)`.
5. Make the pre-restore backup with `VACUUM INTO`, close the handle, move the current file aside, then move the validated file into place. Both moves happen on the same filesystem, so each rename is atomic. Delete any leftover `-wal` and `-shm` files. Keep the moved-aside file until step 6 succeeds, so a failure can put it back.
6. Reopen with the connection settings above, run migrations, and increase `db_generation` by 1.
7. Set the state back to `ready`.

**Client behavior:**

- Every API response includes an `X-DB-Generation` header.
- On a `503 maintenance` response, the app shows a "Restoring backup" banner and retries with backoff. It does not show an error.
- When the generation number changes, the app clears every cached query and reloads.
- Any edit form opened before the restore fails its `updated_at` check on save (see 5.3), so stale data never overwrites restored data.

### 9.5 Export

- CSV export of orders, lines, and payments for a season, as a plain-text fallback.

## 10. Project layout

```text
kek/
├── src/
│   ├── server/
│   │   ├── index.ts          # Entry: open DB, seed, static files, scheduler
│   │   ├── app.ts            # Hono API routes (AppType for the typed client)
│   │   ├── db/               # Drizzle schema, client, migrations, seed
│   │   ├── routes/           # orders, customers, menu, stock, prep, reports, backups
│   │   └── services/         # pricing, stock ledger, prep math, duplicates, backups
│   ├── shared/               # Zod schemas and shared types
│   └── web/
│       ├── main.tsx
│       ├── routes/           # orders, calendar, prep, inventory, menu, customers, reports, settings
│       ├── components/
│       └── lib/              # API client, formatters
├── docs/
│   ├── USER-GUIDE.md         # Everyday guide (shared source for /help and PDF)
│   ├── REBUILD-AND-MIGRATION.md  # Rebuild, migration, and disaster recovery runbook
│   └── user-guide/           # Screenshots and printable PDF
├── drizzle/                  # Generated SQL migrations
├── deploy/
│   ├── ADMIN-GUIDE.md        # Admin and server operations guide
│   └── windows/              # Backup pull script and setup notes for the Windows PC
├── README.md                 # Project overview and documentation wiki index
├── Dockerfile
├── docker-compose.yml
├── oxlint.config.ts          # From Ultracite, with the anti-slop preset
├── oxfmt.config.ts           # From Ultracite, Markdown line breaks preserved
├── AGENTS.md                 # Generated by Ultracite, project rules for agents
├── package.json
└── tsconfig.json
```

The web client calls the API through Hono's typed RPC client, so route changes break the build instead of failing at runtime.

## 11. Deployment

- **Dockerfile:** Multi-stage on `oven/bun`. Stage 1 installs and builds the UI. Stage 2 copies the server, built UI, and production dependencies.
- **docker-compose.yml:** One `kek` service, port `3000`, volume `./data:/data`, `restart: unless-stopped`, health check on `/api/health`.
- **Migrations:** Run automatically at container start.
- **Tailscale:** Run Tailscale on the host. `sudo tailscale serve --bg 3000` publishes the app at `https://servo1.<tailnet>.ts.net/` on the tailnet. Every device that uses kek runs Tailscale.
- **Off-server copy:** The Windows PC `fox2` pulls new backups daily over Tailscale SSH with `deploy/windows/pull-kek-backups.ps1` into `D:\kek-backups` and keeps every copy. Setup is in `deploy/windows/README.md`.
- **Start and update:** `docker compose up -d --build` from the repo directory. Docker starts at boot, and the container restarts unless stopped.
- **PWA note:** Phones install PWAs only over HTTPS. The Tailscale HTTPS address works for install. Plain `http://` LAN access still works in the browser without install.
- **Security note:** There is no login, so never forward the port to the public internet.

## 12. Build phases

The app goes into real use only after every phase is done.
The order below follows dependencies: each phase builds on the ones before it.

1. **Setup:** Bun project, TypeScript strict, Ultracite, anti-slop, Drizzle schema, migrations, database connection settings (9.4), seed menu from section 4.3, Docker Compose.
2. **Menu and seasons:** Products, variants, components, stock items, seasons, and order number prefixes.
3. **Customers and orders:** Order form with items and boxes, orders list with search and sort, payments, money totals, duplicate check, double-submit guard, `updated_at` conflict check.
4. **Stock and packing:** Ledger, batch logging, pack and unpack, convert, adjust, derived statuses, and the transition rules in 5.1.
5. **Prep view:** Needed, in stock, and to make per stock item, with box breakdown, regular vs. eggless, and per-day totals.
6. **Backup and restore:** Automatic and manual backups, download, restore with maintenance mode (9.2, 9.4), and CSV export.
7. **Calendar, packing slips, WhatsApp summary, and kitchen print sheet.**
8. **Reports and PWA.**
9. **Deploy:** Docker on the home server, Tailscale HTTPS, off-server backup copy, and a test restore before entering real orders.

## 13. Open questions

None.

## 14. Decisions

- **Tests:** Yes, `bun test` for money, prep, and stock math only (totals, balance, rounding and gram splits, box breakdown, pack, unpack, edit-after-pack, derived status transitions, convert). Tests run during development and before each build. They do not ship in the Docker image or affect the running app.
- **Delivery fee:** Unsure, so the app supports both. Each order picks "Add to bill" or "Customer pays rider".
- **Payment methods:** Cash, UPI, bank transfer, and other.
- **Order numbers:** Per season, for example `XMAS26-042`.
- **Due time:** Optional exact time and optional slot dropdown (Morning, Afternoon, Evening, Night), where you can pick either, both, or neither.
- **Discounts:** Supported per order, optional, blank by default.
- **Eggless prices:** Eggless items cost the same as the regular ones.
- **Box chocolates:** Assorted boxes use Plain Chocolates (50 g Small, 100 g Large). Plain Chocolates are box-only, with a reference price of Rs. 1,500 per kg for the custom box price hint.
- **Season dates:** Christmas 2026 runs from 1 Dec to 31 Dec 2026. Dates only pick the default season and the default prep range. They never block an order. Rare January orders default to the active season (Christmas) and count in its reports, because reports group by the order's season, not by date.
- **Order cutoff:** Not tracked.
- **Easter:** Planned after Christmas ends.
