// "Alta de productos": category creation, product creation and the onboarding
// location assignment the wizard uses before the catalog is usable.
import { findCategory, findLocation, state, type AttributeFieldType } from "../store.ts";
import { requireCatalogAccess, validPrice } from "./guards.ts";

function categoryEnvelope(category: ReturnType<typeof state>["categories"][number]) {
  return {
    kind: "success" as const,
    category_id: category.category_id,
    name: category.name,
    fields: category.attribute_definitions.map((definition) => ({
      definition_id: definition.definition_id,
      label: definition.label,
      field_type: definition.field_type,
      required: definition.required,
      options: [...definition.options],
    })),
  };
}

export const onboardingRoutes = {
  list_categories_command: () => ({
    kind: "success",
    categories: state().categories.filter((category) => category.active).map((category) => categoryEnvelope(category)),
  }),

  create_category_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    const name = typeof request.name === "string" ? request.name.trim() : "";
    if (!name) return { kind: "error", code: "invalid_category", message: "Category name is required." };
    if (demo.categories.some((category) => category.name.toLowerCase() === name.toLowerCase())) return { kind: "error", code: "duplicate_category", message: "Category name already exists." };
    const category = {
      category_id: demo.next_category_id++,
      revision: 0,
      name,
      active: true,
      attribute_definitions: (Array.isArray(request.fields) ? request.fields : []).map((field) => {
        const entry = field as Record<string, unknown>;
        return {
          definition_id: demo.next_definition_id++,
          label: typeof entry.label === "string" ? entry.label.trim() : "",
          field_type: (entry.field_type === "number" || entry.field_type === "option" ? entry.field_type : "text") as AttributeFieldType,
          required: entry.required === true,
          options: Array.isArray(entry.options) ? entry.options.map(String) : [],
        };
      }),
    };
    demo.categories.push(category);
    return categoryEnvelope(category);
  },

  create_product_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    const sku = typeof request.sku === "string" ? request.sku.trim() : "";
    const name = typeof request.name === "string" ? request.name.trim() : "";
    if (!sku || !name) return { kind: "error", code: "invalid_product", message: "SKU and product name are required." };
    const category = findCategory(demo, Number(request.category_id));
    if (!category) return { kind: "error", code: "missing_category", message: "The selected category was not found." };
    if (demo.products.some((product) => product.sku.toLowerCase() === sku.toLowerCase())) return { kind: "error", code: "duplicate_sku", message: "SKU already exists." };
    const purchase = request.purchase_price_centavos === null ? null : request.purchase_price_centavos;
    if (purchase !== null && !validPrice(purchase)) return { kind: "error", code: "invalid_purchase_price", message: "Purchase price must be a positive whole number of centavos." };
    if (!validPrice(request.sale_price_centavos)) return { kind: "error", code: "invalid_sale_price", message: "Sale price must be a positive whole number of centavos." };
    if (!validPrice(request.minimum_sale_price_centavos)) return { kind: "error", code: "invalid_minimum_sale_price", message: "Minimum sale price must be a positive whole number of centavos." };
    if ((request.minimum_sale_price_centavos as number) > (request.sale_price_centavos as number)) return { kind: "error", code: "minimum_sale_price_exceeds_sale_price", message: "Minimum sale price cannot exceed sale price." };
    const opening = typeof request.opening_quantity === "number" && Number.isSafeInteger(request.opening_quantity) && request.opening_quantity >= 0 ? request.opening_quantity : -1;
    if (opening < 0) return { kind: "error", code: "invalid_opening_quantity", message: "Opening stock must be a nonnegative whole number." };

    const product = {
      product_id: demo.next_product_id++,
      revision: 0,
      sku,
      name,
      category_id: category.category_id,
      available_quantity: opening,
      low_stock_threshold: typeof request.low_stock_threshold === "number" && request.low_stock_threshold > 0 ? request.low_stock_threshold : 1,
      purchase_price_centavos: (purchase ?? 0) as number,
      sale_price_centavos: request.sale_price_centavos as number,
      list_price_centavos: request.sale_price_centavos as number,
      minimum_sale_price_centavos: request.minimum_sale_price_centavos as number,
      primary_location_id: null,
      attribute_values: (Array.isArray(request.attribute_values) ? request.attribute_values : []).flatMap((value) => {
        const entry = value as Record<string, unknown>;
        return typeof entry.definition_id === "number" && typeof entry.value === "string" ? [{ definition_id: entry.definition_id, value: entry.value }] : [];
      }),
      active: true,
    };
    demo.products.push(product);
    return {
      kind: "success" as const,
      product_id: product.product_id,
      sku: product.sku,
      name: product.name,
      category_id: product.category_id,
      category_name: category.name,
      purchase_price_centavos: purchase,
      sale_price_centavos: product.sale_price_centavos,
      minimum_sale_price_centavos: product.minimum_sale_price_centavos,
      low_stock_threshold: product.low_stock_threshold,
      available_quantity: product.available_quantity,
      active: product.active,
    };
  },

  // The wizard's own location calls reuse the catalog routes; these exist so the
  // onboarding screen never reaches an unregistered command.
  onboarding_location_schema_command: () => {
    const schema = state().location_schema;
    return { kind: "schema_success", schema: { revision: schema.revision, segments: schema.segments.map((segment) => ({ ...segment })) } };
  },
  onboarding_list_product_locations_command: () => ({
    kind: "locations_success",
    locations: state().locations.filter((location) => location.active).map((location) => ({
      location_id: location.location_id,
      code: location.code,
      values: [...location.values],
      active: location.active,
      revision: location.revision,
    })),
  }),
  onboarding_assign_product_primary_location_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    const product = demo.products.find((candidate) => candidate.product_id === Number(request.product_id));
    if (!product) return { kind: "error", code: "location_unavailable", message: "El producto ya no está disponible." };
    const locationId = request.location_id === null ? null : Number(request.location_id);
    if (locationId !== null && !findLocation(demo, locationId)) return { kind: "error", code: "location_unavailable", message: "La ubicación ya no está disponible." };
    product.primary_location_id = locationId;
    product.revision = product.revision + 1;
    return { kind: "assignment_success", product_id: product.product_id, location_id: locationId, revision: product.revision };
  },
};
