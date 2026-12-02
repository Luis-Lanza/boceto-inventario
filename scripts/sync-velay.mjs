#!/usr/bin/env node
// Vendors the Velay frontend (UI + command decoders) into vendor/velay, preserving
// the relative import layout so `../commands/x.ts` keeps resolving inside the demo.
//
// Five things change during the copy, all mechanical:
//   1. test files stay behind (they import node:test and Tauri IPC mocks);
//   2. `@tauri-apps/api/core` is rewritten to this demo's mock transport, which is
//      what makes the frontend runnable in a browser. One specifier, one seam;
//   3. the sidebar brand label becomes the demo's brand (DEMO_BRAND);
//   4. money is rendered in Argentine pesos (ARS, "$"), the demo's own market, with
//      thousands grouping — the product itself is built for bolivianos;
//   5. the demo keeps two prices per product (purchase and sale) and always charges
//      the sale price, so the minimum-sale-price field and the editable unit price
//      leave the vendored screens (FIXED_PRICE_RULES).
//
// Velay itself is never modified: this only reads it. Run after pulling Velay:
//   npm run sync:velay
// The demo-only rewrites (brand, currency, fixed price) can also be re-applied to
// the already vendored copy without reading Velay at all:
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

// A product carries two prices in this demo: what it cost and what it sells for.
// Every line is charged exactly the sale price, so the minimum-sale-price field and
// the editable unit price are removed from the vendored screens. The wire contract
// with `vendor/velay/commands` is untouched: the mock keeps answering
// `minimum_sale_price_centavos` (always the sale price) and the sale request keeps
// sending `captured_unit_price_centavos`.
//
// Each rule is anchored on the exact Velay text it rewrites, so a Velay redesign
// fails loudly here instead of shipping a demo that still asks for a minimum price.
// The rewritten files start with FIXED_PRICE_MARK, which makes re-running these
// rewrites over an already-rewired tree a no-op. The stylesheet gets the same marker
// in its own comment syntax, because `//` is not a CSS comment.
const FIXED_PRICE_MARK = "// demo: precio fijo — sin precio mínimo de venta y sin edición del precio de venta.";
const FIXED_PRICE_CSS_MARK = "/* demo: precio fijo — sin precio mínimo de venta y sin edición del precio de venta. */";
const fixedPriceMark = (file) => (file.endsWith(".css") ? FIXED_PRICE_CSS_MARK : FIXED_PRICE_MARK);
const text = (...lines) => `${lines.join("\n")}\n`;

const FIXED_PRICE_RULES = {
  "ui/sales/sale-flow.ts": [
    {
      what: "draft line shape",
      find: text(
        "  captured_unit_price_centavos: number;",
        "  sale_price_centavos: number; minimum_price_centavos: number;",
        "  /** The controlled Spanish input, kept as text so malformed edits remain visible. */",
        "  final_price_input: string;",
        "};",
      ),
      replace: text(
        "  /** The price the browse result showed; every line is charged exactly this amount. */",
        "  captured_unit_price_centavos: number;",
        "  sale_price_centavos: number;",
        "};",
      ),
    },
    {
      what: "draft unit price helper",
      find: text(
        'export function finalPriceCentavos(line: Pick<DraftLine, "final_price_input">): number | null { try { return parseOptionalBs(line.final_price_input); } catch { return null; } }',
        'export function effectiveDraftUnitPriceCentavos(line: Pick<DraftLine, "final_price_input" | "captured_unit_price_centavos">): number {',
        "  const explicit = finalPriceCentavos(line);",
        "  return checkedDraftCentavos(explicit ?? line.captured_unit_price_centavos);",
        "}",
      ),
      replace: text(
        'export function effectiveDraftUnitPriceCentavos(line: Pick<DraftLine, "captured_unit_price_centavos">): number {',
        "  return checkedDraftCentavos(line.captured_unit_price_centavos);",
        "}",
      ),
    },
    {
      what: "line subtotal input",
      find: 'export function draftLineSubtotalCentavos(line: Pick<DraftLine, "quantity" | "final_price_input" | "captured_unit_price_centavos">): number {',
      replace: 'export function draftLineSubtotalCentavos(line: Pick<DraftLine, "quantity" | "captured_unit_price_centavos">): number {',
    },
    {
      what: "draft total input",
      find: 'export function draftTotalCentavos(lines: readonly Pick<DraftLine, "quantity" | "final_price_input" | "captured_unit_price_centavos">[]): number {',
      replace: 'export function draftTotalCentavos(lines: readonly Pick<DraftLine, "quantity" | "captured_unit_price_centavos">[]): number {',
    },
    {
      what: "sale state shape",
      find: text(
        "  persisted_summary: PersistedSaleSummary | null; price_errors: Record<number, string>; focus_price_product_id: number | null;",
        "};",
      ),
      replace: text("  persisted_summary: PersistedSaleSummary | null;", "};"),
    },
    {
      what: "sale initial state",
      find: "persisted_summary: null, price_errors: {}, focus_price_product_id: null };",
      replace: "persisted_summary: null };",
    },
    {
      what: "editable price action",
      find: text('  | { type: "line_final_price_changed"; product_id: number; value: string }'),
      replace: "",
    },
    {
      what: "price error actions",
      find: text(
        '  | { type: "final_price_validation_failed"; message: string }',
        '  | { type: "minimum_price_violation"; product_id: number; current_minimum_unit_price_centavos: number }',
      ),
      replace: "",
    },
    {
      what: "price error helpers",
      find: text(
        "function priceError(value: string, minimum: number): string | undefined {",
        "  let parsed: number | null;",
        "  try { parsed = parseOptionalBs(value); } catch { return INVALID_FINAL_PRICE; }",
        "  if (parsed === null) return INVALID_FINAL_PRICE;",
        "  if (parsed <= 0) return POSITIVE_FINAL_PRICE;",
        "  return parsed < minimum ? `El precio de venta no puede ser menor que el precio mínimo de ${formatBs(minimum)}.` : undefined;",
        "}",
        'function resetIntent(state: SaleState): SaleState { return { ...state, request_id: null, confirmation: "idle", feedback: null, focus_price_product_id: null }; }',
        'function withPriceError(state: SaleState, product_id: number, error: string | undefined): Record<number, string> { const errors = { ...state.price_errors }; if (error) errors[product_id] = error; else delete errors[product_id]; return errors; }',
      ),
      replace: text(
        'function resetIntent(state: SaleState): SaleState { return { ...state, request_id: null, confirmation: "idle", feedback: null }; }',
      ),
    },
    {
      what: "added line floor",
      find: text(
        "        const minimumPrice = Number.isSafeInteger(action.product.minimum_sale_price_centavos) ? action.product.minimum_sale_price_centavos : salePrice;",
      ),
      replace: "",
    },
    {
      what: "added line draft",
      find: "captured_unit_price_centavos: salePrice, sale_price_centavos: salePrice, minimum_price_centavos: minimumPrice, final_price_input: formatBsInput(salePrice) }",
      replace: "captured_unit_price_centavos: salePrice, sale_price_centavos: salePrice }",
    },
    {
      what: "removed line cleanup",
      find: text(
        "      const price_errors = { ...state.price_errors }; delete price_errors[action.product_id];",
        '      return { ...resetIntent(state), lines: state.lines.filter((line) => line.product_id !== action.product_id), price_errors };',
      ),
      replace: text(
        '      return { ...resetIntent(state), lines: state.lines.filter((line) => line.product_id !== action.product_id) };',
      ),
    },
    {
      what: "editable price case",
      find: text(
        '    case "line_final_price_changed": {',
        "      const line = state.lines.find((candidate) => candidate.product_id === action.product_id);",
        "      if (!line) return state;",
        "      const error = priceError(action.value, line.minimum_price_centavos);",
        '      if (line.final_price_input === action.value) return { ...state, price_errors: withPriceError(state, action.product_id, error), focus_price_product_id: error ? action.product_id : null, feedback: null };',
        '      return { ...resetIntent(state), lines: state.lines.map((line) => line.product_id === action.product_id ? { ...line, final_price_input: action.value } : line), price_errors: withPriceError(state, action.product_id, error) };',
        "    }",
      ),
      replace: "",
    },
    {
      what: "dead price rejection messages",
      find: text(
        'export const INVALID_FINAL_PRICE = "Ingresá un precio de venta válido en $, con hasta dos decimales.";',
        'export const POSITIVE_FINAL_PRICE = "El precio de venta debe ser mayor que cero.";',
      ),
      replace: "",
    },
    {
      what: "price rejection cases",
      find: text(
        '    case "final_price_validation_failed": {',
        "      const product_id = state.lines.find((line) => finalPriceCentavos(line) === 0)?.product_id;",
        '      if (product_id === undefined) return { ...state, confirmation: "error", feedback: POSITIVE_FINAL_PRICE };',
        '      return { ...resetIntent(state), confirmation: "error", price_errors: { ...state.price_errors, [product_id]: POSITIVE_FINAL_PRICE }, focus_price_product_id: product_id, feedback: POSITIVE_FINAL_PRICE };',
        "    }",
        '    case "minimum_price_violation": {',
        "      const line = state.lines.find((candidate) => candidate.product_id === action.product_id);",
        '      if (!line) return { ...state, confirmation: "error", feedback: "El precio mínimo actual no está disponible." };',
        "      const message = `El precio mínimo actual es ${formatBs(action.current_minimum_unit_price_centavos)}. Ajustá el precio de venta para continuar.`;",
        '      return { ...resetIntent(state), confirmation: "error", lines: state.lines.map((candidate) => candidate.product_id === action.product_id ? { ...candidate, minimum_price_centavos: action.current_minimum_unit_price_centavos } : candidate), price_errors: { ...withPriceError(state, action.product_id, priceError(line.final_price_input, action.current_minimum_unit_price_centavos)), [action.product_id]: message }, focus_price_product_id: action.product_id, feedback: message };',
        "    }",
      ),
      replace: "",
    },
  ],
  "ui/sales/sale-session.ts": [
    {
      what: "sale session edits",
      find: '  "add_product" | "remove_product" | "line_quantity_changed" | "line_final_price_changed" | "payment_changed" | "discard"',
      replace: '  "add_product" | "remove_product" | "line_quantity_changed" | "payment_changed" | "discard"',
    },
    {
      what: "sale focus",
      find: 'export type SaleFocus = { kind: "price"; product_id: number } | { kind: "payment"; field: keyof DraftPayment };',
      replace: 'export type SaleFocus = { kind: "payment"; field: keyof DraftPayment };',
    },
    {
      what: "settlement effects",
      find: text(
        '  | { kind: "inline_error"; message: string }',
        '  | { kind: "correction"; focus: SaleFocus | null };',
      ),
      replace: text('  | { kind: "inline_error"; message: string };'),
    },
    {
      what: "minimum price failure message",
      find: text('  minimum_price_violation: "El precio de venta está por debajo del mínimo actual.",'),
      replace: "",
    },
    {
      what: "sale flow imports",
      find: text(
        "import {",
        "  createSaleFlow, finalPriceCentavos, initialSaleState, parseOptionalBs,",
        '  type DraftPayment, type SaleAction, type SaleState,',
        '} from "./sale-flow.ts";',
      ),
      replace: text(
        "import {",
        "  createSaleFlow, initialSaleState, parseOptionalBs,",
        '  type DraftPayment, type SaleAction, type SaleState,',
        '} from "./sale-flow.ts";',
      ),
    },
    {
      what: "snapshot comparison",
      find: text(
        '      key === "price_errors" || key === "paymentErrors"',
        "        ? sameErrors(next[key], current[key]) : next[key] === current[key]);",
      ),
      replace: text(
        '      key === "paymentErrors" ? sameErrors(next[key], current[key]) : next[key] === current[key]);',
      ),
    },
    {
      what: "pre-confirmation price check",
      find: text(
        "      for (const line of state.lines) {",
        '        const validated = createSaleFlow(state, { type: "line_final_price_changed", product_id: line.product_id, value: line.final_price_input });',
        "        if (validated.price_errors[line.product_id]) {",
        "          state = validated;",
        "          publish();",
        '          return { kind: "validation", focus: { kind: "price", product_id: line.product_id } };',
        "        }",
        "      }",
      ),
      replace: "",
    },
    {
      what: "confirmation envelope",
      find: text(
        "        product_id: line.product_id, quantity: line.quantity,",
        "        captured_unit_price_centavos: line.captured_unit_price_centavos,",
        "        final_unit_price_centavos: finalPriceCentavos(line)!,",
        "      })), payment });",
      ),
      replace: text(
        "        product_id: line.product_id, quantity: line.quantity,",
        "        captured_unit_price_centavos: line.captured_unit_price_centavos,",
        "      })), payment });",
      ),
    },
    {
      what: "price correction branch",
      find: text(
        '      } else if (result?.kind === "minimum_price_violation" || (result?.kind === "error" && result.code === "invalid_final_price")) {',
        '        if (result.kind === "minimum_price_violation") transition({ type: "minimum_price_violation", ...result });',
        '        else transition({ type: "final_price_validation_failed", message: result.message });',
        "        envelope = null;",
        "        state = { ...state, request_id: null };",
        '        effect = { kind: "correction", focus: state.focus_price_product_id === null ? null : { kind: "price", product_id: state.focus_price_product_id } };',
        "      } else {",
      ),
      replace: text("      } else {"),
    },
  ],
  "ui/sales/sale-screen.ts": [
    {
      what: "cart price facts",
      find: text(
        '      createElement("div", { "data-ui-sale-price-facts": true },',
        '        createElement("span", { "data-ui-sales-list-price": true },',
        '          createElement("span", { "aria-hidden": true }, `Venta: ${formatBs(line.sale_price_centavos)}`),',
        '          createElement("span", { className: "sale-price-fact-accessible" }, `Precio de venta: ${formatBs(line.sale_price_centavos)}`)),',
        '        createElement("span", { "aria-hidden": true }, " · "),',
        '        createElement("span", { "data-ui-sales-minimum-price": true },',
        '          createElement("span", { "aria-hidden": true }, `Mín.: ${formatBs(line.minimum_price_centavos)}`),',
        '          createElement("span", { className: "sale-price-fact-accessible" }, `Precio mínimo de venta: ${formatBs(line.minimum_price_centavos)}`))),',
      ),
      replace: text(
        '      createElement("div", { "data-ui-sale-price-facts": true },',
        '        createElement("span", { "data-ui-sales-list-price": true },',
        '          createElement("span", { "aria-hidden": true }, `Venta: ${formatBs(line.sale_price_centavos)}`),',
        '          createElement("span", { className: "sale-price-fact-accessible" }, `Precio de venta: ${formatBs(line.sale_price_centavos)}`))),',
      ),
    },
    {
      what: "editable cart price field",
      find: /^ *createElement\(Field, \{ kind: "money", label: "Precio de venta \(\$\)".*\n/m,
      replace: "",
    },
    {
      what: "price focus effect",
      find: text(
        "  useEffect(() => {",
        "    if (state.focus_price_product_id === null || !mounted.current) return;",
        "    draftRef.current?.querySelector<HTMLInputElement>(`#sale-final-price-${state.focus_price_product_id}`)?.focus();",
        "  }, [state.focus_price_product_id]);",
      ),
      replace: "",
    },
    {
      what: "cart row map",
      find: "const cartItems = state.lines.map((line, index) => createElement(",
      replace: "const cartItems = state.lines.map((line) => createElement(",
    },
    {
      what: "checkout initial focus ref",
      find: " checkoutInitialFocusRef = useRef<HTMLInputElement>(null),",
      replace: "",
    },
    {
      what: "checkout initial focus target",
      find: "initialFocusRef: checkoutInitialFocusRef, ",
      replace: "",
    },
  ],
  // The stylesheet keeps two rules keyed on the price it no longer shows: the second
  // selector of the detail-fact grid rule (the floor used to share the row with the
  // purchase price) and the cart's minimum-price background override. Both are dead.
  "ui/styles.css": [
    {
      what: "dead minimum-price detail-fact selector",
      find: '[data-ui-sales-detail-fact="Precio de compra"], [data-ui-sales-detail-fact="Precio mínimo de venta"] { grid-column: auto; }\n',
      replace: '[data-ui-sales-detail-fact="Precio de compra"] { grid-column: auto; }\n',
    },
    {
      what: "dead minimum-price cart rule",
      find: "[data-ui-sales-checkout] [data-ui-sales-minimum-price] { background: transparent; }\n",
      replace: "",
    },
  ],
  "ui/catalog/catalog-maintenance-flow.ts": [
    {
      what: "catalog edit form",
      find: "purchase_price_centavos?: string; sale_price_centavos?: string; minimum_sale_price_centavos?: string; low_stock_threshold?: string;",
      replace: "purchase_price_centavos?: string; sale_price_centavos?: string; low_stock_threshold?: string;",
    },
    {
      what: "catalog edit form values",
      find: "minimum_sale_price_centavos: formatCatalogBs(detail.minimum_sale_price_centavos), ",
      replace: "",
    },
    {
      what: "catalog edit validation",
      find: text(
        '  const minimumPrice = parseCatalogBs(form.minimum_sale_price_centavos ?? "");',
        '  if (minimumPrice === null) errors.minimum_sale_price_centavos = "Ingresá un precio mínimo de venta válido en $.";',
        '  else if (salePrice !== null && minimumPrice > salePrice) errors.minimum_sale_price_centavos = "El precio mínimo no puede superar el precio de venta.";',
      ),
      replace: "",
    },
    {
      what: "catalog edit request",
      find: 'minimum_sale_price_centavos: parseCatalogBs(form.minimum_sale_price_centavos ?? "") as number',
      replace: 'minimum_sale_price_centavos: parseCatalogBs(form.sale_price_centavos ?? "") as number',
    },
  ],
  "ui/catalog/catalog-maintenance-screen.ts": [
    {
      what: "catalog field focus target",
      find: 'first === "minimum_sale_price_centavos" ? "catalog-edit-minimum-price" : ',
      replace: "",
    },
    {
      what: "catalog price error field",
      find: ' : ["invalid_minimum_sale_price", "minimum_sale_price_exceeds_sale_price"].includes(response.code) ? "minimum_sale_price_centavos"',
      replace: "",
    },
    {
      what: "catalog price error message",
      find: 'field_errors: response.code === "minimum_sale_price_exceeds_sale_price" ? { minimum_sale_price_centavos: "El precio mínimo no puede superar el precio de venta." } : fieldErrorsForCatalogEdit(detail, { ...form, [priceField]: "0" }) }',
      replace: 'field_errors: fieldErrorsForCatalogEdit(detail, { ...form, [priceField]: "0" }) }',
    },
  ],
  "ui/visual-system/catalog-edit-dialog.ts": [
    {
      what: "catalog minimum price field",
      find: /^ *createElement\(Field, \{ kind: "money", label: "Precio mínimo de venta \(\$\)".*\n/m,
      replace: "",
    },
  ],
  "ui/catalog/product-browser.ts": [
    {
      what: "sales detail price facts",
      find: text(
        '            ["Precio de compra", product.purchase_price_centavos === null ? "No registrado" : priceText(product.purchase_price_centavos)],',
        '            ["Precio mínimo de venta", priceText(product.minimum_sale_price_centavos)]].map(([label, value]) =>',
      ),
      replace: text(
        '            ["Precio de compra", product.purchase_price_centavos === null ? "No registrado" : priceText(product.purchase_price_centavos)]].map(([label, value]) =>',
      ),
    },
  ],
  "ui/onboarding/onboarding-screen.ts": [
    {
      what: "onboarding minimum price state",
      find: text('  const [minimumSalePrice, setMinimumSalePrice] = useState("");'),
      replace: "",
    },
    {
      what: "onboarding minimum price validation",
      find: ' : parseBsToCentavos(minimumSalePrice) === null ? "minimum-price" : parseBsToCentavos(minimumSalePrice)! > parseBsToCentavos(listPrice)! ? "minimum-price"',
      replace: "",
    },
    {
      what: "onboarding field focus",
      find: 'productErrors === "minimum-price" ? "minimum-sale-price" : ',
      replace: "",
    },
    {
      what: "onboarding create payload",
      find: "minimum_sale_price_centavos: parseBsToCentavos(minimumSalePrice)!,",
      replace: "minimum_sale_price_centavos: parseBsToCentavos(listPrice)!,",
    },
    {
      what: "onboarding server price error",
      find: ' : ["invalid_minimum_sale_price", "minimum_sale_price_exceeds_sale_price"].includes(response.code) ? "minimum-price"',
      replace: "",
    },
    {
      what: "onboarding server error focus",
      find: 'focus(priceField === "minimum-price" ? "minimum-sale-price" : priceField === "stock" ? "opening-stock" : priceField);',
      replace: 'focus(priceField === "stock" ? "opening-stock" : priceField);',
    },
    {
      what: "onboarding form reset",
      find: 'setListPrice(""); setMinimumSalePrice(""); setStock("");',
      replace: 'setListPrice(""); setStock("");',
    },
    {
      what: "onboarding minimum price field",
      find: /^ *h\(Field, \{ kind: "money", label: "Precio mínimo de venta \(\$\)".*\n/m,
      replace: text("        )),"),
    },
  ],
  "ui/inventory/inventory-flow.ts": [
    {
      what: "inventory product shape",
      find: "export interface InventoryProduct { product_id: number; name: string; sku?: string; primary_location_code?: string | null; available_quantity: number; sale_price_centavos?: number; minimum_sale_price_centavos?: number; }",
      replace: "export interface InventoryProduct { product_id: number; name: string; sku?: string; primary_location_code?: string | null; available_quantity: number; }",
    },
    {
      what: "inventory state shape",
      find: "purchase_price: string; sale_price: string; minimum_sale_price: string; note: string;",
      replace: "purchase_price: string; sale_price: string; note: string;",
    },
    {
      what: "inventory initial state",
      find: 'purchase_price: "", sale_price: "", minimum_sale_price: "", note: "",',
      replace: 'purchase_price: "", sale_price: "", note: "",',
    },
    {
      what: "inventory minimum price action",
      find: text('  | { type: "minimum_sale_price_changed"; value: string }'),
      replace: "",
    },
    {
      what: "inventory minimum price reducer",
      find: text('    case "minimum_sale_price_changed": return state.minimum_sale_price === action.value ? state : { ...resetIntent(state), minimum_sale_price: action.value };'),
      replace: "",
    },
    {
      what: "inventory stock entry prices",
      find: text(
        '  const minimum = state.minimum_sale_price.trim() === "" ? undefined : parseBsToCentavos(state.minimum_sale_price);',
        "  const effectiveSale = sale ?? state.product?.sale_price_centavos;",
        "  const effectiveMinimum = minimum ?? state.product?.minimum_sale_price_centavos;",
        "  return {",
        "    purchase,",
        "    sale,",
        "    minimum,",
        '    valid: (purchase === undefined || purchase !== null) && (state.sale_price.trim() === "" || sale !== null) && (state.minimum_sale_price.trim() === "" || minimum !== null)',
        "      && (effectiveSale === undefined || effectiveMinimum === undefined || effectiveMinimum <= effectiveSale),",
        "  };",
      ),
      replace: text(
        "  return {",
        "    purchase,",
        "    sale,",
        '    valid: (purchase === undefined || purchase !== null) && (state.sale_price.trim() === "" || sale !== null),',
        "  };",
      ),
    },
  ],
  "ui/inventory/inventory-operation-dialog.ts": [
    {
      what: "inventory operation fields",
      find: 'const change = (type: "entry_quantity_changed" | "physical_count_changed" | "purchase_price_changed" | "sale_price_changed" | "minimum_sale_price_changed" | "note_changed" | "reason_changed", value: string)',
      replace: 'const change = (type: "entry_quantity_changed" | "physical_count_changed" | "purchase_price_changed" | "sale_price_changed" | "note_changed" | "reason_changed", value: string)',
    },
    {
      what: "inventory minimum price field",
      find: text(
        '          createElement(Field, { key: "minimum", kind: "money", label: "Precio mínimo de venta ($)", error: state.minimum_sale_price && prices.minimum === null ? "Ingresá un precio mínimo de venta positivo y válido." : prices.valid || (!state.minimum_sale_price && !state.sale_price) ? undefined : "El precio mínimo no puede superar el precio de venta.",',
        '            control: createElement("input", { value: state.minimum_sale_price, disabled: pending, onChange: (event) => change("minimum_sale_price_changed", event.target.value) }) } as never),',
      ),
      replace: "",
    },
  ],
  "ui/inventory/inventory-screen.ts": [
    {
      what: "inventory retiring snapshot",
      find: "purchase_price: state.purchase_price, sale_price: state.sale_price, minimum_sale_price: state.minimum_sale_price });",
      replace: "purchase_price: state.purchase_price, sale_price: state.sale_price });",
    },
    {
      what: "inventory stock entry request",
      find: ", ...(prices.minimum === undefined ? {} : { minimum_sale_price_centavos: prices.minimum! })",
      replace: "",
    },
  ],
};

/** Keeps two prices per product: the minimum field and the editable unit price leave. */
async function rewireDemoFixedPrice() {
  let files = 0;
  let rewrites = 0;
  for (const [file, rules] of Object.entries(FIXED_PRICE_RULES)) {
    const path = join(vendoredRoot, file);
    const mark = fixedPriceMark(file);
    let source = await readFile(path, "utf8");
    if (source.startsWith(mark)) continue;
    for (const rule of rules) {
      const next = source.replace(rule.find, rule.replace);
      if (next === source) {
        throw new Error(`Velay's ${rule.what} moved (${file}); update FIXED_PRICE_RULES in scripts/sync-velay.mjs.`);
      }
      source = next;
      rewrites += 1;
    }
    await writeFile(path, `${mark}\n${source}`);
    files += 1;
  }
  return { files, rewrites };
}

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

function report({ rewired, brand, currency, fixedPrice }) {
  console.log(`  native boundary: ${rewired.occurrences} imports in ${rewired.files} files -> src/mock/core.ts`);
  console.log(`  shell brand: -> ${brand}`);
  console.log(`  currency: ${currency.formatters} formatters + ${currency.tokens} labels -> ${currency.symbol} (${currency.locale})`);
  console.log(`  fixed price: ${fixedPrice.rewrites} rules in ${fixedPrice.files} files (no minimum price, no editable price)`);
}

if (process.argv.includes("--rewire-only")) {
  const brand = await rewireDemoBranding();
  const currency = await rewireDemoCurrency();
  const fixedPrice = await rewireDemoFixedPrice();
  console.log(`Rewired the vendored copy in place: ${vendoredRoot}`);
  console.log(`  shell brand: -> ${brand}`);
  console.log(`  currency: ${currency.formatters} formatters + ${currency.tokens} labels -> ${currency.symbol} (${currency.locale})`);
  console.log(`  fixed price: ${fixedPrice.rewrites} rules in ${fixedPrice.files} files (no minimum price, no editable price)`);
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
const fixedPrice = await rewireDemoFixedPrice();

console.log(`Vendored Velay from ${velayRoot}`);
for (const source of SOURCES) {
  const files = await readdir(join(vendoredRoot, source), { recursive: true });
  console.log(`  ${source}: ${files.filter((name) => name.endsWith(".ts") || name.endsWith(".css")).length} files`);
}
report({ rewired, brand, currency, fixedPrice });
