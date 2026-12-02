// Inventory operations: stock alerts, stock entry and physical count.
// Envelopes match vendor/velay/commands/inventory.ts, including its persisted-operation
// fields (previous/resulting quantity), so the screens can show what just changed.
import { applyStockDelta, classifyQuantity, findProduct, state } from "../store.ts";
import type { DemoProduct, MovementType } from "../state.ts";
import { nowIso } from "../clock.ts";

const failure = (code: string) => ({ kind: "error", code, message: "The inventory operation could not be completed." });

function applyQuantityChange(input: {
  productId: number;
  delta: number;
  requestId: string;
  note: string | null;
  reason: string | null;
  movementType: MovementType;
  absolute?: number;
}) {
  const demo = state();
  const product = findProduct(demo, input.productId);
  if (!product) return failure("missing_product");
  const previous = product.available_quantity;
  const resulting = input.absolute ?? previous + input.delta;
  if (resulting < 0) return failure("invalid_count");
  const occurredAt = nowIso();
  const movement = applyStockDelta(demo, product.product_id, resulting - previous, {
    movement_type: input.movementType,
    occurred_at: occurredAt,
    reason: input.reason,
    note: input.note,
    sale_id: null,
    sale_line_id: null,
  });
  if (!movement) return failure("missing_product");
  return {
    kind: "success",
    request_id: input.requestId,
    product_id: product.product_id,
    previous_quantity: previous,
    quantity_delta: movement.quantity_delta,
    resulting_quantity: resulting,
    occurred_at: occurredAt,
    note: input.note,
  };
}

export const inventoryRoutes = {
  list_inventory_alerts_command: () => ({
    kind: "alerts",
    alerts: state()
      .products.filter((product) => product.active)
      .map((product) => ({ product, classification: classifyQuantity(product) }))
      .filter((entry): entry is { product: DemoProduct; classification: "out_of_stock" | "low_stock" } => entry.classification !== null)
      .sort((a, b) => a.product.available_quantity - b.product.available_quantity)
      .map(({ product, classification }) => ({
        product_id: product.product_id,
        product_name: product.name,
        quantity: product.available_quantity,
        classification,
      })),
  }),

  confirm_stock_entry_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const productId = Number(request.product_id);
    const quantity = Number(request.quantity);
    const requestId = String(request.request_id ?? "");
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return failure("invalid_quantity");
    const demo = state();
    const product = findProduct(demo, productId);
    if (!product) return failure("missing_product");
    if (typeof request.unit_purchase_price_centavos === "number") product.purchase_price_centavos = request.unit_purchase_price_centavos;
    if (typeof request.sale_price_centavos === "number") {
      product.sale_price_centavos = request.sale_price_centavos;
      product.list_price_centavos = request.sale_price_centavos;
      // No price floor in the demo: the decoder-required minimum follows the sale price.
      product.minimum_sale_price_centavos = request.sale_price_centavos;
    }
    return applyQuantityChange({
      productId,
      delta: quantity,
      requestId,
      note: typeof request.note === "string" ? request.note : null,
      reason: null,
      movementType: "stock_entry",
    });
  },

  confirm_physical_count_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    if (request.catalog_password !== demo.catalog_password) return failure("catalog_password_invalid");
    const count = Number(request.count);
    if (!Number.isSafeInteger(count) || count < 0) return failure("invalid_count");
    const product = findProduct(demo, Number(request.product_id));
    if (!product) return failure("missing_product");
    if (count === product.available_quantity) return failure("unchanged_count");
    return applyQuantityChange({
      productId: product.product_id,
      delta: 0,
      absolute: count,
      requestId: String(request.request_id ?? ""),
      note: null,
      reason: typeof request.reason === "string" ? request.reason : null,
      movementType: "adjustment",
    });
  },
};
