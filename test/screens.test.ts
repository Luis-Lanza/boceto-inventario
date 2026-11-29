// Evidence for the demo: the real App renders every screen against the mock
// transport, and a sale made through the vendored commands reaches the sampled
// history. Both assert observable behavior through the public surface — the same
// entry point a browser uses.
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "../vendor/velay/ui/app.ts";
import { resetDemoState } from "../src/mock/store.ts";
import { routedCommands } from "../src/mock/registry.ts";
import { confirmSale } from "../vendor/velay/commands/confirm-sale.ts";
import { salesHistoryCommands } from "../vendor/velay/commands/sales-history.ts";
import { dashboardCommands } from "../vendor/velay/commands/dashboard.ts";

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

const money = (centavos: number) => `Bs ${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, "0")}`;

test("every screen renders real seeded data without an unregistered command", async () => {
  resetDemoState();
  const tracking = trackUnroutedCommands();
  try {
    render(createElement(App));
    await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });
    await waitFor(() => assert.match(document.body.textContent ?? "", /Total efectivo/), { timeout: 5000 });
    const brand = document.querySelector("[data-ui-shell-identity]");
    assert.equal(brand?.textContent?.trim(), "SPELLWARE", "the sidebar shows the demo brand");

    const user = userEvent.setup();
    for (const label of NAV) {
      await user.click(await screen.findByRole("button", { name: new RegExp(`^${label}`) }));
      await waitFor(() => assert.equal(document.querySelectorAll("[data-ui-shell-content]").length, 1));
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
    lines: [{ product_id: 1, quantity: 2, captured_unit_price_centavos: 5_200_000 }],
    payment: { amount_tendered_centavos: 11_000_000, qr_applied_centavos: null },
  });
  assert.equal(sale.kind, "success", `confirmSale returned ${JSON.stringify(sale).slice(0, 200)}`);
  if (sale.kind !== "success") return;
  assert.equal(sale.total_centavos, 10_400_000);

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
    assert.match(money(after.report.today.metrics.effective_total_centavos), /^Bs \d+,\d{2}$/);
  }
});

test("the demo answers a substantial part of the desktop command surface", () => {
  const routed = routedCommands();
  assert.ok(routed.length >= 55, `only ${routed.length} commands routed`);
  for (const required of ["confirm_sale_command", "list_sales_history_command", "dashboard_command", "list_movement_ledger_command", "create_backup_command"]) {
    assert.ok(routed.includes(required), `${required} is not routed`);
  }
});
