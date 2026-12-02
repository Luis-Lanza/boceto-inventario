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
import { browseProducts, browseSalesProducts, catalogMaintenanceCommands, catalogProductImageCommands } from "../vendor/velay/commands/catalog.ts";
import { createProduct } from "../vendor/velay/commands/onboarding.ts";
import { inventoryCommands } from "../vendor/velay/commands/inventory.ts";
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
      // Two prices per product: purchase and sale. Nothing asks for a price floor.
      assert.doesNotMatch(document.body.textContent ?? "", /precio mínimo/i, `${label} still shows a minimum sale price`);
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

test("the product form and the catalog edit dialog ask for two prices only", async () => {
  resetDemoState();
  render(createElement(App));
  await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });
  const user = userEvent.setup();

  // Alta de productos: purchase and sale price, and no floor field.
  await user.click(await screen.findByRole("button", { name: /^Alta de productos/ }));
  await waitFor(() => assert.ok(document.querySelector("input#list-price"), "the product form did not render its sale price"), { timeout: 5000 });
  assert.ok(document.querySelector("input#purchase-price"), "the product form lost the purchase price");
  assert.equal(document.querySelector("input#minimum-sale-price"), null, "the product form still asks for a minimum sale price");
  assert.equal(screen.queryByLabelText("Precio mínimo de venta ($)"), null, "the product form still labels a minimum sale price");

  // Catálogo: the edit dialog keeps both prices and offers no floor field.
  await user.click(await screen.findByRole("button", { name: /^Catálogo/ }));
  const [edit] = await screen.findAllByRole("button", { name: "Editar" }, { timeout: 5000 });
  await user.click(edit);
  await waitFor(() => assert.match(document.body.textContent ?? "", /Precio actual de compra/), { timeout: 5000 });
  assert.ok(document.querySelector("input#catalog-edit-purchase-price-centavos"), "the edit dialog lost the purchase price");
  assert.ok(document.querySelector("input#catalog-edit-sale-price"), "the edit dialog lost the sale price");
  assert.equal(document.querySelector("input#catalog-edit-minimum-price"), null, "the edit dialog still asks for a minimum sale price");
  assert.doesNotMatch(document.body.textContent ?? "", /precio mínimo/i, "the edit dialog still shows a minimum sale price");
});

test("the product detail shows purchase and sale price with no floor", async () => {
  resetDemoState();
  const page = await browseSalesProducts({ query: "", category_id: null, stock_state: "all", activity: "active", page: 1, page_size: 20 });
  const product = page.products[0];

  render(createElement(App));
  await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /^Ventas/ }));
  const [print] = await screen.findAllByRole("button", { name: "Ver detalles" }, { timeout: 5000 });
  await user.click(print);
  await waitFor(() => assert.ok(document.querySelector("[data-ui-sales-product-detail-facts]"), "the product detail did not open"), { timeout: 5000 });
  const facts = document.querySelector("[data-ui-sales-product-detail-facts]")?.textContent ?? "";
  assert.ok(facts.includes("Precio de venta"), "the detail lost the sale price");
  assert.ok(facts.includes(money(product.sale_price_centavos)), "the detail does not show the sale price");
  assert.ok(facts.includes("Precio de compra"), "the detail lost the purchase price");
  assert.doesNotMatch(facts, /precio mínimo/i, "the detail still shows a minimum sale price");
});

test("the cart charges the sale price and offers no price field", async () => {
  resetDemoState();
  const page = await browseSalesProducts({ query: "", category_id: null, stock_state: "all", activity: "active", page: 1, page_size: 20 });
  const product = page.products[0];

  render(createElement(App));
  await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /^Ventas/ }));
  const [add] = await screen.findAllByRole("button", { name: "Agregar" }, { timeout: 5000 });
  await user.click(add);
  await user.click(await screen.findByRole("button", { name: "Revisar y cobrar" }, { timeout: 5000 }));
  await waitFor(() => assert.ok(document.querySelector("[data-ui-sale-cart-row]"), "the checkout dialog did not open"), { timeout: 5000 });

  const row = document.querySelector("[data-ui-sale-cart-row]") as HTMLElement;
  assert.ok(row.textContent?.includes(`Precio de venta: ${money(product.sale_price_centavos)}`), "the cart line does not show the sale price");
  assert.ok(row.textContent?.includes(`Subtotal: ${money(product.sale_price_centavos)}`), "the cart line is not charged the sale price");
  assert.doesNotMatch(row.textContent ?? "", /Mín\.|precio mínimo/i, "the cart line still shows a minimum sale price");
  assert.ok(row.querySelector('[data-ui-sale-cart-controls] input[data-ui-quantity]'), "the cart line lost its quantity control");
  assert.equal(row.querySelector("input[data-ui-money]"), null, "the cart line still offers an editable price");
  assert.equal(screen.queryByLabelText("Precio de venta ($)"), null, "the cart line still labels an editable price");

  const total = document.querySelector("[data-ui-checkout-total]");
  assert.ok(total?.textContent?.includes(money(product.sale_price_centavos)), `the checkout total is not the sale price: ${total?.textContent}`);

  // With no price field to land on, the checkout dialog still takes focus itself.
  const dialog = row.closest('[role="dialog"]');
  assert.ok(dialog, "the checkout dialog has no dialog container");
  assert.ok(dialog?.contains(document.activeElement), `the checkout dialog opened without taking focus: ${document.activeElement?.outerHTML.slice(0, 120)}`);
});

test("a sale is only charged the product's sale price", async () => {
  resetDemoState();
  const catalog = await browseProducts({ page_size: 50 });
  const product = catalog.products.find((candidate) => candidate.product_id === 1);
  assert.ok(product, "product 1 is missing from the seed");
  if (!product) return;
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const today = iso(new Date());
  const historyBefore = await salesHistoryCommands.list(today, today);
  assert.equal(historyBefore.kind, "success");
  const dashboardBefore = await dashboardCommands.load();
  assert.equal(dashboardBefore.kind, "success");

  // A captured price that is not the current sale price is a stale catalog record.
  const stale = await confirmSale({
    request_id: crypto.randomUUID(),
    lines: [{ product_id: product.product_id, quantity: 2, captured_unit_price_centavos: product.sale_price_centavos + 10_000 }],
    payment: { amount_tendered_centavos: 1_000_000, qr_applied_centavos: null },
  });
  assert.notEqual(stale.kind, "success", "a sale captured at another price must not be charged");
  assert.equal(stale.kind, "stale_catalog_record");
  if (stale.kind === "stale_catalog_record") assert.equal(stale.current_unit_price_centavos, product.sale_price_centavos);

  // The optional final price may only repeat the captured one: no discounts, no surcharges.
  const discounted = await confirmSale({
    request_id: crypto.randomUUID(),
    lines: [{ product_id: product.product_id, quantity: 2, captured_unit_price_centavos: product.sale_price_centavos, final_unit_price_centavos: product.sale_price_centavos - 50_000 }],
    payment: { amount_tendered_centavos: 1_000_000, qr_applied_centavos: null },
  });
  assert.notEqual(discounted.kind, "success", "a sale at a different final price must not be charged");
  assert.equal(discounted.kind, "error");
  if (discounted.kind === "error") assert.equal(discounted.code, "invalid_final_price");

  // Neither attempt moved stock or left a trace in history or the dashboard.
  const catalogAfter = await browseProducts({ page_size: 50 });
  assert.equal(catalogAfter.products.find((candidate) => candidate.product_id === product.product_id)?.available_quantity, product.available_quantity, "a refused sale moved stock");
  const historyAfter = await salesHistoryCommands.list(today, today);
  assert.equal(historyAfter.kind, "success");
  if (historyBefore.kind === "success" && historyAfter.kind === "success") {
    assert.equal(historyAfter.sales.length, historyBefore.sales.length, "a refused sale was recorded in history");
  }
  const dashboardAfter = await dashboardCommands.load();
  assert.equal(dashboardAfter.kind, "success");
  if (dashboardBefore.kind === "success" && dashboardAfter.kind === "success") {
    assert.equal(dashboardAfter.report.today.metrics.effective_sale_count, dashboardBefore.report.today.metrics.effective_sale_count, "a refused sale was counted");
    assert.equal(dashboardAfter.report.today.metrics.effective_total_centavos, dashboardBefore.report.today.metrics.effective_total_centavos, "a refused sale moved the takings");
  }
});

test("product creation, catalog edit and stock entry keep two prices and no floor", async () => {
  resetDemoState();

  // Every browse answer still carries the key the decoders require, always the sale price.
  const catalog = await browseProducts({ page_size: 50 });
  assert.ok(catalog.products.length > 0, "the catalog browse returned no products");
  for (const product of catalog.products) {
    assert.equal(product.minimum_sale_price_centavos, product.sale_price_centavos, `${product.sku} answers a floor other than its sale price`);
  }
  const sales = await browseSalesProducts({ query: "", category_id: null, stock_state: "all", activity: "active", page: 1, page_size: 20 });
  assert.ok(sales.products.length > 0, "the sales browse returned no products");
  for (const product of sales.products) {
    assert.equal(product.minimum_sale_price_centavos, product.sale_price_centavos, `${product.sku} answers a floor other than its sale price`);
  }

  // Alta de productos: the wizard still sends the key, and a floor below the sale price is
  // ignored, so the created product answers two prices.
  const created = await createProduct({
    sku: "TEST-001", name: "Producto sin piso", category_id: 1,
    purchase_price_centavos: 100_000, sale_price_centavos: 200_000, minimum_sale_price_centavos: 10_000,
    opening_quantity: 5, attribute_values: [],
  });
  assert.equal(created.kind, "success", `createProduct returned ${JSON.stringify(created).slice(0, 200)}`);
  if (created.kind !== "success") return;
  assert.equal(created.sale_price_centavos, 200_000);
  assert.equal(created.minimum_sale_price_centavos, 200_000, "the created product answers a floor other than its sale price");

  const productDetail = async (product_id: number) => {
    const response = await catalogMaintenanceCommands.detail({ target: "product", entity_id: product_id });
    assert.equal(response.kind, "success", `the product detail returned ${JSON.stringify(response).slice(0, 200)}`);
    return response.kind === "success" && response.detail.target === "product" ? response.detail : null;
  };
  const createdDetail = await productDetail(created.product_id);
  assert.equal(createdDetail?.sale_price_centavos, 200_000);
  assert.equal(createdDetail?.minimum_sale_price_centavos, 200_000, "the product detail answers a floor other than its sale price");

  // A sale captured at the sale price is charged exactly that.
  const sale = await confirmSale({
    request_id: crypto.randomUUID(),
    lines: [{ product_id: created.product_id, quantity: 2, captured_unit_price_centavos: 200_000 }],
    payment: { amount_tendered_centavos: 500_000, qr_applied_centavos: null },
  });
  assert.equal(sale.kind, "success", `a sale at the sale price was refused: ${JSON.stringify(sale).slice(0, 200)}`);
  if (sale.kind === "success") assert.equal(sale.total_centavos, 400_000);

  // Edición de catálogo: purchase and sale price save, the floor in the payload is ignored.
  const current = await productDetail(created.product_id);
  assert.ok(current, "the created product lost its detail before the edit");
  if (!current) return;
  const edited = await catalogMaintenanceCommands.edit({
    target: "product", entity_id: created.product_id,
    expected_revision: current.revision, expected_category_revision: current.category_revision,
    sku: created.sku, name: "Producto sin piso (barra)",
    purchase_price_centavos: 120_000, sale_price_centavos: 250_000, minimum_sale_price_centavos: 10_000,
    low_stock_threshold: 1, attribute_values: [],
  });
  assert.equal(edited.kind, "success", `the catalog edit was refused: ${JSON.stringify(edited).slice(0, 200)}`);
  const afterEdit = await productDetail(created.product_id);
  assert.equal(afterEdit?.name, "Producto sin piso (barra)");
  assert.equal(afterEdit?.purchase_price_centavos, 120_000);
  assert.equal(afterEdit?.sale_price_centavos, 250_000);
  assert.equal(afterEdit?.minimum_sale_price_centavos, 250_000, "the catalog edit stored a floor below the sale price");

  // Ingreso de stock: a new sale price is accepted and the floor follows it.
  const entry = await inventoryCommands.confirmStockEntry({
    request_id: crypto.randomUUID(), product_id: created.product_id, quantity: 3,
    sale_price_centavos: 300_000, minimum_sale_price_centavos: 10_000, note: null,
  });
  assert.equal(entry.kind, "success", `the stock entry was refused: ${JSON.stringify(entry).slice(0, 200)}`);
  if (entry.kind === "success") assert.equal(entry.resulting_quantity, 6, "the stock entry did not add to the sold-out balance");
  const afterEntry = await productDetail(created.product_id);
  assert.equal(afterEntry?.sale_price_centavos, 300_000);
  assert.equal(afterEntry?.minimum_sale_price_centavos, 300_000, "the stock entry stored a floor below the sale price");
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
    // Each selector is required on its own: both must declare the two-line reservation,
    // whether they share one rule or live in separate rules.
    [/\[data-ui-catalog-general\] > \[data-ui-field\] > label[^{]*\{[^}]*min-block-size: 2lh/, "the field labels in Datos generales must reserve two lines"],
    [/\[data-ui-catalog-general\] \[data-ui-location-picker\] > fieldset > legend[^{]*\{[^}]*min-block-size: 2lh/, "the location legend in Datos generales must reserve two lines"],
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
