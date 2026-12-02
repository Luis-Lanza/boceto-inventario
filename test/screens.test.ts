// Evidence for the demo: the real App renders every screen against the mock
// transport, and a sale made through the vendored commands reaches the sampled
// history. Both assert observable behavior through the public surface — the same
// entry point a browser uses.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "../vendor/velay/ui/app.ts";
import { resetDemoState } from "../src/mock/store.ts";
import { routedCommands } from "../src/mock/registry.ts";
import { confirmSale } from "../vendor/velay/commands/confirm-sale.ts";
import { salesHistoryCommands } from "../vendor/velay/commands/sales-history.ts";
import { dashboardCommands } from "../vendor/velay/commands/dashboard.ts";
import { browseProducts, catalogMaintenanceCommands, catalogProductImageCommands } from "../vendor/velay/commands/catalog.ts";
import { DEMO_PHOTO_URLS } from "../src/mock/photos.generated.ts";
import { formatBs, formatBsInput, parseOptionalBs } from "../vendor/velay/ui/sales/sale-flow.ts";

const NAV = ["Métricas", "Ventas", "Inventario", "Catálogo", "Alta de productos", "Historial de ventas", "Reportes", "Copia y restauración"];

/** Captures the mock transport's "no route registered" complaints while a screen renders. */
function trackUnroutedCommands() {
  const original = console.error;
  const missing = new Set<string>();
  console.error = (...args: unknown[]) => {
    const match = /command "([a-z_]+)" has no mock route/.exec(args.map(String).join(" "));
    if (match) missing.add(match[1]);
    else if (!args.map(String).join(" ").includes("not wrapped in act")) original(...args);
  };
  return { missing, restore: () => { console.error = original; } };
}

// Argentine pesos: symbol and thousands grouping the demo presents, matching what the
// vendored formatters render after the sync rewrites them.
const money = (centavos: number) => `$ ${Math.floor(centavos / 100).toLocaleString("es-AR")},${String(centavos % 100).padStart(2, "0")}`;
const MONEY = /^\$ \d{1,3}(\.\d{3})*,\d{2}$/;

test("every screen renders real seeded data without an unregistered command", async () => {
  resetDemoState();
  const tracking = trackUnroutedCommands();
  try {
    render(createElement(App));
    await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });
    await waitFor(() => assert.match(document.body.textContent ?? "", /Total efectivo/), { timeout: 5000 });
    const brand = document.querySelector("[data-ui-shell-identity]");
    assert.equal(brand?.textContent?.trim(), "SPELLWARE", "the sidebar shows the demo brand");
    const currency = document.querySelector("[data-ui-dashboard-currency]");
    assert.equal(currency?.textContent?.trim(), "Moneda: ARS ($)", "the demo reports Argentine pesos");
    assert.ok(!(document.body.textContent ?? "").includes("Bs"), "no screen still renders bolivianos");

    const user = userEvent.setup();
    for (const label of NAV) {
      await user.click(await screen.findByRole("button", { name: new RegExp(`^${label}`) }));
      await waitFor(() => assert.equal(document.querySelectorAll("[data-ui-shell-content]").length, 1));
    }

    // The complaint this fixes: every product row fell back to the image placeholder.
    const placeholders = () => document.querySelectorAll('[aria-label="Sin imagen"]').length;
    for (const screenName of ["Ventas", "Inventario", "Catálogo"]) {
      await user.click(await screen.findByRole("button", { name: new RegExp(`^${screenName}`) }));
      await waitFor(() => assert.ok(document.querySelectorAll('img[src^="data:image/jpeg;base64,"]').length > 0, `${screenName} rendered no product image`), { timeout: 3000 });
      assert.equal(placeholders(), 0, `${screenName} still renders the image placeholder`);
      assert.doesNotMatch(document.body.textContent ?? "", /\bBs\b/, `${screenName} still renders bolivianos`);
    }

    const body = document.body.textContent ?? "";
    for (const failure of ["No se pudieron cargar", "No se pudo leer", "no mock route"]) {
      assert.ok(!body.includes(failure), `screen body reported "${failure}"`);
    }
    assert.deepEqual([...tracking.missing], [], "screens called commands the mock does not answer");
  } finally {
    tracking.restore();
  }
});

test("a sale confirmed against the demo store lands in history and moves the dashboard", async () => {
  resetDemoState();
  const before = await dashboardCommands.load();
  assert.equal(before.kind, "success");
  const todayBefore = before.kind === "success" ? before.report.today.metrics : null;

  const sale = await confirmSale({
    request_id: crypto.randomUUID(),
    lines: [{ product_id: 1, quantity: 2, captured_unit_price_centavos: 320_000 }],
    payment: { amount_tendered_centavos: 700_000, qr_applied_centavos: null },
  });
  assert.equal(sale.kind, "success", `confirmSale returned ${JSON.stringify(sale).slice(0, 200)}`);
  if (sale.kind !== "success") return;
  assert.equal(sale.total_centavos, 640_000);

  const today = new Date();
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const history = await salesHistoryCommands.list(iso(today), iso(today));
  assert.equal(history.kind, "success");
  if (history.kind !== "success") return;
  const recorded = history.sales.find((entry) => entry.sale_id === sale.sale_id);
  assert.ok(recorded, "the confirmed sale is missing from sales history");
  assert.equal(recorded.total_centavos, sale.total_centavos);

  const detail = await salesHistoryCommands.detail(sale.sale_id);
  assert.equal(detail.kind, "success");
  if (detail.kind === "success") {
    assert.equal(detail.detail.lines[0].quantity, 2);
    assert.equal(detail.detail.payments[0].method, "cash");
  }

  const after = await dashboardCommands.load();
  assert.equal(after.kind, "success");
  if (after.kind === "success" && todayBefore) {
    assert.equal(after.report.today.metrics.effective_sale_count, todayBefore.effective_sale_count + 1);
    assert.equal(after.report.today.metrics.effective_total_centavos, todayBefore.effective_total_centavos + sale.total_centavos);
    assert.match(money(after.report.today.metrics.effective_total_centavos), MONEY);
  }
});

test("the demo answers a substantial part of the desktop command surface", () => {
  const routed = routedCommands();
  assert.ok(routed.length >= 55, `only ${routed.length} commands routed`);
  for (const required of ["confirm_sale_command", "list_sales_history_command", "dashboard_command", "list_movement_ledger_command", "create_backup_command"]) {
    assert.ok(routed.includes(required), `${required} is not routed`);
  }
});

test("every seeded product answers a real photo through the image commands", async () => {
  resetDemoState();
  const page = await browseProducts({ page_size: 50 });
  assert.ok(page.products.length >= 25, `only ${page.products.length} products seeded`);

  for (const product of page.products) {
    const label = `${product.sku} (${product.name})`;
    const thumbnail = await catalogProductImageCommands.thumbnail({ product_id: product.product_id, expected_revision: product.revision });
    assert.equal(thumbnail.kind, "success", `${label} has no catalog thumbnail: ${JSON.stringify(thumbnail).slice(0, 160)}`);
    if (thumbnail.kind !== "success") continue;
    assert.equal(thumbnail.product_id, product.product_id);
    assert.equal(thumbnail.revision, product.revision);
    assert.match(thumbnail.src, /^data:image\/jpeg;base64,\/9j\//, `${label} is not a JPEG`);

    const sales = await catalogProductImageCommands.salesThumbnail(product.product_id);
    assert.equal(sales.kind, "success", `${label} has no sales thumbnail`);
    if (sales.kind === "success") assert.equal(sales.src, thumbnail.src);

    const original = await catalogProductImageCommands.salesOriginal(product.product_id);
    assert.equal(original.kind, "success", `${label} has no full-size image`);
  }
  assert.equal((await catalogProductImageCommands.salesThumbnail(99_999)).kind, "unavailable", "an unknown product must not invent an image");
});

test("a stale catalog revision is reported instead of serving the current photo", async () => {
  resetDemoState();
  const stale = await catalogProductImageCommands.thumbnail({ product_id: 1, expected_revision: 99 });
  assert.equal(stale.kind, "error");
  if (stale.kind === "error") assert.equal(stale.code, "stale_catalog_record");
});

test("money renders in Argentine pesos and the inputs still parse what the user types", () => {
  assert.equal(formatBs(5_200_000), "$ 52.000,00");
  assert.equal(formatBs(320_000), "$ 3.200,00");
  assert.equal(formatBs(99), "$ 0,99");
  assert.match(money(1_850_000), MONEY);
  // Money inputs stay ungrouped so the parser keeps accepting the typed amount.
  assert.equal(formatBsInput(5_200_000), "52000,00");
  assert.equal(parseOptionalBs(formatBsInput(5_200_000)), 5_200_000);
  assert.equal(parseOptionalBs(formatBsInput(320_000)), 320_000);
});

test("the photo set stays in sync with the seed, the credits and the fetch script", async () => {
  resetDemoState();
  const page = await browseProducts({ page_size: 50 });
  const skus = page.products.map((product) => product.sku).sort();
  assert.deepEqual(Object.keys(DEMO_PHOTO_URLS).sort(), skus, "one photo entry per seeded SKU");

  // Each entry points at a real JPEG committed next to the generated module: Vite turns
  // the URL into a hashed asset, tsx resolves it to a file: URL, and the bytes on disk
  // are what the runtime encoder serves.
  const digests = skus.map((sku) => {
    const url = DEMO_PHOTO_URLS[sku];
    assert.equal(url.protocol, "file:", `${sku} did not resolve to a local file under tsx`);
    const bytes = readFileSync(url);
    assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff], `${sku} is not a JPEG file`);
    return createHash("sha256").update(bytes).digest("hex");
  });
  assert.equal(new Set(digests).size, skus.length, "two products share a photo");

  const credits = readFileSync("PHOTO-CREDITS.md", "utf8");
  const fetchScript = readFileSync("scripts/fetch-drink-photos.mjs", "utf8");
  for (const sku of skus) {
    const row = new RegExp(`^\\| ${sku} \\| \\[([^\\]]+)\\]\\(https://commons\\.wikimedia\\.org/wiki/Special:FilePath/\\S+\\) \\| ([^|]+) \\| ([^|]+) \\|$`, "m").exec(credits);
    assert.ok(row, `${sku} has no PHOTO-CREDITS.md row`);
    if (!row) continue;
    assert.ok(row[2].trim() && row[3].trim(), `${sku} is credited without an author or license`);
    assert.ok(fetchScript.includes(`{ sku: "${sku}", title: "File:${row[1]}"`), `${sku} fetches a different file than it credits`);
  }
});

test("the catalog edit dialog opens, aligns and saves the selected record", async () => {
  resetDemoState();
  // The screen asks for the flat metadata record; an envelope the decoder does not
  // recognise makes every product uneditable.
  const product = await catalogMaintenanceCommands.detail({ target: "product", entity_id: 2 });
  assert.equal(product.kind, "success", `detail returned ${JSON.stringify(product).slice(0, 200)}`);
  if (product.kind === "success") {
    assert.equal(product.detail.target, "product");
    assert.equal(product.detail.entity_id, 2);
    if (product.detail.target === "product") assert.equal(product.detail.sku, "CER-002");
  }
  const category = await catalogMaintenanceCommands.detail({ target: "category", entity_id: 1 });
  assert.equal(category.kind, "success", `category detail returned ${JSON.stringify(category).slice(0, 200)}`);

  render(createElement(App));
  await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /^Catálogo/ }));
  const [edit] = await screen.findAllByRole("button", { name: "Editar" }, { timeout: 5000 });
  await user.click(edit);
  // The dialog only renders the record's own name and category when the metadata
  // detail resolved; the error state shows the list label and a message instead.
  await waitFor(() => assert.match(document.body.textContent ?? "", /Editar Quilmes Cristal 1 L/), { timeout: 5000 });
  assert.match(document.body.textContent ?? "", /Categoría: Cerveza/, "the dialog did not load the record");
  assert.match(document.body.textContent ?? "", /Precio actual de compra/, "the dialog did not render the editable fields");
  assert.doesNotMatch(document.body.textContent ?? "", /No se pudo cargar el detalle del registro seleccionado/);

  // src/demo.css collapses the redundant per-segment label so the location select lines
  // up with the field beside it; the rule must still match a real element.
  const segmentLabel = document.querySelector('[data-ui-catalog-edit-dialog] [data-ui-location-picker] fieldset > div:only-of-type > label');
  assert.ok(segmentLabel, "the location segment label the alignment rule targets is gone");
  assert.equal(segmentLabel?.textContent?.trim(), "Zona");
  // jsdom does not apply the imported stylesheet, so pin the rule and its import
  // instead: deleting either would otherwise leave this test green.
  const demoCss = readFileSync("src/demo.css", "utf8");
  for (const [rule, why] of [
    [/\[data-ui-catalog-edit-dialog\] \[data-ui-location-picker\] fieldset > div:only-of-type > label \{[^}]*clip-path: inset\(50%\)/, "the redundant segment label must stay visually hidden"],
    [/\[data-ui-catalog-edit-dialog\] \[data-ui-location-picker\] \{[^}]*margin-block: 0/, "the picker's 12px block margin must stay removed inside the dialog"],
    [/\[data-ui-catalog-edit-dialog\] \[data-ui-location-picker\] > fieldset > legend \{[^}]*margin: 0 0 var\(--space-2\)/, "the legend must keep the field's 8px gap to its control"],
    [/\[data-ui-inventory-gallery\] \[data-ui-inventory-image-area\] \{[^}]*overflow: hidden/, "the inventory gallery image area must contain an out-of-shape photo"],
    [/\[data-ui-inventory-gallery\] \[data-ui-inventory-image-area\] > img \{[^}]*object-fit: contain/, "the inventory gallery photo must letterbox, not stretch"],
    [/--demo-sales-rail-offset: 40px/, "the sales rail offset must stay at the measured 40px"],
    [/--demo-inventory-rail-offset: 66px/, "the inventory rail offset must stay at the measured 66px"],
    [/\[data-ui-sale-layout\] > \[data-ui-panel\]:has\(> \[data-ui-sale-summary\]\) \{[^}]*margin-block-start: var\(--demo-sales-rail-offset\)/, "the sales summary must start level with the search card"],
    [/\[data-ui-inventory-layout\] > \[data-ui-panel\]\[data-ui-inventory-alert-panel\] \{[^}]*margin-block-start: var\(--demo-inventory-rail-offset\)/, "the stock alerts panel must start level with the search card"],
  ] as Array<[RegExp, string]>) {
    assert.match(demoCss, rule, `src/demo.css lost an alignment rule: ${why}`);
  }
  assert.match(readFileSync("src/main.ts", "utf8"), /import "\.\/demo\.css";/, "src/main.ts stopped loading src/demo.css");

  // Saving goes through the same revision the dialog just read: the renamed product
  // must reach the catalog with no failure banner.
  const name = document.querySelector('input[value="Quilmes Cristal 1 L"]') as HTMLInputElement | null;
  assert.ok(name, "the dialog did not render the product name field");
  if (!name) return;
  await user.clear(name);
  await user.type(name, "Quilmes Cristal 1 L (barra)");
  await user.click(screen.getByRole("button", { name: /Guardar metadatos/ }));
  await waitFor(() => assert.match(document.body.textContent ?? "", /Quilmes Cristal 1 L \(barra\)/), { timeout: 5000 });
  assert.doesNotMatch(document.body.textContent ?? "", /No se pudo completar el cambio del catálogo/);
  cleanup();
});
