// Movement ledger and gross-profit reports, in the envelopes
// vendor/velay/commands/{movement-ledger,gross-profit,gross-profit-operations}.ts
// decode. Those decoders are strict about pagination arithmetic and about the
// venta/devolución sign rules, so both are derived from one place: the sales ledger.
//
// Gross profit is realized value: each confirmed sale line is a `venta` operation with
// signed_quantity = quantity and each return line a `devolución` operation with
// signed_quantity = -quantity, so a fully returned line nets to zero without ever
// producing a zero-quantity row (which the decoder rejects).
import {
  findProduct,
  state,
  type DemoState,
  type DemoMovement,
} from "../store.ts";

export const MOVEMENT_TYPES = ["opening_stock", "stock_entry", "sale", "return", "adjustment", "cancellation"] as const;
type MovementType = (typeof MOVEMENT_TYPES)[number];

const PRODUCT_OPTIONS_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const failure = (code: string, message: string) => ({ kind: "error" as const, code, message });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const validMovementType = (value: unknown): value is MovementType =>
  MOVEMENT_TYPES.includes(value as MovementType);

type Range = { from_utc: string; to_exclusive_utc: string };

function readRange(request: Record<string, unknown>): Range | null {
  const from = request.from_utc;
  const toExclusive = request.to_exclusive_utc;
  if (typeof from !== "string" || typeof toExclusive !== "string" || from >= toExclusive) return null;
  return { from_utc: from, to_exclusive_utc: toExclusive };
}

function inRange(value: string, range: Range): boolean {
  return value >= range.from_utc && value < range.to_exclusive_utc;
}

function ledgerRow(demo: DemoState, movement: DemoMovement) {
  const product = findProduct(demo, movement.product_id);
  return {
    movement_id: movement.movement_id,
    occurred_at: movement.occurred_at,
    product_id: movement.product_id,
    product_name: product?.name ?? "Producto no disponible",
    product_sku: product?.sku ?? "—",
    movement_type: movement.movement_type,
    quantity_delta: movement.quantity_delta,
    resulting_quantity: movement.resulting_quantity,
    reason: movement.reason,
    note: movement.note,
    sale_id: movement.sale_id,
    sale_line_id: movement.sale_line_id,
  };
}

type GrossProfitRow = {
  occurred_at: string;
  operation_kind: "venta" | "devolución";
  sale_id: number;
  return_id: number | null;
  product_name: string;
  sku: string;
  signed_quantity: number;
  negotiated_unit_price_centavos: number;
  unit_cost_snapshot_centavos: number | null;
  cost_state: "known" | "unknown";
  signed_gross_profit_centavos: number | null;
};

function profitRow(input: {
  occurred_at: string;
  operation_kind: "venta" | "devolución";
  sale_id: number;
  return_id: number | null;
  product_name: string;
  sku: string;
  signed_quantity: number;
  unit_price_centavos: number;
  unit_cost_centavos: number;
}): GrossProfitRow {
  const costKnown = input.unit_cost_centavos > 0;
  return {
    occurred_at: input.occurred_at,
    operation_kind: input.operation_kind,
    sale_id: input.sale_id,
    return_id: input.return_id,
    product_name: input.product_name,
    sku: input.sku,
    signed_quantity: input.signed_quantity,
    negotiated_unit_price_centavos: input.unit_price_centavos,
    unit_cost_snapshot_centavos: costKnown ? input.unit_cost_centavos : null,
    cost_state: costKnown ? "known" : "unknown",
    signed_gross_profit_centavos: costKnown
      ? input.signed_quantity * (input.unit_price_centavos - input.unit_cost_centavos)
      : null,
  };
}

/** Newest first, so the first page of both reports is the most recent activity. */
function grossProfitRows(range: Range): GrossProfitRow[] {
  const rows: GrossProfitRow[] = [];
  for (const sale of state().sales) {
    if (sale.status !== "confirmed" || !inRange(sale.confirmed_at, range)) continue;
    for (const line of sale.lines) {
      rows.push(profitRow({
        occurred_at: sale.confirmed_at,
        operation_kind: "venta",
        sale_id: sale.sale_id,
        return_id: null,
        product_name: line.product_name,
        sku: line.sku,
        signed_quantity: line.quantity,
        unit_price_centavos: line.unit_sale_price_centavos,
        unit_cost_centavos: line.unit_cost_centavos,
      }));
    }
    for (const record of sale.returns) {
      if (!inRange(record.occurred_at, range)) continue;
      for (const returned of record.lines) {
        const line = sale.lines.find((candidate) => candidate.sale_line_id === returned.sale_line_id);
        if (!line) continue;
        rows.push(profitRow({
          occurred_at: record.occurred_at,
          operation_kind: "devolución",
          sale_id: sale.sale_id,
          return_id: record.return_id,
          product_name: line.product_name,
          sku: line.sku,
          signed_quantity: -returned.quantity,
          unit_price_centavos: line.unit_sale_price_centavos,
          unit_cost_centavos: line.unit_cost_centavos,
        }));
      }
    }
  }
  return rows.sort((left, right) => right.occurred_at.localeCompare(left.occurred_at));
}

function grossProfitSummary(rows: GrossProfitRow[]) {
  let amount = 0;
  let missing = 0;
  for (const row of rows) {
    if (row.signed_gross_profit_centavos === null) missing += 1;
    else amount += row.signed_gross_profit_centavos;
  }
  return { amount_centavos: amount, missing_cost_line_count: missing, activity_count: rows.length };
}

export const reportRoutes = {
  list_movement_ledger_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const range = readRange(request);
    if (!range) return failure("invalid_request", "El período del registro no es válido.");
    const productId = isRecord(request) && positiveInteger(request.product_id) ? request.product_id : null;
    const movementType = validMovementType(request.movement_type) ? request.movement_type : null;
    const page = positiveInteger(request.page) ? request.page : 1;
    const pageSize = positiveInteger(request.page_size) ? Math.min(request.page_size, MAX_PAGE_SIZE) : 50;

    const demo = state();
    const rows = demo.movements
      .filter((movement) => inRange(movement.occurred_at, range))
      .filter((movement) => productId === null || movement.product_id === productId)
      .filter((movement) => movementType === null || movement.movement_type === movementType)
      .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at) || right.movement_id - left.movement_id);

    const start = (page - 1) * pageSize;
    const pageRows = rows.slice(start, start + pageSize);
    return {
      kind: "success" as const,
      rows: pageRows.map((movement) => ledgerRow(demo, movement)),
      page,
      page_size: pageSize,
      has_more: start + pageRows.length < rows.length,
    };
  },

  list_movement_ledger_product_options_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const query = typeof request.query === "string" ? request.query.trim().toLowerCase() : "";
    const page = positiveInteger(request.page) ? request.page : 1;
    const pageSize = positiveInteger(request.page_size) ? Math.min(request.page_size, PRODUCT_OPTIONS_PAGE_SIZE) : PRODUCT_OPTIONS_PAGE_SIZE;

    const products = state().products
      .filter((product) => !query || `${product.name} ${product.sku}`.toLowerCase().includes(query))
      .sort((left, right) => left.name.localeCompare(right.name, "es"));
    const start = (page - 1) * pageSize;
    const pageRows = products.slice(start, start + pageSize);
    return {
      kind: "success" as const,
      products: pageRows.map((product) => ({
        product_id: product.product_id,
        product_name: product.name,
        product_sku: product.sku,
        active: product.active,
      })),
      page,
      page_size: pageSize,
      has_more: start + pageRows.length < products.length,
    };
  },

  // The desktop app writes a PDF through a native dialog. A browser demo has no
  // filesystem, and the screen only needs the success outcome.
  export_movement_ledger_command: (payload: Record<string, unknown>) => {
    const range = readRange((payload.request ?? {}) as Record<string, unknown>);
    return range ? { kind: "success" as const } : failure("invalid_request", "El período del registro no es válido.");
  },

  gross_profit_report_command: (payload: Record<string, unknown>) => {
    const range = readRange((payload.request ?? {}) as Record<string, unknown>);
    if (!range) return failure("invalid_range", "El período del informe no es válido.");
    return { kind: "success" as const, report: grossProfitSummary(grossProfitRows(range)) };
  },

  gross_profit_operations_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const range = readRange(request);
    if (!range) return failure("invalid_request", "El período del informe no es válido.");
    const pageSize = positiveInteger(request.page_size) ? Math.min(request.page_size, MAX_PAGE_SIZE) : 20;
    const requestedPage = positiveInteger(request.page) ? request.page : 1;

    const rows = grossProfitRows(range);
    const total = rows.length;
    const total_pages = total === 0 ? 0 : Math.ceil(total / pageSize);
    // The decoder rejects a page beyond the last one, so clamp instead of lying.
    const page = total_pages === 0 ? 1 : Math.min(requestedPage, total_pages);
    const start = (page - 1) * pageSize;
    return {
      kind: "success" as const,
      report: { rows: rows.slice(start, start + pageSize), page, page_size: pageSize, total, total_pages },
    };
  },

  export_gross_profit_operations_command: (payload: Record<string, unknown>) => {
    const request = payload.request;
    return isRecord(request) && isRecord(request.from) && isRecord(request.to_exclusive)
      ? { kind: "success" as const }
      : failure("invalid_request", "El período del informe no es válido.");
  },
};
