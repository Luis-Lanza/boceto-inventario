// Bar / nightclub seed data for the client demo.
//
// Prices are in centavos of Argentine pesos (3_200_000 = $ 32.000,00), quantities are
// bottles/units, and the catalog is what a bar in northern Argentina actually carries:
// Quilmes, Andes, Patagonia, Imperial and Ortuzar by the unit, fernet, a few imported
// spirits, torrontés and Cafayate Malbec for the cava, mixers, and bar supplies. A
// handful of products sit at zero or at their low-stock threshold on purpose, so the
// stock-alert badges and the "solo alertas" filter have something real to show.
import {
  lineTotal,
  recordMovement,
  saleTotal,
  type AttributeFieldType,
  type DemoCategory,
  type DemoLocation,
  type DemoSale,
  type DemoSaleLine,
  type DemoState,
} from "./state.ts";

type CategorySpec = {
  name: string;
  fields: Array<[label: string, field_type: AttributeFieldType, required: boolean, options: string[]]>;
};

const CATEGORY_SPECS: CategorySpec[] = [
  { name: "Whisky", fields: [["Origen", "text", true, []], ["Añejamiento", "text", false, []]] },
  { name: "Vodka", fields: [["Origen", "text", false, []], ["Sabor", "option", false, ["Neutro", "Saborizado"]]] },
  { name: "Gin", fields: [["Estilo", "option", true, ["London Dry", "Dry", "Old Tom"]], ["Botánicas", "text", false, []]] },
  { name: "Ron", fields: [["Origen", "text", false, []], ["Tipo", "option", true, ["Blanco", "Añejo", "Reserva"]]] },
  { name: "Tequila", fields: [["Origen", "text", false, []], ["Tipo", "option", true, ["Blanco", "Reposado", "Añejo"]]] },
  { name: "Fernet", fields: [["Origen", "text", false, []], ["Presentación", "option", true, ["Botella", "Combo", "Trago"]]] },
  { name: "Cerveza", fields: [["Envase", "option", true, ["Botella", "Lata"]], ["Origen", "text", false, []]] },
  { name: "Vino", fields: [["Cepa", "option", true, ["Malbec", "Cabernet", "Chardonnay", "Torrontés"]], ["Cosecha", "number", false, []]] },
  { name: "Espumante", fields: [["Estilo", "option", true, ["Extra Brut", "Brut", "Rosé", "Dulce"]], ["Origen", "text", false, []]] },
  { name: "Mixers", fields: [["Tipo", "text", false, []], ["Envase", "option", false, ["PET", "Lata", "Tetrabrik", "Retornable"]]] },
  { name: "Insumos de barra", fields: [["Tipo", "text", false, []], ["Unidad", "text", false, []]] },
];

const LOCATIONS: Array<[code: string, label: string]> = [
  ["BARRA", "Barra principal"],
  ["BARRA2", "Barra terraza"],
  ["DEPO", "Depósito"],
  ["CAVA", "Cava de vinos"],
  ["FREEZER", "Freezer de cervezas"],
];

type SeedRow = [
  sku: string,
  name: string,
  category: string,
  quantity: number,
  lowStock: number,
  purchase: number,
  sale: number,
  location: string,
  attributes: Record<string, string>,
];

// Prices in centavos of Argentine pesos: 3_200_000 = $ 32.000,00.
const PRODUCTS: SeedRow[] = [
  ["CER-001", "Quilmes Cristal 1 L", "Cerveza", 60, 24, 180_000, 320_000, "FREEZER", { Envase: "Botella", Origen: "Argentina" }],
  ["CER-002", "Andes Origen Negra 473 ml", "Cerveza", 48, 24, 130_000, 250_000, "FREEZER", { Envase: "Lata", Origen: "Argentina" }],
  ["CER-003", "Patagonia Amber Lager 410 ml", "Cerveza", 36, 24, 220_000, 390_000, "BARRA2", { Envase: "Botella", Origen: "Argentina" }],
  ["CER-004", "Schneider Lager 1 L", "Cerveza", 24, 12, 200_000, 350_000, "FREEZER", { Envase: "Botella", Origen: "Argentina" }],
  ["CER-005", "Imperial Golden 473 ml", "Cerveza", 0, 24, 140_000, 260_000, "FREEZER", { Envase: "Lata", Origen: "Argentina" }],
  ["CER-006", "Brahma Chopp 473 ml", "Cerveza", 72, 24, 120_000, 230_000, "FREEZER", { Envase: "Lata", Origen: "Brasil" }],
  ["CER-007", "Ortuzar Lager 473 ml", "Cerveza", 18, 12, 150_000, 270_000, "BARRA2", { Envase: "Lata", Origen: "Argentina" }],
  ["WKY-001", "Johnnie Walker Black Label 750 ml", "Whisky", 6, 4, 5_200_000, 8_500_000, "BARRA", { Origen: "Escocia", Añejamiento: "12 años" }],
  ["WKY-002", "Chivas Regal 12 años 750 ml", "Whisky", 3, 4, 5_800_000, 9_200_000, "DEPO", { Origen: "Escocia", Añejamiento: "12 años" }],
  ["VDK-001", "Absolut Original 700 ml", "Vodka", 9, 6, 2_200_000, 3_800_000, "BARRA", { Origen: "Suecia", Sabor: "Neutro" }],
  ["GIN-001", "Tanqueray London Dry 700 ml", "Gin", 6, 5, 2_800_000, 4_800_000, "BARRA", { Estilo: "London Dry", Botánicas: "Enebro" }],
  ["RON-001", "Bacardí Carta Blanca 750 ml", "Ron", 12, 6, 1_900_000, 3_400_000, "BARRA", { Origen: "Puerto Rico", Tipo: "Blanco" }],
  ["TEQ-001", "José Cuervo Especial 700 ml", "Tequila", 5, 4, 2_600_000, 4_500_000, "DEPO", { Origen: "México", Tipo: "Reposado" }],
  ["FER-001", "Fernet Branca 750 ml", "Fernet", 24, 12, 1_800_000, 3_200_000, "BARRA", { Origen: "Italia", Presentación: "Botella" }],
  ["FER-002", "Combo Fernet Branca + Coca-Cola 2,25 L", "Fernet", 16, 8, 2_100_000, 3_700_000, "BARRA", { Origen: "Italia", Presentación: "Combo" }],
  ["VIN-001", "Trapiche Torrontés 750 ml", "Vino", 18, 6, 450_000, 980_000, "CAVA", { Cepa: "Torrontés", Cosecha: "2024" }],
  ["VIN-002", "Pietro Marini Malbec 750 ml (Cafayate)", "Vino", 6, 6, 900_000, 1_850_000, "CAVA", { Cepa: "Malbec", Cosecha: "2021" }],
  ["VIN-003", "RASA Cabernet Sauvignon 750 ml", "Vino", 12, 6, 550_000, 1_150_000, "CAVA", { Cepa: "Cabernet", Cosecha: "2022" }],
  ["ESP-001", "Chandon Brut 750 ml", "Espumante", 12, 6, 1_200_000, 2_400_000, "CAVA", { Estilo: "Brut", Origen: "Argentina" }],
  ["MIX-001", "Coca-Cola 2,25 L", "Mixers", 60, 20, 240_000, 450_000, "DEPO", { Tipo: "Gaseosa", Envase: "PET" }],
  ["MIX-002", "Sprite 1,5 L", "Mixers", 48, 20, 190_000, 350_000, "DEPO", { Tipo: "Gaseosa", Envase: "PET" }],
  ["MIX-003", "Schweppes Agua Tónica 1,5 L", "Mixers", 36, 20, 210_000, 380_000, "DEPO", { Tipo: "Tónica", Envase: "PET" }],
  ["MIX-004", "Paso de los Toros Pomelo 1,5 L", "Mixers", 40, 20, 200_000, 370_000, "DEPO", { Tipo: "Gaseosa", Envase: "PET" }],
  ["MIX-005", "Guaraná Antarctica 350 ml", "Mixers", 72, 24, 130_000, 240_000, "BARRA2", { Tipo: "Gaseosa", Envase: "Lata" }],
  ["MIX-006", "Sifón de soda 2 L", "Mixers", 18, 8, 250_000, 420_000, "BARRA", { Tipo: "Soda", Envase: "Retornable" }],
  ["MIX-007", "Red Bull 250 ml", "Mixers", 48, 24, 260_000, 480_000, "BARRA2", { Tipo: "Energizante", Envase: "Lata" }],
  ["INS-001", "Hielo en bolsa 2 kg", "Insumos de barra", 40, 15, 150_000, 300_000, "DEPO", { Tipo: "Insumo", Unidad: "Bolsa" }],
  ["INS-002", "Limón (kg)", "Insumos de barra", 12, 10, 120_000, 250_000, "BARRA", { Tipo: "Fresco", Unidad: "Kilogramo" }],
  ["INS-003", "Azúcar (kg)", "Insumos de barra", 8, 5, 90_000, 180_000, "DEPO", { Tipo: "Insumo", Unidad: "Kilogramo" }],
  ["INS-004", "Vasos descartables x50", "Insumos de barra", 4, 6, 320_000, 650_000, "DEPO", { Tipo: "Descartable", Unidad: "Pack" }],
];

// Deterministic, so the demo looks the same every time it boots. A simple LCG keeps
// "más vendidos" and totals stable across reloads without pinning a calendar date.
function seededRandom(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return value / 2_147_483_648;
  };
}

const HISTORY_DAYS = 12;

function buildCategories(): { categories: DemoCategory[]; nextDefinitionId: number } {
  let definitionId = 1;
  const categories = CATEGORY_SPECS.map((spec, index) => ({
    category_id: index + 1,
    revision: 0,
    name: spec.name,
    active: true,
    attribute_definitions: spec.fields.map(([label, field_type, required, options]) => ({
      definition_id: definitionId++,
      label,
      field_type,
      required,
      options: [...options],
    })),
  }));
  return { categories, nextDefinitionId: definitionId };
}

export function createSeedState(now: Date = new Date()): DemoState {
  const { categories, nextDefinitionId } = buildCategories();
  const locations: DemoLocation[] = LOCATIONS.map(([code, label], index) => ({
    location_id: index + 1,
    code,
    values: [label],
    active: true,
    revision: 0,
  }));
  const locationByCode = new Map(locations.map((location) => [location.code, location]));

  const products = PRODUCTS.map(([sku, name, categoryName, quantity, lowStock, purchase, sale, locationCode, attributes], index) => {
    const category = categories.find((candidate) => candidate.name === categoryName);
    return {
      product_id: index + 1,
      revision: 0,
      sku,
      name,
      category_id: category?.category_id ?? 1,
      available_quantity: quantity,
      low_stock_threshold: lowStock,
      purchase_price_centavos: purchase,
      sale_price_centavos: sale,
      list_price_centavos: sale,
      // The demo only has purchase and sale price: the decoder-required minimum key
      // tracks the sale price instead of deriving a lower floor.
      minimum_sale_price_centavos: sale,
      primary_location_id: locationByCode.get(locationCode)?.location_id ?? null,
      attribute_values: Object.entries(attributes).flatMap(([label, value]) => {
        const definition = category?.attribute_definitions.find((candidate) => candidate.label === label);
        return definition ? [{ definition_id: definition.definition_id, value }] : [];
      }),
      active: true,
    };
  });

  const state: DemoState = {
    products,
    categories,
    locations,
    location_schema: { revision: 0, segments: [{ id: 1, label: "Zona", position: 0 }] },
    sales: [],
    movements: [],
    next_product_id: products.length + 1,
    next_category_id: categories.length + 1,
    next_definition_id: nextDefinitionId,
    next_location_id: locations.length + 1,
    next_sale_id: 1,
    next_sale_line_id: 1,
    next_return_id: 1,
    next_cancellation_id: 1,
    next_movement_id: 1,
    catalog_locked: false,
    catalog_password: "barra2026",
  };

  // Opening stock: one ledger row per product, consistent with the seeded quantity.
  for (const product of products) {
    recordMovement(state, {
      product_id: product.product_id,
      movement_type: "opening_stock",
      quantity_delta: product.available_quantity,
      previous_quantity: 0,
      resulting_quantity: product.available_quantity,
      occurred_at: new Date(now.getTime() - (HISTORY_DAYS + 2) * 86_400_000).toISOString(),
      reason: "Inventario inicial",
      note: null,
      sale_id: null,
      sale_line_id: null,
    });
  }

  seedSales(state, now);
  return state;
}

/**
 * Past sales for the dashboard, the ledger and the gross-profit report. They do not
 * move stock: the seeded quantities already represent the state after those sales,
 * so only sales confirmed while the demo runs change quantities.
 */
function seedSales(state: DemoState, now: Date): void {
  const random = seededRandom(20_261_115);
  // Counted in units (beer, mixers) versus by the bottle (spirits, wine). Resolved by
  // name so adding or reordering a category never silently changes the seeded history.
  const unitCategories = new Set(
    state.categories.filter((category) => category.name === "Cerveza" || category.name === "Mixers").map((category) => category.category_id),
  );
  const supplyCategories = new Set(state.categories.filter((category) => category.name === "Insumos de barra").map((category) => category.category_id));
  const sellable = state.products.filter((product) => !supplyCategories.has(product.category_id));
  const cashMethods: Array<"cash" | "qr"> = ["cash", "qr", "qr", "cash"];

  for (let dayOffset = HISTORY_DAYS; dayOffset >= 0; dayOffset -= 1) {
    const salesToday = dayOffset === 0 ? 7 : 2 + Math.floor(random() * 6);
    for (let index = 0; index < salesToday; index += 1) {
      const confirmedAt = new Date(now);
      confirmedAt.setDate(confirmedAt.getDate() - dayOffset);
      const openHour = dayOffset === 0 ? 0 : 20;
      const spreadHours = dayOffset === 0 ? Math.max(1, now.getHours()) : 5;
      confirmedAt.setHours(openHour + Math.floor(random() * spreadHours), Math.floor(random() * 60), 0, 0);
      if (confirmedAt > now) continue;

      const lines: DemoSaleLine[] = [];
      const used = new Set<number>();
      const lineCount = 1 + Math.floor(random() * 3);
      for (let line = 0; line < lineCount; line += 1) {
        const product = sellable[Math.floor(random() * sellable.length)];
        if (used.has(product.product_id)) continue;
        used.add(product.product_id);
        // Beer and mixers move in units; spirits and wine by the bottle.
        const quantity = unitCategories.has(product.category_id) ? 2 + Math.floor(random() * 6) : 1;
        lines.push({
          sale_line_id: state.next_sale_line_id++,
          product_id: product.product_id,
          sku: product.sku,
          product_name: product.name,
          quantity,
          unit_sale_price_centavos: product.sale_price_centavos,
          unit_cost_centavos: product.purchase_price_centavos,
          minimum_unit_price_snapshot_centavos: product.minimum_sale_price_centavos,
          list_price_snapshot_centavos: product.list_price_centavos,
          returned_quantity: 0,
        });
      }
      if (lines.length === 0) continue;

      const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
      const method = cashMethods[Math.floor(random() * cashMethods.length)];
      const sale: DemoSale = {
        sale_id: state.next_sale_id++,
        request_id: `seed-${state.next_sale_id}`,
        confirmed_at: confirmedAt.toISOString(),
        status: random() < 0.06 ? "cancelled" : "confirmed",
        lines,
        payments: method === "cash"
          ? (() => {
              const tendered = Math.ceil(total / 10_000) * 10_000;
              return [{ method: "cash" as const, amount_applied_centavos: total, amount_tendered_centavos: tendered, change_given_centavos: tendered - total }];
            })()
          : [{ method: "qr" as const, amount_applied_centavos: total }],
        total_centavos: total,
        returns: [],
        cancellation: null,
      };
      state.sales.push(sale);

      for (const line of lines) {
        const product = state.products.find((candidate) => candidate.product_id === line.product_id);
        if (!product) continue;
        recordMovement(state, {
          product_id: line.product_id,
          movement_type: "sale",
          quantity_delta: -line.quantity,
          previous_quantity: product.available_quantity + line.quantity,
          resulting_quantity: product.available_quantity,
          occurred_at: sale.confirmed_at,
          reason: null,
          note: sale.status === "cancelled" ? "Venta anulada" : null,
          sale_id: sale.sale_id,
          sale_line_id: line.sale_line_id,
        });
      }

      if (sale.status === "cancelled") {
        sale.cancellation = {
          cancellation_id: state.next_cancellation_id++,
          request_id: `seed-cancel-${sale.sale_id}`,
          occurred_at: new Date(confirmedAt.getTime() + 600_000).toISOString(),
          reason: "Cliente desistió de la compra",
          lines: lines.map((line) => ({ sale_line_id: line.sale_line_id, product_id: line.product_id, restored_quantity: line.quantity })),
        };
      }
    }
  }
  state.sales.sort((a, b) => a.confirmed_at.localeCompare(b.confirmed_at));
  void saleTotal;
}
