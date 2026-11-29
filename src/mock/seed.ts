// Bar / nightclub seed data for the client demo.
//
// Prices are in centavos of Bs, quantities are bottles/units, and the catalog is what
// a venue actually carries: spirits by the bottle, beer by the case, wine and
// sparkling for the cava, mixers, and bar supplies. A handful of products sit at zero
// or at their low-stock threshold on purpose, so the stock-alert badges and the
// "solo alertas" filter have something real to show.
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
  { name: "Cerveza", fields: [["Envase", "option", true, ["Botella", "Lata"]], ["Origen", "text", false, []]] },
  { name: "Vino", fields: [["Cepa", "option", true, ["Malbec", "Cabernet", "Chardonnay", "Torrontés"]], ["Cosecha", "number", false, []]] },
  { name: "Espumante", fields: [["Estilo", "option", true, ["Extra Brut", "Brut", "Rosé", "Dulce"]], ["Origen", "text", false, []]] },
  { name: "Mixers", fields: [["Tipo", "text", false, []], ["Envase", "option", false, ["PET", "Lata", "Tetrabrik"]]] },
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

// Prices in centavos: 5_200_000 = Bs 52.000,00.
const PRODUCTS: SeedRow[] = [
  ["WKY-001", "Johnnie Walker Black Label 750 ml", "Whisky", 12, 4, 3_200_000, 5_200_000, "BARRA", { Origen: "Escocia", Añejamiento: "12 años" }],
  ["WKY-002", "Jack Daniel's Old No. 7 700 ml", "Whisky", 8, 4, 2_800_000, 4_600_000, "BARRA", { Origen: "EE. UU.", Añejamiento: "4 años" }],
  ["WKY-003", "Chivas Regal 12 años 750 ml", "Whisky", 3, 4, 3_400_000, 5_500_000, "DEPO", { Origen: "Escocia", Añejamiento: "12 años" }],
  ["WKY-004", "Jameson Irish Whiskey 700 ml", "Whisky", 0, 4, 2_600_000, 4_200_000, "DEPO", { Origen: "Irlanda", Añejamiento: "3 años" }],
  ["VDK-001", "Absolut Original 700 ml", "Vodka", 18, 6, 1_200_000, 2_100_000, "BARRA", { Origen: "Suecia", Sabor: "Neutro" }],
  ["VDK-002", "Smirnoff Nº21 700 ml", "Vodka", 6, 6, 700_000, 1_300_000, "BARRA", { Origen: "Rusia", Sabor: "Neutro" }],
  ["VDK-003", "Skyy Vodka 750 ml", "Vodka", 10, 6, 950_000, 1_700_000, "DEPO", { Origen: "EE. UU.", Sabor: "Neutro" }],
  ["GIN-001", "Beefeater London Dry 700 ml", "Gin", 15, 5, 1_400_000, 2_400_000, "BARRA", { Estilo: "London Dry", Botánicas: "Enebro" }],
  ["GIN-002", "Bombay Sapphire 750 ml", "Gin", 4, 5, 1_900_000, 3_200_000, "BARRA", { Estilo: "London Dry", Botánicas: "10 botánicas" }],
  ["RON-001", "Bacardí Carta Blanca 750 ml", "Ron", 20, 6, 900_000, 1_600_000, "BARRA", { Origen: "Puerto Rico", Tipo: "Blanco" }],
  ["RON-002", "Havana Club 7 años 700 ml", "Ron", 9, 4, 1_800_000, 3_000_000, "BARRA", { Origen: "Cuba", Tipo: "Añejo" }],
  ["TEQ-001", "José Cuervo Especial 700 ml", "Tequila", 7, 4, 1_500_000, 2_600_000, "BARRA", { Origen: "México", Tipo: "Reposado" }],
  ["TEQ-002", "Patrón Silver 750 ml", "Tequila", 2, 4, 4_200_000, 6_800_000, "DEPO", { Origen: "México", Tipo: "Blanco" }],
  ["CER-001", "Corona Extra 330 ml", "Cerveza", 96, 24, 110_000, 220_000, "FREEZER", { Envase: "Botella", Origen: "México" }],
  ["CER-002", "Stella Artois 330 ml", "Cerveza", 72, 24, 150_000, 290_000, "FREEZER", { Envase: "Botella", Origen: "Bélgica" }],
  ["CER-003", "Heineken 330 ml", "Cerveza", 0, 24, 140_000, 270_000, "FREEZER", { Envase: "Botella", Origen: "Países Bajos" }],
  ["CER-004", "Andes Origen Rubia 473 ml", "Cerveza", 48, 24, 90_000, 180_000, "FREEZER", { Envase: "Lata", Origen: "Argentina" }],
  ["VIN-001", "Trapiche Oak Cask Malbec 750 ml", "Vino", 24, 6, 350_000, 680_000, "CAVA", { Cepa: "Malbec", Cosecha: "2023" }],
  ["VIN-002", "Rutini Cabernet Sauvignon 750 ml", "Vino", 6, 6, 1_200_000, 2_100_000, "CAVA", { Cepa: "Cabernet", Cosecha: "2022" }],
  ["VIN-003", "Alamos Chardonnay 750 ml", "Vino", 14, 6, 480_000, 890_000, "CAVA", { Cepa: "Chardonnay", Cosecha: "2023" }],
  ["ESP-001", "Chandon Extra Brut 750 ml", "Espumante", 18, 6, 800_000, 1_500_000, "CAVA", { Estilo: "Extra Brut", Origen: "Argentina" }],
  ["ESP-002", "Federico de Alvear Rosé 750 ml", "Espumante", 10, 6, 600_000, 1_200_000, "CAVA", { Estilo: "Rosé", Origen: "Argentina" }],
  ["MIX-001", "Coca-Cola 2,25 L", "Mixers", 60, 20, 120_000, 240_000, "DEPO", { Tipo: "Gaseosa", Envase: "PET" }],
  ["MIX-002", "Schweppes Agua Tónica 1,5 L", "Mixers", 36, 20, 130_000, 250_000, "DEPO", { Tipo: "Tónica", Envase: "PET" }],
  ["MIX-003", "Jugo de arándanos 1 L", "Mixers", 14, 12, 180_000, 340_000, "BARRA2", { Tipo: "Jugo", Envase: "Tetrabrik" }],
  ["MIX-004", "Red Bull 250 ml", "Mixers", 48, 24, 190_000, 380_000, "BARRA2", { Tipo: "Energizante", Envase: "Lata" }],
  ["INS-001", "Hielo en bolsa 2 kg", "Insumos de barra", 40, 15, 50_000, 120_000, "DEPO", { Tipo: "Insumo", Unidad: "Bolsa" }],
  ["INS-002", "Limón (kg)", "Insumos de barra", 12, 10, 90_000, 200_000, "BARRA", { Tipo: "Fresco", Unidad: "Kilogramo" }],
  ["INS-003", "Azúcar (kg)", "Insumos de barra", 8, 5, 70_000, 150_000, "DEPO", { Tipo: "Insumo", Unidad: "Kilogramo" }],
  ["INS-004", "Vasos de trago largo x50", "Insumos de barra", 4, 6, 400_000, 780_000, "DEPO", { Tipo: "Descartable", Unidad: "Pack" }],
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
      // Rounded to the nearest Bs 100 so the negotiated-price dialog shows clean numbers.
      minimum_sale_price_centavos: Math.max(10_000, Math.round((sale * 0.85) / 10_000) * 10_000),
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
  const sellable = state.products.filter((product) => product.category_id !== 10);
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
        const quantity = product.category_id === 6 || product.category_id === 9 ? 2 + Math.floor(random() * 6) : 1;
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
