// Sales history list and detail, in the envelopes vendor/velay/commands/sales-history.ts
// decodes. The detail answers `{ saleId }` (camelCase, at the payload root) because
// that is what the screen sends. Returnable quantities are derived from the stored
// returns and cancellation instead of being kept as a second counter.
import {
  findSale,
  lineTotal,
  state,
  type DemoSale,
} from "../store.ts";

const LIST_LIMIT = 100;

const failure = (code: "invalid_range" | "sale_not_found" | "persistence_failure", message: string) =>
  ({ kind: "error" as const, code, message });

function summaryOf(sale: DemoSale) {
  const methods: Array<"cash" | "qr"> = [];
  for (const payment of sale.payments) if (!methods.includes(payment.method)) methods.push(payment.method);
  return {
    sale_id: sale.sale_id,
    confirmed_at: sale.confirmed_at,
    status: sale.status,
    total_centavos: sale.total_centavos,
    line_count: sale.lines.length,
    payment_count: sale.payments.length,
    payment_methods: methods,
    has_corrections: sale.returns.length > 0 || sale.cancellation !== null,
  };
}

function cancellationRestored(sale: DemoSale, saleLineId: number): number {
  if (!sale.cancellation) return 0;
  return sale.cancellation.lines.find((line) => line.sale_line_id === saleLineId)?.restored_quantity ?? 0;
}

function detailOf(sale: DemoSale) {
  return {
    sale_id: sale.sale_id,
    confirmed_at: sale.confirmed_at,
    status: sale.status,
    total_centavos: sale.total_centavos,
    lines: sale.lines.map((line) => ({
      sale_line_id: line.sale_line_id,
      product_id: line.product_id,
      sku: line.sku,
      product_name: line.product_name,
      quantity: line.quantity,
      unit_price_centavos: line.unit_sale_price_centavos,
      minimum_unit_price_snapshot_centavos: line.minimum_unit_price_snapshot_centavos,
      list_price_snapshot_centavos: line.list_price_snapshot_centavos,
      line_total_centavos: lineTotal(line),
      returned_quantity: line.returned_quantity,
      cancellation_restored_quantity: cancellationRestored(sale, line.sale_line_id),
      remaining_returnable_quantity: sale.status === "confirmed" ? Math.max(0, line.quantity - line.returned_quantity) : 0,
    })),
    payments: sale.payments.map((payment) => ({ ...payment })),
    returns: sale.returns.map((record) => ({
      return_id: record.return_id,
      request_id: record.request_id,
      occurred_at: record.occurred_at,
      lines: record.lines.map((line) => ({ ...line })),
    })),
    cancellation: sale.cancellation
      ? {
        cancellation_id: sale.cancellation.cancellation_id,
        request_id: sale.cancellation.request_id,
        occurred_at: sale.cancellation.occurred_at,
        reason: sale.cancellation.reason,
        lines: sale.cancellation.lines.map((line) => ({ ...line })),
      }
      : null,
  };
}

export const historyRoutes = {
  list_sales_history_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const from = request.from_utc;
    const toExclusive = request.to_exclusive_utc;
    if (typeof from !== "string" || typeof toExclusive !== "string" || from >= toExclusive) {
      return failure("invalid_range", "The sales history date range is invalid.");
    }
    const sales = state().sales
      .filter((sale) => sale.confirmed_at >= from && sale.confirmed_at < toExclusive)
      .sort((left, right) => right.confirmed_at.localeCompare(left.confirmed_at) || right.sale_id - left.sale_id);
    return {
      kind: "success" as const,
      sales: sales.slice(0, LIST_LIMIT).map(summaryOf),
      has_more: sales.length > LIST_LIMIT,
    };
  },

  sale_history_detail_command: (payload: Record<string, unknown>) => {
    const saleId = Number(payload.saleId);
    if (!Number.isSafeInteger(saleId) || saleId <= 0) return failure("sale_not_found", "This sale was not found.");
    const sale = findSale(state(), saleId);
    if (!sale) return failure("sale_not_found", "This sale was not found.");
    return { kind: "success" as const, detail: detailOf(sale) };
  },
};
