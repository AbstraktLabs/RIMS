# Retail IMS (RIMS)

Multi-tenant inventory management for general retail — grocery, fashion,
electronics, cosmetics, convenience and general merchandise stores.

Stack: Next.js (App Router + API routes) · PostgreSQL · Drizzle ORM (`pg` driver) ·
Zod · Tailwind CSS. Same architecture as the Pharmacy IMS, with its own database,
migrations and configuration.

## Screens

The app follows the Pharmacy IMS screens and flow, adapted for retail and for
several locations:

| Sidebar | What it does |
|---|---|
| Dashboard | Sales, purchases, expenses and profit for a period, stock watch-list, recent activity |
| Inventory | Items with stock per size/colour; Add Item pop-up; stock transfer pop-up |
| Batches | Every batch with expiry status; return a batch to its supplier (refund, credit note or replacement) or write it off |
| Purchase | Supplier bills. Lines for batch-tracked items go into a batch (items with an expiry date always do); cash = paid, credit = unpaid with part payments. Return button sends goods back to the supplier (refund, credit note or settle later); Purchase Returns tab lists, settles and deletes them |
| Sales | Invoices; batch-tracked items sell from a chosen batch (or the one expiring first); tax invoice print; payment status and part payments. Return button takes items back (to stock or damaged) as a refund or store credit; Sales Returns tab lists and deletes them |
| Parties | Customers and suppliers |
| Party Ledger | Account statement per party with BS dates, printable |
| Expense | Operating expenses by category |
| Analytics | Revenue, cost of goods, expenses (including stock written off) and net profit by month or year |
| Settings | Organization, user, password and locations; Add Account for Owner / Manager / Viewer logins |

The location switcher in the sidebar picks which shop's stock and documents you
see. Each location has its own login (email and password), set when the owner
adds the location or later from Settings → Locations. Signing in with it opens
that location only, as a Manager. The owner switches between locations freely;
anyone else switches freely between the locations they're assigned to and must
enter another location's login to open it. There is no POS screen. Purchase orders and serial numbers still exist in
the API and database but have no screens. A bill or invoice with returns can't be
edited or deleted until its returns are deleted.

There is no public sign-up. The super admin signs in at `/platform`, adds each
business with its owner's first login (on a free trial or active straight away),
and manages trials, suspensions and their own account under Settings. Shops on a
trial see a warning with the days left during its last 7 days; when it ends they become view-only until the
super admin activates them.

## Local development

Requirements: Node 20+, pnpm, PostgreSQL 16+, Redis.

```bash
pnpm install
cp .env.example .env          # fill in DATABASE_URL and secrets
pnpm db:migrate               # create tables in your RIMS database
pnpm db:seed                  # permissions, system roles, the super admin (SEED_SUPER_ADMIN_*)
pnpm dev
```

| Script | Purpose |
|---|---|
| `pnpm db:generate` | Create a new migration after editing `src/db/schema/*` |
| `pnpm db:migrate` | Apply pending migrations |
| `pnpm db:seed` | Idempotent platform seed (safe to re-run) |
| `pnpm db:studio` | Browse the database |
| `pnpm typecheck` | Type-check the project |

Use a **dedicated** database for RIMS — never point `DATABASE_URL` at the
Pharmacy IMS database.

## Testing

`pnpm test:e2e` runs the end-to-end API suites in `tests/e2e/` against a running
server. They have the super admin add throwaway businesses and post real documents, so use a
**separate, empty database** — never one with real data. The runner refuses any
host other than localhost unless `E2E_ALLOW_REMOTE=1`.

```bash
# terminal 1 — a dev server on a throwaway database
DATABASE_URL=postgresql://USER@localhost:5432/rims_test RATE_LIMIT_SKIP=login-ip pnpm dev
# terminal 2 — a local test super admin (from pnpm db:seed) adds the test businesses
export E2E_PLATFORM_EMAIL=... E2E_PLATFORM_PASSWORD=...
E2E_BASE_URL=http://localhost:3000 pnpm test:e2e          # all suites
E2E_BASE_URL=http://localhost:3000 pnpm test:e2e hardening  # one suite
```

| Suite | Covers |
|---|---|
| `core` | Super admin adds businesses (no public sign-up), settings, catalogue, purchases, POS (decimal, serial, split tender), credit limits, returns, ledger, adjustments, transfers, reports, read-only staff, tenant isolation |
| `documents` | PO → partial receipt, payment voids, purchase returns, voids, store credit, outstanding |
| `integration` | Dashboard counts vs stock filters, reorder suggestions, product links on document lines |
| `hardening` | Token tampering, refresh-token replay and the two-tab race, login throttling, spoofed `X-Forwarded-For`, Manager/Viewer permissions, deactivated staff, concurrent sales of the last unit, gap-free numbering under load, bad input, suspended and expired-trial shops, platform admin settings |
| `isolation` | Every route that takes an id, called by another business: all must answer 404 and change nothing |
| `edit-delete` | Editing and deleting bills and invoices, with stock and balances following |
| `vouchers` | The Purchase and Sales screens: batches, cash/credit, status and part payments, party ledger statement |
| `batch-optional` | Items with and without batch tracking: buying, selling, returns, transfers, turning tracking on or off |
| `batches` | Expiry status, supplier returns and settlement, write-offs in Analytics, one-step transfers |
| `returns` | Purchase and sales returns from the bill/invoice: refund, credit note, store credit, settle later, delete, edit guard |
| `expenses` | The Expense screen: categories, add/edit/delete, filters |

Every suite needs that local test super admin (`E2E_PLATFORM_EMAIL` and
`E2E_PLATFORM_PASSWORD`), because only the super admin can add a business.

### Load and multi-instance tests

The app keeps no state in memory that matters: sign-in uses signed tokens, login
limits and the tenant-status cache live in Redis, and stock and document numbers
are locked in PostgreSQL. So several copies can run side by side behind any load
balancer. `tests/load/` checks that without a proxy — the scripts spread requests
round-robin over the copies listed in `PERF_URLS`:

```bash
pnpm build
PORT=3201 NODE_ENV=production pnpm start -p 3201 &   # same env as the dev server, own test database
PORT=3202 NODE_ENV=production pnpm start -p 3202 &
export PERF_URLS=http://localhost:3201,http://localhost:3202
node tests/load/seed-big.mjs big.json   # one large shop: 1,500 items, 4,000 invoices
node tests/load/cluster.mjs             # concurrent sales, last-unit race, sessions, limits, suspension
node tests/load/load.mjs big.json 50 15  # 50 users for 15 s: actions/s and p50/p95/p99 per screen
```

In production mode the login limit (30 per IP per 15 minutes) applies, so the
scripts sign in once and reuse the session. Each copy opens up to 10 database
connections; keep copies × 10 below PostgreSQL's `max_connections`. If Redis is
down the app keeps working, but each copy then counts login attempts on its own.

## Database design

All schema lives in `src/db/schema/`, one file per domain.

**Tenancy (SaaS).** `organizations` is the tenant (addressed by `slug`, with plan,
status and trial). Every tenant-owned table has `organization_id`; every query must
be scoped by it. `organization_settings` holds per-tenant configuration — currency,
locale, timezone, calendar (AD/BS), fiscal year start, tax labels, and feature
toggles (variants, batch/expiry, serials, multi-location, wholesale pricing,
negative stock). `locations` are stores/warehouses; each tenant gets a default one.
`super_admins` are platform operators with a separate login.

**Access.** `users` belong to one tenant (email globally unique). The owner
(`is_owner`) has full access everywhere. Other users get a role per location via
`user_locations`. A location's own login is a user with `login_for_location_id`
set; it is assigned to that location only, as Manager, and is managed from the
Locations settings rather than the staff list. System roles — **Owner**, **Manager**, **Viewer** (read-only) —
and the permission catalogue are defined in `src/lib/permissions/catalog.ts` and
seeded by `pnpm db:seed`.

**Catalogue.** `products` hold the shared definition (category with subcategories,
brand, model, unit, tax rate, flexible `attributes`, opt-in tracking flags).
`product_variants` are what is stocked and sold (SKU, barcode, size/colour/weight
options, cost / selling / wholesale / MRP prices). A simple product has one default
variant. `units` allow decimal quantities where it makes sense (kg, litre, metre).

**Inventory.** `stock_levels` is the on-hand quantity and moving-average cost per
variant per location. `stock_lots` (batch / expiry) and `serial_numbers` are used
only for products that opt in. `stock_movements` is the append-only history of every
change. `stock_adjustments` cover opening stock, counts, damage and loss;
`stock_transfers` move stock between locations.

**Purchasing.** `purchase_orders` (no stock effect) → `purchases` (supplier bill +
goods received, increases stock) → `purchase_returns`. Reorder suggestions
(`GET /api/products/reorder`) list active items at or below their low-stock level at
a location and suggest enough to reach twice that level, less what is already on
sent orders; the purchase-order form and the stock page use them.

**Sales.** `sales` (POS receipts and invoices; walk-in customers allowed) with
per-line cost snapshots for cost-of-goods-sold, and `sale_returns` (resellable or
damaged).

**Finance.** `payments` (both directions, split tender, on-account), `finance_entries`
and `finance_categories` for operating income/expenses, and `document_sequences` for
gap-free per-tenant document numbers. Profit = sales − returns − cost of goods sold −
stock losses − expenses + other income. Stock purchases are not expenses.

**Integrity rules.** Money `numeric(14,2)`, unit cost `numeric(14,4)`, quantities
`numeric(14,3)`. Check constraints and partial unique indexes enforce things like
non-negative lot stock, one default location / tax rate / owner per tenant,
case-insensitive unique SKUs and emails, and payment direction matching its document.
Posted documents are voided, not deleted. Stock-changing writes must run in one
transaction with the affected `stock_levels` rows locked.

New tenants get starter data from `src/db/tenant-defaults.ts` (default location,
units, income/expense categories, document prefixes, optional default tax rate).
