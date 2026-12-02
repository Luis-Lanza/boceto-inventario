# Velay web demo — frontend-only client boceto

Extract the Velay frontend (`/home/luis/velay/ventas_inventario`, React 18 + Vite, no Tauri/Rust/SQLite) and run it as a navigable website seeded with bar/nightclub liquor data, for showing to clients. Velay's own repo is read-only for this work.

## Specs

- **S1** — The deliverable is Velay's existing frontend as a website: same screens, same CSS, same flows; no Rust backend, no SQLite.
  Quote: "quiero que extraigas en general solo el frontend de ese proyecto y lo hagas web"
- **S2** — It is a boceto for clients, not a product: all data is mock and no write reaches a real database.
  Quote: "solo para tener un boceto para mostrar a clientes"
- **S3** — It lives in `/home/luis/spellware-projects/boceto-inventario-boliche`.
  Quote: "En el proyecto actual `boceto-inventario-boliche`"
- **S4** — Screens are navigable with mock data, not static pictures.
  Quote: "Navegable con datos mock"
- **S5** — Seeded data is bar/nightclub oriented: liquor, beer, mixers, bar supplies.
  Quote: "si con productos mas orientados a bares/discotecas" / "datos tipo bar/discotecam, licores, etc"
- **S6** — The Velay repository is not modified. Its frontend is vendored into this project and refreshable with a sync script.
  Quote: "extraigas en general solo el frontend de ese proyecto" (extraction, not modification)

## Tasks

| ID | Spec | Route | Commit |
| --- | --- | --- | --- |
| T1 | S3, S6 | Scaffold Vite + React + TS project, vendor Velay `ui`/`commands`, rewrite the native specifier to the mock, sync script | `a977f48`, `bea5c31` |
| T2 | S4, S5 | In-memory demo store and bar/nightclub seed data (products, categories, locations, sales, ledger) | `7864017` |
| T3 | S1 | Boot app shell and dashboard against the mock transport | `684a85b` |
| T4 | S1, S4 | Sales flow: browse, search, cart, confirm, cancel, product images | `09f317c` |
| T5 | S1, S4 | Inventory: browse, alerts, stock entry, physical count, locations | `684a85b`, `df622af` |
| T6 | S1, S4 | Catalog maintenance: products, categories, edits, prices, locations, access gate | `df622af` |
| T7 | S1, S4 | Reports: movement ledger, gross profit, exports | `09f317c` |
| T8 | S1, S4 | Sales history: list, detail, returns, cancellations | `09f317c` |
| T9 | S2 | Backup, licensing, onboarding and catalog access simulated for demo | `684a85b`, `df622af`, `09f317c` |
| T10 | S5 | Demo polish: walkthrough badge with reset, README | `ac5924a` |
| T11 | S4 | jsdom smoke harness proving every screen renders and a sale reaches history | `ac5924a` |
| T12 | S1 | Build verification: `npm run build`, serve `dist/`, verify served app | `ac5924a` |

## Log

**L1** (user, verbatim): "bien pa, quiero que extraigas en general solo el frontend de ese proyecto y lo hagas web, solo para tener un boceto para mostrar a clientes, cachas? \n\ndime si entiendes antes"

**L2** (user decisions, verbatim): "En el proyecto actual `boceto-inventario-boliche`" / "si con productos mas orientados a bares/discotecas" / "datos tipo bar/discotecam, licores, etc"

**L3** (evidence): Velay frontend = React 18 + Vite, `src/ui` 7,493 non-test lines (11 screens), `src/commands` 3,326 non-test lines, 61 distinct `*_command` IPC names. Every screen reaches native code only through `src/commands/*.ts`, which import `invoke` from `@tauri-apps/api/core` and validate the response envelope they decode. So the web port swaps that module for a mock; no screen needs editing. `src/main.ts` only mounts `App`.

**L4** (decision): Vendor a copy of `vendor/velay/{ui,commands}` with relative import layout preserved rather than aliasing into the Velay repo: keeps the demo self-contained and deployable, and `scripts/sync-velay.mjs` refreshes it. The native specifier is rewritten to `src/mock/core.ts` **during the copy** rather than through a Vite alias: one mechanism that Vite, `tsx` and `tsc` all resolve identically, so the tests exercise the same module graph the browser runs.

**L5** (evidence): Every screen renders seeded data and the mock answers 60 of the 61 IPC names (`save_location_schema_command` added last). `npx tsx --import ./test/dom.ts scripts/probe-screens.ts` reports `rutas faltantes (0)`; `npm test` 3/3; `npx tsc --noEmit` exit 0; `npx vite build` exit 0 (621 kB JS, 172 kB CSS); `vite preview` serves `dist/` with index 200 and the bundle 200 carrying the routes, the seed and the demo badge. Native assess on the largest work unit (`df622af..09f317c`) reports risk medium, `reviewDue: false` (`under_budget`).

**L7** (user, verbatim): "Bien ahora envez de velay colocale SPELLWARE, en la esquina de arruiba izquierda". Applied as demo branding only: `scripts/sync-velay.mjs` rewrites the sidebar brand label to `DEMO_BRAND` while copying (anchored to the brand markup, so a Velay redesign fails the sync loudly instead of showing the wrong name), the page title follows, and `test/screens.test.ts` pins the label. The product's own repo is untouched.

**L6** (decision): The demo is intentionally non-destructive: the store lives in memory, a simulated restore reports success without replacing it, and the walkthrough badge reseeds by reloading. Reloading always returns to the seeded state, which is what a client walkthrough needs. The currency label ("Bs") is the product's own and is the one piece of copy to revisit if the demo targets another market. **Resolved** in `velay-demo-argentina.md`: the demo now shows `$` with Argentine grouping and carries an Argentine catalog with real photos.
