// Dashboard aggregation over the demo state, in the envelope `dashboard.ts` decodes:
// { kind: "success", report: { today, month, top_products, payment_distribution,
// recent_sales, stock_alerts } }. Every number is derived from recorded sales, so a
// sale confirmed during the walkthrough shows up on refresh without any extra wiring.
import { classifyQuantity, state } from "../store.ts";
import type { DemoProduct, DemoSale, DemoState } from "../state.ts";

const RECENT_SALES = 8;
const TOP_PRODUCTS = 5;

function within(sale: DemoSale, from: string, toExclusive: string): boolean {
  return sale.confirmed_at >= from && sale.confirmed_at < toExclusive;
}

function metricsFor(demo: DemoState, from: string, toExclusive: string) {
  const window = demo.sales.filter((sale) => within(sale, from, toExclusive));
  const confirmed = window.filter((sale) => sale.status === "confirmed");
  let netUnitsOut = 0;
  let grossProfit = 0;
  let missingCostLines = 0;
  for (const sale of confirmed) {
    for (const line of sale.lines) {
      const netQuantity = line.quantity - line.returned_quantity;
      if (netQuantity <= 0) continue;
      netUnitsOut += netQuantity;
      if (line.unit_cost_centavos <= 0) missingCostLines += 1;
      else grossProfit += netQuantity * (line.unit_sale_price_centavos - line.unit_cost_centavos);
    }
  }
  return {
    effective_sale_count: confirmed.length,
    effective_total_centavos: confirmed.reduce((total, sale) => total + sale.total_centavos, 0),
    net_units_out: netUnitsOut,
    cancelled_sale_count: window.length - confirmed.length,
    realized_gross_profit: { amount_centavos: grossProfit, missing_cost_line_count: missingCostLines },
  };
}

export const dashboardRoutes = {
  dashboard_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, string>;
    const from = request.today_from_utc;
    const to = request.today_to_exclusive_utc;
    const monthFrom = request.month_from_utc;
    const monthTo = request.month_to_exclusive_utc;
    if (!from || !to || !monthFrom || !monthTo) {
      return { kind: "error", code: "invalid_range", message: "The dashboard date range is invalid." };
    }

    const demo = state();
    const monthSales = demo.sales.filter((sale) => within(sale, monthFrom, monthTo) && sale.status === "confirmed");
    const unitsByProduct = new Map<number, number>();
    for (const sale of monthSales) {
      for (const line of sale.lines) {
        const netQuantity = line.quantity - line.returned_quantity;
        if (netQuantity <= 0) continue;
        unitsByProduct.set(line.product_id, (unitsByProduct.get(line.product_id) ?? 0) + netQuantity);
      }
    }
    const top_products = [...unitsByProduct.entries()]
      .map(([productId, units]) => {
        const product = demo.products.find((candidate) => candidate.product_id === productId);
        return product ? { product_id: productId, sku: product.sku, product_name: product.name, net_units_out: units } : null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.net_units_out - a.net_units_out)
      .slice(0, TOP_PRODUCTS);

    const paymentTotals = { cash: 0, qr: 0 };
    for (const sale of monthSales) {
      for (const payment of sale.payments) paymentTotals[payment.method] += payment.amount_applied_centavos;
    }
    const payment_distribution = (["cash", "qr"] as const)
      .filter((method) => paymentTotals[method] > 0)
      .map((method) => ({ method, amount_applied_centavos: paymentTotals[method] }));

    const recent_sales = [...demo.sales]
      .sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at))
      .slice(0, RECENT_SALES)
      .map((sale) => ({ sale_id: sale.sale_id, confirmed_at: sale.confirmed_at, status: sale.status, total_centavos: sale.total_centavos }));

    const stock_alerts = demo.products
      .filter((product) => product.active)
      .map((product) => ({ product, classification: classifyQuantity(product) }))
      .filter((entry): entry is { product: DemoProduct; classification: "out_of_stock" | "low_stock" } => entry.classification !== null)
      .sort((a, b) => a.product.available_quantity - b.product.available_quantity)
      .map(({ product, classification }) => ({
        product_id: product.product_id,
        sku: product.sku,
        product_name: product.name,
        quantity: product.available_quantity,
        classification,
      }));

    return {
      kind: "success",
      report: {
        today: { metrics: metricsFor(demo, from, to) },
        month: { metrics: metricsFor(demo, monthFrom, monthTo) },
        top_products,
        payment_distribution,
        recent_sales,
        stock_alerts,
      },
    };
  },
};
