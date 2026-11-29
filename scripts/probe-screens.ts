// Diagnostic: renders the real App against the demo transport and reports, screen by
// screen, what it shows and which mock routes are still missing. Not a test.
//   npx tsx --import ./test/dom.ts scripts/probe-screens.ts
import { createElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "../vendor/velay/ui/app.ts";

const missing = new Set<string>();
const originalError = console.error;
console.error = (...args: unknown[]) => {
  const text = args.map(String).join(" ");
  const match = /command "([a-z_]+)" has no mock route/.exec(text);
  if (match) missing.add(match[1]);
  originalError(...args);
};

const NAV = ["Métricas", "Ventas", "Inventario", "Catálogo", "Alta de productos", "Historial de ventas", "Reportes", "Copia y restauración"];

render(createElement(App));
await waitFor(() => screen.getByRole("button", { name: "Métricas" }), { timeout: 5000 });

const user = userEvent.setup();
function summarize(label: string) {
  const content = document.querySelector("[data-ui-shell-content]");
  const text = (content?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 260);
  console.log(`\n### ${label}\n${text || "(vacío)"}`);
}

for (const label of NAV) {
  const button = await screen.findByRole("button", { name: new RegExp(`^${label}`) });
  await user.click(button);
  await new Promise((resolve) => setTimeout(resolve, 400));
  summarize(label);
}

console.log(`\n### rutas faltantes (${missing.size})\n${[...missing].sort().join("\n") || "ninguna"}`);
process.exit(0);
