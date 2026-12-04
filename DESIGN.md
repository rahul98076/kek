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

| Area | Choice | Reason |
| --- | --- | --- |
| Runtime and package manager | Bun | Fast installs, runs TypeScript directly, built-in SQLite driver and test runner. |
| Language | TypeScript (`strict`) | Type safety from database to UI. |
| API server | Hono on Bun | Small, typed routes; serves the API and the built UI from one process. |
| Database | SQLite via `bun:sqlite` | One file, no extra container, simple and reliable backups. |
| ORM and migrations | Drizzle ORM + drizzle-kit | Typed schema, versioned SQL migrations. |
| Validation | Zod | Shared schemas for forms and API payloads. |
| UI | React + Vite | Mature ecosystem for tables, calendars, and forms. |
| Routing and data | React Router + TanStack Query | Simple routing; cached server data with automatic refresh. |
| Tables | TanStack Table | Sort, filter, and search on any column. |
| Calendar | FullCalendar (React, MIT core) | Month, week, and day views. |
| Styling and components | Tailwind CSS + shadcn/ui | Responsive layouts and print styles. |
| Lint and format | Ultracite (Oxlint + Oxfmt backend) | Zero-config strict preset; writes agent rules to `AGENTS.md`. |
| Extra lint rules | `dmmulroy/anti-slop` Oxlint plugin (vendored) | Rejects unsafe casts and low-evidence TypeScript patterns. |
| Packaging | Docker + Docker Compose | One container, one data volume. |
| Mobile | PWA (installable web app) | Home-screen icon and full-screen mode on phones. |

Tooling notes:
- Pick the Oxlint backend in Ultracite so the anti-slop plugin merges into the same Oxlint config.
- Install anti-slop with its agent skill (`npx skills add dmmulroy/anti-slop`, then run the `install-anti-slop` skill). It vendors the rule source into the repo.
- Verify both tools against their current docs during setup, because their CLIs change often.

## 4. Domain model

### 4.1 Core idea: sellable variants vs. stock items

The app separates **what customers buy** from **what the kitchen makes**.

- A **variant** is a sellable menu entry with a price (for example, `Marzipan 1/4 kg — Rs. 600`).
- A **stock item** is a thing the kitchen makes and counts (for example, `Marzipan` in grams).
- Every variant has a **component list** that says which stock items it uses.

Examples:

| Variant | Components |
| --- | --- |
| Marzipan 1/4 kg | 250 g Marzipan |
| Marzipan (Eggless) 1/2 kg | 500 g Marzipan (Eggless) |
| Dark Fruit Rum Cake 1 kg | 1 pc Dark Fruit Rum Cake 1 kg (square) |
| Nevries 1 dozen | 12 pc Nevries |
| Assorted Box — Small | 150 g Box Dark Fruit Cake, 50 g Marzipan, 75 g Guava Cheese, 75 g Jujubes, 50 g Chocolates, 2 pc Nevries |
| Assorted Box — Large | 300 g Box Dark Fruit Cake, 100 g Marzipan, 200 g Guava Cheese, 150 g Jujubes, 100 g Chocolates, 4 pc Nevries |

The prep view, inventory, and packing all work from components.
This makes plain items, assorted boxes, and custom boxes behave the same way.

### 4.2 Units

- Weights are stored as integer **grams**.
- Counts are stored as integer **pieces** (cakes, Nevries, brownie boxes, macaron boxes, wine bottles).
- Money is stored as integer **rupees**.
- Dates use the `Asia/Kolkata` time zone.

### 4.3 Seed stock items

| Group | Stock item | Unit |
| --- | --- | --- |
| Cakes, 1/2 kg rectangle bar | Dark Fruit Rum, Dark Fruit Rum (Eggless), Date & Walnut, Date & Walnut (Eggless), Light Fruit, Coconut | pc |
| Cakes, 1 kg square | Same six as above | pc |
| Box cake | Box Dark Fruit Cake, Box Dark Fruit Cake (Eggless) | g |
| Sweets | Marzipan, Marzipan (Eggless), Milkcream, Guava Cheese, Jujubes, Marshmallows | g |
| Chocolates | Almond Rocks, Rum n Raisin | g |
| Pieces | Nevries | pc |
| Baked treats | Brownies (6 pc box), Macarons (6 pc box) | pc (boxes) |
| Drinks | Black Raisin Wine 1 L | pc (bottles) |

Assorted boxes contain no Milkcream.
Box cake is baked as its own batch, separate from the 1/2 kg and 1 kg retail cakes.

### 4.4 Tables

**`seasons`**
`id, name ("Christmas 2026"), order_prefix ("XMAS26"), next_order_seq, starts_on, ends_on, order_cutoff, is_active`

**`products`**
`id, name, category (cake | sweet | chocolate | baked | box | drink | other), notes, is_active`

**`variants`**
`id, product_id, label ("1/2 kg", "Small box"), price, is_eggless, is_active, sort_order`

**`variant_components`**
`variant_id, stock_item_id, quantity`

**`season_variants`**
`season_id, variant_id` — which variants appear on each season's menu.

**`stock_items`**
`id, name, unit (g | pc), is_eggless, group, is_active, eggless_counterpart_id (nullable)`

**`customers`**
`id, name, phone (normalized, unique when present), alt_phone, address, notes, created_at`

**`orders`**
`id, order_no, season_id, customer_id, placed_on, due_on, due_time (nullable exact time), due_slot (nullable free text, e.g. "evening"), fulfilment (pickup | delivery), delivery_address, delivery_partner (Wefast | Rapido | other | null), delivery_fee (nullable), delivery_fee_mode (on_bill | paid_to_rider | null), discount (nullable), status, special_requests, remarks, created_at, updated_at, cancelled_at`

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
- **Packed:** Every line is packed. Set automatically when the last line is packed.
- **Completed:** Customer picked up, or the delivery left.
- **Cancelled:** Kept for history. Hidden from prep and calendar by default.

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
- If you edit a line that is already packed, the app unpacks it first (returns its stock), applies the edit, and marks the line as not packed. You then repack it. This keeps stock counts correct.
- Every save records `updated_at`.

### 5.4 Deleting orders

- **Cancel** is the default action and keeps history.
- **Delete** is available for mistakes (such as a test or duplicate entry). It asks for confirmation, reverses any pack movements, and removes the order and its payments.

### 5.5 Duplicate check

Before saving a new order, the app looks for non-cancelled orders where:
- The same customer (matched by phone, or by name when no phone) has an order due on the same date, or
- The same customer placed an order with the same items in the last 3 days.

If it finds a match, it shows the existing order with three choices: open the existing order, save anyway, or go back.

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

## 7. Screens

### 7.1 Orders list (home)

- Columns: order no, customer, phone, due date and slot, items summary, total, paid, balance, payment status, order status, pickup or delivery, eggless badge.
- Search across customer name, phone, order no, item names, remarks, and special requests.
- Sort by any column.
- Filters: season, date range, order status, payment status, pickup or delivery, eggless only.
- Row actions: open, edit, pack all, mark completed, add payment, copy WhatsApp summary, print packing slip, cancel.
- Mobile layout shows cards instead of a wide table.

### 7.2 Order form (create and edit)

- Customer autocomplete by name or phone. Creates a new customer inline when there is no match.
- Placed date (defaults to today), due date, optional exact time, optional slot, pickup or delivery, address (prefilled from customer), delivery partner.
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

- Pick a date range (default: today to end of season).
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
- **Off-server copy:** Back up to a second disk or another machine with a host cron job (for example, `rsync` of `./data/backups`). Backups on the same disk do not survive a disk failure.

### 9.2 Restore

1. You pick a backup file or upload one.
2. The server checks the file: SQLite header, `integrity_check`, and a known migration version.
3. The server makes a **pre-restore backup** of the current database.
4. The server closes the database, swaps in the restored file, runs pending migrations, and reopens.
5. If any step fails, the server puts the pre-restore backup back and shows the error.

### 9.3 Export

- CSV export of orders, lines, and payments for a season, as a plain-text fallback.

## 10. Project layout

```text
kek/
├── src/
│   ├── server/
│   │   ├── index.ts          # Hono app, static files, scheduler
│   │   ├── db/               # Drizzle schema, client, migrations, seed
│   │   ├── routes/           # orders, customers, menu, stock, prep, reports, backups
│   │   └── services/         # pricing, stock ledger, prep math, duplicates, backups
│   ├── shared/               # Zod schemas and shared types
│   └── web/
│       ├── main.tsx
│       ├── routes/           # orders, calendar, prep, inventory, menu, customers, reports, settings
│       ├── components/
│       └── lib/              # API client, formatters
├── drizzle/                  # Generated SQL migrations
├── Dockerfile
├── docker-compose.yml
├── .oxlintrc.json, .oxfmtrc  # From Ultracite + anti-slop
├── AGENTS.md                 # Generated by Ultracite, project rules for agents
├── package.json
└── tsconfig.json
```

The web client calls the API through Hono's typed RPC client, so route changes break the build instead of failing at runtime.

## 11. Deployment

- **Dockerfile:** Multi-stage on `oven/bun`. Stage 1 installs and builds the UI. Stage 2 copies the server, built UI, and production dependencies.
- **docker-compose.yml:** One `kek` service, port `3000`, volume `./data:/data`, `restart: unless-stopped`, health check on `/api/health`.
- **Migrations:** Run automatically at container start.
- **Tailscale:** Run Tailscale on the host. Use `tailscale serve` to publish port 3000 over HTTPS on your tailnet.
- **PWA note:** Phones install PWAs only over HTTPS. The Tailscale HTTPS address works for install. Plain `http://` LAN access still works in the browser without install.
- **Security note:** There is no login, so never forward the port to the public internet.

## 12. Build phases

The Christmas order cutoff is 5 Dec 2026, so the order entry and prep screens come first.

1. **Setup:** Bun project, TypeScript strict, Ultracite, anti-slop, Drizzle schema, migrations, seed menu from section 4.3, Docker Compose.
2. **Orders MVP:** Customers, order form with items and boxes, orders list with search and sort, payments, money totals.
3. **Prep view:** Box breakdown, regular vs. eggless, per-day totals, print sheet.
4. **Stock and packing:** Ledger, batch logging, pack and unpack, convert, adjust, status changes, edit-after-pack rule.
5. **Safety:** Automatic backups, download, restore, CSV export.
6. **Calendar, packing slips, WhatsApp summary, duplicate check.**
7. **Menu and season management, reports, PWA.**

Phase 5 should ship right after phase 2 if real orders are entered before the rest is ready.

## 13. Open questions

1. **Box chocolates:** Is the 50 g / 100 g of chocolate in boxes Almond Rocks, Rum n Raisin, or a mix? The default plan uses a 50/50 split. (On hold.)

## 14. Decisions

- **Tests:** Yes, `bun test` for money, prep, and stock math only (totals, balance, box breakdown, pack, unpack, edit-after-pack, convert). Tests run during development and before each build. They do not ship in the Docker image or affect the running app.
- **Delivery fee:** Unsure, so the app supports both. Each order picks "Add to bill" or "Customer pays rider".
- **Payment methods:** Cash, UPI, bank transfer, and other.
- **Order numbers:** Per season, for example `XMAS26-042`.
- **Due time:** Optional exact time and optional free-text slot. Either, both, or neither.
- **Discounts:** Supported per order, optional, blank by default.
