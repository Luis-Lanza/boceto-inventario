#!/usr/bin/env node
// Vendors the Velay frontend (UI + command decoders) into vendor/velay, preserving
// the relative import layout so `../commands/x.ts` keeps resolving inside the demo.
//
// Four things change during the copy, all mechanical:
//   1. test files stay behind (they import node:test and Tauri IPC mocks);
//   2. `@tauri-apps/api/core` is rewritten to this demo's mock transport, which is
//      what makes the frontend runnable in a browser. One specifier, one seam;
//   3. the sidebar brand label becomes the demo's brand (DEMO_BRAND);
//   4. money is rendered in Argentine pesos (ARS, "$"), the demo's own market, with
//      thousands grouping — the product itself is built for bolivianos.
//
// Velay itself is never modified: this only reads it. Run after pulling Velay:
//   npm run sync:velay
// The demo-only rewrites (brand, currency) can also be re-applied to the already
// vendored copy without reading Velay at all:
//   node scripts/sync-velay.mjs --rewire-only
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const velayRoot = process.env.VELAY_ROOT ?? "/home/luis/velay/ventas_inventario";
const vendoredRoot = join(projectRoot, "vendor", "velay");

const SOURCES = ["ui", "commands"];
const NATIVE_SPECIFIER = /@tauri-apps\/api\/core/g;
const MOCK_SPECIFIER = "../../../src/mock/core.ts";

// The product's own brand string in the shell header, replaced with the brand the
// demo is presented under. Anchored to the markup so a Velay redesign fails loudly
// instead of silently showing the wrong name.
const DEMO_BRAND = "SPELLWARE";
const BRAND_LABEL = /("data-ui-shell-brand-mark": true, "aria-hidden": true \}\), )"Velay"\)/;

// Argentine peso: the symbol Argentina actually uses, plus thousands grouping, which the
// product does not do. The formatters keep their names (`formatBs`) so the rename does not
// ripple through ten importers; only what they render changes. Inputs stay ungrouped so
// `parseOptionalBs` / `parseCatalogBs` keep accepting what the user types.
const CURRENCY_SYMBOL = "$";
const CURRENCY_LOCALE = "es-AR";

// Every replacement below is built from those two constants, so moving the demo to
// another currency means changing them here and re-running the sync. `grouped` renders
// the integer-peso part with the locale's thousands separator; `money` wraps it in the
// template literal the vendored formatters use, symbol included.
const grouped = (expression) => `${expression}.toLocaleString("${CURRENCY_LOCALE}")`;
const money = (expression) => "`" + CURRENCY_SYMBOL + " ${" + grouped(expression) + "},";

const CURRENCY_RULES = [
  {
    file: "ui/sales/sale-flow.ts",
    what: "sale total formatter",
    pattern: /`Bs \$\{Math\.floor\(centavos \/ 100\)\},/g,
    replacement: money("Math.floor(centavos / 100)"),
  },
  {
    file: "ui/dashboard/dashboard-screen.ts",
    what: "dashboard metric formatter",
    pattern: /`Bs \$\{Math\.floor\(centavos \/ 100\)\},/g,
    replacement: money("Math.floor(centavos / 100)"),
  },
  {
    file: "ui/catalog/product-browser.ts",
    what: "catalog price formatter",
    pattern: /`Bs \$\{Math\.trunc\(centavos \/ 100\)\},/g,
    replacement: money("Math.trunc(centavos / 100)"),
  },
  {
    file: "ui/reports/gross-profit-report-screen.ts",
    what: "gross profit formatter",
    pattern: /\(Math\.abs\(centavos\) \/ 100\)\.toFixed\(2\)/g,
    replacement: `(Math.abs(centavos) / 100).toLocaleString("${CURRENCY_LOCALE}", { minimumFractionDigits: 2, maximumFractionDigits: 2 })`,
  },
  {
    file: "ui/sales/sale-flow.ts",
    what: "money input formatter (must stay ungrouped for the parser)",
    pattern: /return formatBs\(integerCentavos\)\.slice\(3\);/g,
    replacement: 'const centavos = checkedNonNegativeInteger(integerCentavos); return `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, "0")}`;',
  },
];

// Everything the formatters did not cover: `(Bs)` field labels, "Moneda: Bs", the `"Bs"`
// prefix of the money inputs and the "… en Bs …" validation messages.
const CURRENCY_TOKEN = /\bBs\b/g;
const escapeForRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CURRENCY_LABEL = {
  pattern: new RegExp(`Moneda: ${escapeForRegExp(CURRENCY_SYMBOL)}`, "g"),
  replacement: `Moneda: ARS (${CURRENCY_SYMBOL})`,
};

async function assertVelaySource() {
  const entry = join(velayRoot, "src", "ui", "app.ts");
  try {
    await stat(entry);
  } catch {
    throw new Error(`Velay frontend not found at ${entry}. Set VELAY_ROOT to the ventas_inventario checkout.`);
  }
}

const isTestFile = (path) => path.endsWith(".test.ts") || path.endsWith(".test.tsx");

async function copyTree(from, to) {
  await cp(from, to, { recursive: true, filter: (source) => !isTestFile(source) });
}

async function* walk(root) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.name.endsWith(".ts")) yield path;
  }
}

/** Points every vendored native call at the demo transport. */
async function rewireNativeBoundary() {
  let files = 0;
  let occurrences = 0;
  for await (const file of walk(vendoredRoot)) {
    const source = await readFile(file, "utf8");
    const matches = source.match(NATIVE_SPECIFIER)?.length ?? 0;
    if (matches === 0) continue;
    await writeFile(file, source.replace(NATIVE_SPECIFIER, MOCK_SPECIFIER));
    files += 1;
    occurrences += matches;
  }
  return { files, occurrences };
}

/** Puts the demo's brand in the sidebar header. */
async function rewireDemoBranding() {
  const file = join(vendoredRoot, "ui", "app-shell.ts");
  const source = await readFile(file, "utf8");
  if (!BRAND_LABEL.test(source)) {
    if (source.includes(`"${DEMO_BRAND}"`)) return DEMO_BRAND;
    throw new Error("Velay's shell brand label moved; update BRAND_LABEL in scripts/sync-velay.mjs.");
  }
  await writeFile(file, source.replace(BRAND_LABEL, `$1"${DEMO_BRAND}")`));
  return DEMO_BRAND;
}

/** Renders every amount in Argentine pesos, grouped where it is displayed. */
async function rewireDemoCurrency() {
  let formatters = 0;
  for (const rule of CURRENCY_RULES) {
    const file = join(vendoredRoot, rule.file);
    const source = await readFile(file, "utf8");
    if (!new RegExp(rule.pattern.source).test(source)) {
      // Already rewired is fine; a formatter that moved is not.
      if (source.includes(rule.replacement)) continue;
      throw new Error(`Velay's ${rule.what} moved (${rule.file}); update CURRENCY_RULES in scripts/sync-velay.mjs.`);
    }
    await writeFile(file, source.replace(rule.pattern, rule.replacement));
    formatters += 1;
  }

  let tokens = 0;
  for await (const file of walk(join(vendoredRoot, "ui"))) {
    const source = await readFile(file, "utf8");
    const matches = source.match(CURRENCY_TOKEN)?.length ?? 0;
    if (matches === 0) continue;
    await writeFile(file, source.replace(CURRENCY_TOKEN, CURRENCY_SYMBOL));
    tokens += matches;
  }

  const dashboard = join(vendoredRoot, "ui", "dashboard", "dashboard-screen.ts");
  const dashboardSource = await readFile(dashboard, "utf8");
  if (CURRENCY_LABEL.pattern.test(dashboardSource)) {
    await writeFile(dashboard, dashboardSource.replace(CURRENCY_LABEL.pattern, CURRENCY_LABEL.replacement));
  }

  return { formatters, tokens, locale: CURRENCY_LOCALE, symbol: CURRENCY_SYMBOL };
}

function report({ rewired, brand, currency }) {
  console.log(`  native boundary: ${rewired.occurrences} imports in ${rewired.files} files -> src/mock/core.ts`);
  console.log(`  shell brand: -> ${brand}`);
  console.log(`  currency: ${currency.formatters} formatters + ${currency.tokens} labels -> ${currency.symbol} (${currency.locale})`);
}

if (process.argv.includes("--rewire-only")) {
  const brand = await rewireDemoBranding();
  const currency = await rewireDemoCurrency();
  console.log(`Rewired the vendored copy in place: ${vendoredRoot}`);
  console.log(`  shell brand: -> ${brand}`);
  console.log(`  currency: ${currency.formatters} formatters + ${currency.tokens} labels -> ${currency.symbol} (${currency.locale})`);
  process.exit(0);
}

await assertVelaySource();
await rm(vendoredRoot, { recursive: true, force: true });
await mkdir(vendoredRoot, { recursive: true });
for (const source of SOURCES) {
  await copyTree(join(velayRoot, "src", source), join(vendoredRoot, source));
}
const rewired = await rewireNativeBoundary();
const brand = await rewireDemoBranding();
const currency = await rewireDemoCurrency();

console.log(`Vendored Velay from ${velayRoot}`);
for (const source of SOURCES) {
  const files = await readdir(join(vendoredRoot, source), { recursive: true });
  console.log(`  ${source}: ${files.filter((name) => name.endsWith(".ts") || name.endsWith(".css")).length} files`);
}
report({ rewired, brand, currency });
