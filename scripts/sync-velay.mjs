#!/usr/bin/env node
// Vendors the Velay frontend (UI + command decoders) into vendor/velay, preserving
// the relative import layout so `../commands/x.ts` keeps resolving inside the demo.
//
// Three things change during the copy, all mechanical:
//   1. test files stay behind (they import node:test and Tauri IPC mocks);
//   2. `@tauri-apps/api/core` is rewritten to this demo's mock transport, which is
//      what makes the frontend runnable in a browser. One specifier, one seam;
//   3. the sidebar brand label becomes the demo's brand (DEMO_BRAND).
//
// Velay itself is never modified: this only reads it. Run after pulling Velay:
//   npm run sync:velay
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

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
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
    throw new Error("Velay's shell brand label moved; update BRAND_LABEL in scripts/sync-velay.mjs.");
  }
  await writeFile(file, source.replace(BRAND_LABEL, `$1"${DEMO_BRAND}")`));
  return DEMO_BRAND;
}

await assertVelaySource();
await rm(vendoredRoot, { recursive: true, force: true });
await mkdir(vendoredRoot, { recursive: true });
for (const source of SOURCES) {
  await copyTree(join(velayRoot, "src", source), join(vendoredRoot, source));
}
const rewired = await rewireNativeBoundary();
const brand = await rewireDemoBranding();

console.log(`Vendored Velay from ${velayRoot}`);
for (const source of SOURCES) {
  const files = await readdir(join(vendoredRoot, source), { recursive: true });
  console.log(`  ${source}: ${files.filter((name) => name.endsWith(".ts") || name.endsWith(".css")).length} files`);
}
console.log(`  native boundary: ${rewired.occurrences} imports in ${rewired.files} files -> src/mock/core.ts`);
console.log(`  shell brand: -> ${brand}`);
