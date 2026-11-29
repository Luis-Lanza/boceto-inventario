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
| T1 | S3, S6 | Scaffold Vite + React + TS project, vendor Velay `ui`/`commands`, alias `@tauri-apps/api/core` to the mock transport, sync script | `feat: scaffold web demo project` |
| T2 | S4, S5 | In-memory demo store and bar/nightclub seed data (products, categories, locations, sales, ledger) | `feat: add demo store and bar seed data` |
| T3 | S1 | Boot app shell and dashboard against the mock transport | `feat: run app shell and dashboard on mock transport` |
| T4 | S1, S4 | Sales flow: browse, search, cart, confirm, cancel, product images | `feat: wire sales flow to demo store` |
| T5 | S1, S4 | Inventory: browse, alerts, stock entry, physical count, locations | `feat: wire inventory screens to demo store` |
| T6 | S1, S4 | Catalog maintenance: products, categories, edits, images, locations, access lock | `feat: wire catalog maintenance to demo store` |
| T7 | S1, S4 | Reports: movement ledger, gross profit | `feat: wire reports to demo store` |
| T8 | S1, S4 | Sales history: list, detail, returns | `feat: wire sales history to demo store` |
| T9 | S2 | Backup, licensing, onboarding and catalog access simulated for demo | `feat: simulate backup licensing onboarding` |
| T10 | S5 | Demo polish: branding, realistic bar catalog copy, no dead ends | `feat: polish demo data and branding` |
| T11 | S4 | jsdom smoke harness proving every screen renders and navigation works | `test: add screen smoke harness` |
| T12 | S1 | Build verification: `npm run build`, serve `dist/`, verify served app | `chore: verify production build` |

## Log

**L1** (user, verbatim): "bien pa, quiero que extraigas en general solo el frontend de ese proyecto y lo hagas web, solo para tener un boceto para mostrar a clientes, cachas? \n\ndime si entiendes antes"

**L2** (user decisions, verbatim): "En el proyecto actual `boceto-inventario-boliche`" / "si con productos mas orientados a bares/discotecas" / "datos tipo bar/discotecam, licores, etc"

**L3** (evidence): Velay frontend = React 18 + Vite, `src/ui` 7,493 non-test lines (11 screens), `src/commands` 3,326 non-test lines, 61 distinct `*_command` IPC names. Every screen reaches native code only through `src/commands/*.ts`, which import `invoke` from `@tauri-apps/api/core` and validate the response envelope they decode. So the web port swaps that module for a mock; no screen needs editing. `src/main.ts` only mounts `App`.

**L4** (decision): Vendor a copy of `vendor/velay/{ui,commands}` with relative import layout preserved rather than aliasing into the Velay repo: keeps the demo self-contained and deployable, and `scripts/sync-velay.mjs` refreshes it. `@tauri-apps/api/core` is aliased to the mock transport, which is the only seam.
