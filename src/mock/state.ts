// Shape of the demo's in-memory world.
//
// It mirrors what Velay's Rust/SQLite layer answers, in the same units (centavos,
// ISO timestamps, integer quantities) and with the same revision counters the
// catalog uses for optimistic concurrency. The vendored decoders are strict about
// key sets and value ranges, so this model stays close to the real one instead of
// inventing convenient shapes.
export type PaymentMethod = "cash" | "qr";
export type SaleStatus = "confirmed" | "cancelled";
export type MovementType = "opening_stock" | "stock_entry" | "sale" | "return" | "adjustment" | "cancellation";
export type AttributeFieldType = "text" | "number" | "option";

export interface DemoAttributeDefinition {
  definition_id: number;
  label: string;
  field_type: AttributeFieldType;
  required: boolean;
  options: string[];
}

export interface DemoAttributeValue {
  definition_id: number;
  value: string;
}

export interface DemoProduct {
  product_id: number;
  revision: number;
  sku: string;
  name: string;
  category_id: number;
  available_quantity: number;
  /** Demo-only: drives the out_of_stock / low_stock classification. */
  low_stock_threshold: number;
  purchase_price_centavos: number;
  sale_price_centavos: number;
  list_price_centavos: number;
  /**
   * The demo has no price floor: this is always `sale_price_centavos`. The key stays
   * because `vendor/velay/commands` requires it in browse, detail and creation
   * responses.
   */
  minimum_sale_price_centavos: number;
  primary_location_id: number | null;
  attribute_values: DemoAttributeValue[];
  active: boolean;
}

export interface DemoCategory {
  category_id: number;
  revision: number;
  name: string;
  active: boolean;
  attribute_definitions: DemoAttributeDefinition[];
}

export interface DemoLocation {
  location_id: number;
  code: string;
  values: string[];
  active: boolean;
  revision: number;
}

export interface DemoLocationSegment {
  id: number;
  label: string;
  position: number;
}

export interface DemoSaleLine {
  sale_line_id: number;
  product_id: number;
  sku: string;
  product_name: string;
  quantity: number;
  unit_sale_price_centavos: number;
  unit_cost_centavos: number;
  /** Historical snapshot; the demo has no floor, so it equals `unit_sale_price_centavos`. */
  minimum_unit_price_snapshot_centavos: number;
  list_price_snapshot_centavos: number;
  returned_quantity: number;
}

export interface DemoCashPayment {
  method: "cash";
  amount_applied_centavos: number;
  amount_tendered_centavos: number;
  change_given_centavos: number;
}

export interface DemoQrPayment {
  method: "qr";
  amount_applied_centavos: number;
}

export type DemoPayment = DemoCashPayment | DemoQrPayment;

export interface DemoReturn {
  return_id: number;
  request_id: string;
  occurred_at: string;
  lines: Array<{ sale_line_id: number; product_id: number; quantity: number }>;
}

export interface DemoCancellation {
  cancellation_id: number;
  request_id: string;
  occurred_at: string;
  reason: string;
  lines: Array<{ sale_line_id: number; product_id: number; restored_quantity: number }>;
}

export interface DemoSale {
  sale_id: number;
  request_id: string;
  confirmed_at: string;
  status: SaleStatus;
  lines: DemoSaleLine[];
  payments: DemoPayment[];
  total_centavos: number;
  returns: DemoReturn[];
  cancellation: DemoCancellation | null;
}

export interface DemoMovement {
  movement_id: number;
  product_id: number;
  movement_type: MovementType;
  quantity_delta: number;
  previous_quantity: number;
  resulting_quantity: number;
  occurred_at: string;
  reason: string | null;
  note: string | null;
  sale_id: number | null;
  sale_line_id: number | null;
}

export interface DemoState {
  products: DemoProduct[];
  categories: DemoCategory[];
  locations: DemoLocation[];
  location_schema: { revision: number; segments: DemoLocationSegment[] };
  sales: DemoSale[];
  movements: DemoMovement[];
  next_product_id: number;
  next_category_id: number;
  next_definition_id: number;
  next_location_id: number;
  next_sale_id: number;
  next_sale_line_id: number;
  next_return_id: number;
  next_cancellation_id: number;
  next_movement_id: number;
  /** Catalog password gate is simulated: the demo starts unlocked. */
  catalog_locked: boolean;
  catalog_password: string;
}

export const saleTotal = (sale: Pick<DemoSale, "lines">): number =>
  sale.lines.reduce((total, line) => total + line.quantity * line.unit_sale_price_centavos, 0);

export const lineTotal = (line: Pick<DemoSaleLine, "quantity" | "unit_sale_price_centavos">): number =>
  line.quantity * line.unit_sale_price_centavos;

export function findProduct(state: DemoState, productId: number): DemoProduct | undefined {
  return state.products.find((product) => product.product_id === productId);
}

export function findCategory(state: DemoState, categoryId: number): DemoCategory | undefined {
  return state.categories.find((category) => category.category_id === categoryId);
}

export function categoryName(state: DemoState, categoryId: number): string {
  return findCategory(state, categoryId)?.name ?? "";
}

export function findSale(state: DemoState, saleId: number): DemoSale | undefined {
  return state.sales.find((sale) => sale.sale_id === saleId);
}

export function findLocation(state: DemoState, locationId: number): DemoLocation | undefined {
  return state.locations.find((location) => location.location_id === locationId);
}

export function locationCode(state: DemoState, locationId: number | null): string | null {
  if (locationId === null) return null;
  return findLocation(state, locationId)?.code ?? null;
}

export function recordMovement(state: DemoState, movement: Omit<DemoMovement, "movement_id">): DemoMovement {
  const stored: DemoMovement = { movement_id: state.next_movement_id++, ...movement };
  state.movements.push(stored);
  return stored;
}

export type MovementDetails = Pick<DemoMovement, "movement_type" | "occurred_at" | "reason" | "note" | "sale_id" | "sale_line_id">;

/**
 * The single place a product quantity changes: it keeps the product counter and the
 * ledger row consistent, so stock entry, sales, returns and cancellations cannot
 * drift apart. Returns null when the product is gone (nothing is written then).
 */
export function applyStockDelta(state: DemoState, productId: number, quantityDelta: number, details: MovementDetails): DemoMovement | null {
  const product = findProduct(state, productId);
  if (!product) return null;
  const previous = product.available_quantity;
  const resulting = previous + quantityDelta;
  product.available_quantity = resulting;
  return recordMovement(state, {
    product_id: productId,
    movement_type: details.movement_type,
    quantity_delta: quantityDelta,
    previous_quantity: previous,
    resulting_quantity: resulting,
    occurred_at: details.occurred_at,
    reason: details.reason,
    note: details.note,
    sale_id: details.sale_id,
    sale_line_id: details.sale_line_id,
  });
}

export function classifyQuantity(product: DemoProduct): "out_of_stock" | "low_stock" | null {
  if (product.available_quantity <= 0) return "out_of_stock";
  if (product.available_quantity <= product.low_stock_threshold) return "low_stock";
  return null;
}

export function attributeLabel(category: DemoCategory | undefined, definitionId: number): string {
  return category?.attribute_definitions.find((definition) => definition.definition_id === definitionId)?.label ?? "";
}
