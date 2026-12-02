// Sale confirmation and the two post-sale corrections.
//
// Envelopes answer vendor/velay/commands/confirm-sale.ts and post-sale.ts exactly,
// including the alternative conflict envelope (`stale_catalog_record`) the sale screen
// knows how to resolve. A confirmed sale writes the ledger and the sale in the same
// step, so the demo store stays coherent: stock always equals the sum of the recorded
// movements. The demo has no editable price, so a line is always charged the price it
// captured, and that price has to be the product's current sale price.
import {
  applyStockDelta,
  findProduct,
  findSale,
  lineTotal,
  saleTotal,
  state,
  type DemoSale,
  type DemoSaleLine,
  type DemoState,
  type DemoPayment,
} from "../store.ts";
import { nowIso } from "../clock.ts";

const SALE_ERROR_MESSAGES = {
  invalid_request: "The request shape is invalid.",
  invalid_quantity: "Quantity must be a positive whole number.",
  invalid_payment: "Payment values are invalid.",
  invalid_final_price: "The final price must be positive.",
  inactive_product: "The product is inactive.",
  missing_product: "The product was not found.",
  insufficient_stock: "Insufficient stock is available.",
  request_conflict: "The request ID was already used with different sale data.",
  persistence_failure: "The sale could not be persisted.",
  duplicate_sale_line: "The same sale line was requested twice.",
  sale_not_found: "The sale was not found.",
  sale_not_confirmed: "The sale is not confirmed.",
  sale_cancelled: "The sale was cancelled.",
  sale_line_not_found: "The sale line was not found.",
  quantity_exceeds_remaining: "The quantity exceeds the remaining returnable units.",
  cancellation_reason_required: "A cancellation reason is required.",
  cancellation_already_recorded: "The sale was already cancelled.",
} as const;

type SaleErrorCode = keyof typeof SALE_ERROR_MESSAGES;

const failure = (code: SaleErrorCode) => ({ kind: "error" as const, code, message: SALE_ERROR_MESSAGES[code] });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const nonNegativeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const requestOf = (payload: Record<string, unknown>): Record<string, unknown> =>
  isRecord(payload.request) ? payload.request : {};

type ConfirmLineRequest = {
  product_id: number;
  quantity: number;
  captured_unit_price_centavos: number;
  final_unit_price_centavos: number;
};

type ConfirmRequest = {
  request_id: string;
  lines: ConfirmLineRequest[];
  amount_tendered_centavos: number | null;
  qr_applied_centavos: number | null;
};

function readConfirmRequest(request: Record<string, unknown>): ConfirmRequest | SaleErrorCode {
  if (typeof request.request_id !== "string" || request.request_id.length === 0) return "invalid_request";
  if (!Array.isArray(request.lines) || request.lines.length === 0) return "invalid_request";
  const lines: ConfirmLineRequest[] = [];
  for (const entry of request.lines) {
    if (!isRecord(entry)) return "invalid_request";
    if (!positiveInteger(entry.product_id)) return "invalid_request";
    if (!positiveInteger(entry.quantity)) return "invalid_quantity";
    if (!positiveInteger(entry.captured_unit_price_centavos)) return "invalid_final_price";
    const finalPrice = entry.final_unit_price_centavos === undefined
      ? entry.captured_unit_price_centavos
      : entry.final_unit_price_centavos;
    if (!positiveInteger(finalPrice)) return "invalid_final_price";
    // No editable price: the optional final price may only repeat what the line captured.
    if (finalPrice !== entry.captured_unit_price_centavos) return "invalid_final_price";
    lines.push({
      product_id: entry.product_id,
      quantity: entry.quantity,
      captured_unit_price_centavos: entry.captured_unit_price_centavos,
      final_unit_price_centavos: finalPrice,
    });
  }
  const payment = isRecord(request.payment) ? request.payment : {};
  const tendered = payment.amount_tendered_centavos ?? null;
  const qr = payment.qr_applied_centavos ?? null;
  if (tendered !== null && !nonNegativeInteger(tendered)) return "invalid_payment";
  if (qr !== null && !nonNegativeInteger(qr)) return "invalid_payment";
  return { request_id: request.request_id, lines, amount_tendered_centavos: tendered, qr_applied_centavos: qr };
}

const paymentsOf = (amount: number, tendered: number | null, qr: number | null): DemoPayment[] | SaleErrorCode => {
  const qrApplied = qr ?? 0;
  const cashApplied = amount - qrApplied;
  if (qrApplied > amount || cashApplied < 0) return "invalid_payment";
  const payments: DemoPayment[] = [];
  if (cashApplied > 0) {
    const tenderedCash = tendered ?? cashApplied;
    if (tenderedCash < cashApplied) return "invalid_payment";
    payments.push({
      method: "cash",
      amount_applied_centavos: cashApplied,
      amount_tendered_centavos: tenderedCash,
      change_given_centavos: tenderedCash - cashApplied,
    });
  }
  if (qrApplied > 0) payments.push({ method: "qr", amount_applied_centavos: qrApplied });
  return payments.length === 0 ? "invalid_payment" : payments;
};

function persistedSalesLine(line: DemoSaleLine) {
  return {
    product_id: line.product_id,
    sku: line.sku,
    product_name: line.product_name,
    quantity: line.quantity,
    unit_price_centavos: line.unit_sale_price_centavos,
    minimum_unit_price_snapshot_centavos: line.minimum_unit_price_snapshot_centavos,
    list_price_snapshot_centavos: line.list_price_snapshot_centavos,
    line_total_centavos: lineTotal(line),
  };
}

/** The sale summary both the confirmation response and a replay of it decode. */
function persistedSummary(sale: DemoSale) {
  return {
    kind: "success" as const,
    sale_id: sale.sale_id,
    request_id: sale.request_id,
    status: "confirmed" as const,
    confirmed_at: sale.confirmed_at,
    outcome: "confirmed" as const,
    lines: sale.lines.map(persistedSalesLine),
    payments: sale.payments.map((payment) => ({ ...payment })),
    total_centavos: sale.total_centavos,
  };
}

function sameConfirmedSale(sale: DemoSale, request: ConfirmRequest): boolean {
  if (sale.lines.length !== request.lines.length) return false;
  const expectedTotal = request.lines.reduce((sum, line) => sum + line.quantity * line.final_unit_price_centavos, 0);
  if (sale.total_centavos !== expectedTotal) return false;
  return request.lines.every((line, index) => {
    const stored = sale.lines[index];
    return stored.product_id === line.product_id
      && stored.quantity === line.quantity
      && stored.unit_sale_price_centavos === line.final_unit_price_centavos;
  });
}

const remainingReturnable = (line: DemoSaleLine): number => Math.max(0, line.quantity - line.returned_quantity);

const returnResult = (demo: DemoState, returnId: number) => {
  const sale = demo.sales.find((candidate) => candidate.returns.some((record) => record.return_id === returnId));
  const record = sale?.returns.find((candidate) => candidate.return_id === returnId);
  if (!sale || !record) return null;
  return {
    kind: "success" as const,
    result: {
      request_id: record.request_id,
      return_id: record.return_id,
      sale_id: sale.sale_id,
      status: "confirmed" as const,
      occurred_at: record.occurred_at,
      lines: record.lines.map((line) => ({ sale_line_id: line.sale_line_id, product_id: line.product_id, quantity: line.quantity })),
    },
  };
};

const cancellationResult = (sale: DemoSale) => {
  if (!sale.cancellation) return null;
  return {
    kind: "success" as const,
    result: {
      request_id: sale.cancellation.request_id,
      cancellation_id: sale.cancellation.cancellation_id,
      sale_id: sale.sale_id,
      status: "cancelled" as const,
      occurred_at: sale.cancellation.occurred_at,
      reason: sale.cancellation.reason,
      lines: sale.cancellation.lines.map((line) => ({ ...line })),
    },
  };
};

export const salesRoutes = {
  confirm_sale_command: (payload: Record<string, unknown>) => {
    const request = readConfirmRequest(requestOf(payload));
    if (typeof request === "string") return failure(request);
    const demo = state();

    const existing = demo.sales.find((sale) => sale.request_id === request.request_id);
    if (existing) return sameConfirmedSale(existing, request) ? persistedSummary(existing) : failure("request_conflict");

    const requestedUnits = new Map<number, number>();
    for (const line of request.lines) {
      requestedUnits.set(line.product_id, (requestedUnits.get(line.product_id) ?? 0) + line.quantity);
    }

    const products = new Map<number, ReturnType<typeof findProduct>>();
    for (const line of request.lines) {
      const product = findProduct(demo, line.product_id);
      if (!product) return failure("missing_product");
      if (!product.active) return failure("inactive_product");
      products.set(product.product_id, product);
      if ((requestedUnits.get(product.product_id) ?? 0) > product.available_quantity) return failure("insufficient_stock");
      if (line.captured_unit_price_centavos !== product.sale_price_centavos) {
        return { kind: "stale_catalog_record", product_id: product.product_id, current_unit_price_centavos: product.sale_price_centavos };
      }
    }

    const total = request.lines.reduce((sum, line) => sum + line.quantity * line.final_unit_price_centavos, 0);
    const payments = paymentsOf(total, request.amount_tendered_centavos, request.qr_applied_centavos);
    if (typeof payments === "string") return failure(payments);

    const confirmedAt = nowIso();
    const lines: DemoSaleLine[] = request.lines.map((line) => {
      const product = products.get(line.product_id)!;
      return {
        sale_line_id: demo.next_sale_line_id++,
        product_id: product.product_id,
        sku: product.sku,
        product_name: product.name,
        quantity: line.quantity,
        unit_sale_price_centavos: line.final_unit_price_centavos,
        unit_cost_centavos: product.purchase_price_centavos,
        minimum_unit_price_snapshot_centavos: product.minimum_sale_price_centavos,
        list_price_snapshot_centavos: product.list_price_centavos,
        returned_quantity: 0,
      };
    });

    const sale: DemoSale = {
      sale_id: demo.next_sale_id++,
      request_id: request.request_id,
      confirmed_at: confirmedAt,
      status: "confirmed",
      lines,
      payments,
      total_centavos: saleTotal({ lines }),
      returns: [],
      cancellation: null,
    };
    demo.sales.push(sale);

    for (const line of lines) {
      applyStockDelta(demo, line.product_id, -line.quantity, {
        movement_type: "sale",
        occurred_at: confirmedAt,
        reason: null,
        note: null,
        sale_id: sale.sale_id,
        sale_line_id: line.sale_line_id,
      });
    }

    return persistedSummary(sale);
  },

  cancel_sale_command: (payload: Record<string, unknown>) => {
    const request = requestOf(payload);
    if (typeof request.request_id !== "string" || request.request_id.length === 0) return failure("invalid_request");
    if (!positiveInteger(request.sale_id)) return failure("invalid_request");
    const reason = typeof request.reason === "string" ? request.reason.trim() : "";
    if (!reason) return failure("cancellation_reason_required");
    const demo = state();
    const sale = findSale(demo, request.sale_id);
    if (!sale) return failure("sale_not_found");

    if (sale.cancellation) {
      return sale.cancellation.request_id === request.request_id ? cancellationResult(sale) : failure("cancellation_already_recorded");
    }
    if (sale.status !== "confirmed") return failure("sale_cancelled");

    const occurredAt = nowIso();
    const cancellationId = demo.next_cancellation_id++;
    const lines = sale.lines.flatMap((line) => {
      const restored = remainingReturnable(line);
      if (restored <= 0) return [];
      applyStockDelta(demo, line.product_id, restored, {
        movement_type: "cancellation",
        occurred_at: occurredAt,
        reason,
        note: null,
        sale_id: sale.sale_id,
        sale_line_id: line.sale_line_id,
      });
      return [{ sale_line_id: line.sale_line_id, product_id: line.product_id, restored_quantity: restored }];
    });

    sale.status = "cancelled";
    sale.cancellation = {
      cancellation_id: cancellationId,
      request_id: request.request_id,
      occurred_at: occurredAt,
      reason,
      lines,
    };
    return cancellationResult(sale);
  },

  create_sale_return_command: (payload: Record<string, unknown>) => {
    const request = requestOf(payload);
    if (typeof request.request_id !== "string" || request.request_id.length === 0) return failure("invalid_request");
    if (!positiveInteger(request.sale_id)) return failure("invalid_request");
    if (!Array.isArray(request.lines) || request.lines.length === 0) return failure("invalid_request");

    const requested: Array<{ sale_line_id: number; quantity: number }> = [];
    const seen = new Set<number>();
    for (const entry of request.lines) {
      if (!isRecord(entry) || !positiveInteger(entry.sale_line_id) || !positiveInteger(entry.quantity)) return failure("invalid_quantity");
      if (seen.has(entry.sale_line_id)) return failure("duplicate_sale_line");
      seen.add(entry.sale_line_id);
      requested.push({ sale_line_id: entry.sale_line_id, quantity: entry.quantity });
    }

    const demo = state();
    const sale = findSale(demo, request.sale_id);
    if (!sale) return failure("sale_not_found");

    const existing = sale.returns.find((record) => record.request_id === request.request_id);
    if (existing) {
      const result = returnResult(demo, existing.return_id);
      return result ?? failure("request_conflict");
    }
    if (sale.status !== "confirmed" || sale.cancellation) return failure("sale_cancelled");

    for (const entry of requested) {
      const line = sale.lines.find((candidate) => candidate.sale_line_id === entry.sale_line_id);
      if (!line) return failure("sale_line_not_found");
      if (entry.quantity > remainingReturnable(line)) return failure("quantity_exceeds_remaining");
    }

    const occurredAt = nowIso();
    const returnId = demo.next_return_id++;
    const lines = requested.map((entry) => {
      const line = sale.lines.find((candidate) => candidate.sale_line_id === entry.sale_line_id)!;
      line.returned_quantity += entry.quantity;
      applyStockDelta(demo, line.product_id, entry.quantity, {
        movement_type: "return",
        occurred_at: occurredAt,
        reason: null,
        note: null,
        sale_id: sale.sale_id,
        sale_line_id: line.sale_line_id,
      });
      return { sale_line_id: line.sale_line_id, product_id: line.product_id, quantity: entry.quantity };
    });

    sale.returns.push({ return_id: returnId, request_id: request.request_id, occurred_at: occurredAt, lines });
    return returnResult(demo, returnId) ?? failure("persistence_failure");
  },
};
