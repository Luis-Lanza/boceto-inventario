// Catalog access gate, maintenance list, record detail and edits.
import {
  attributeLabel,
  categoryName,
  findCategory,
  findLocation,
  findProduct,
  lineTotal,
  state,
  type DemoCategory,
  type DemoProduct,
} from "../store.ts";
import { CATALOG_ERROR, catalogError, nextRevision, requireCatalogAccess, validPrice } from "./guards.ts";

function maintenanceRecord(entity: { entity_id: number; target: "category" | "product"; label: string; activity: "active" | "archived"; revision: number }) {
  return { entity_id: entity.entity_id, target: entity.target, label: entity.label, activity: entity.activity, revision: entity.revision };
}

function activityOf(active: boolean): "active" | "archived" {
  return active ? "active" : "archived";
}

function definitions(category: DemoCategory) {
  return category.attribute_definitions.map((definition) => ({
    definition_id: definition.definition_id,
    label: definition.label,
    field_type: definition.field_type,
    required: definition.required,
    options: [...definition.options],
  }));
}

function categoryDetail(category: DemoCategory) {
  return {
    target: "category" as const,
    entity_id: category.category_id,
    name: category.name,
    activity: activityOf(category.active),
    revision: category.revision,
    attribute_definitions: definitions(category),
  };
}

function productDetail(product: DemoProduct) {
  const demo = state();
  const category = findCategory(demo, product.category_id);
  return {
    target: "product" as const,
    entity_id: product.product_id,
    category_id: product.category_id,
    category_revision: category?.revision ?? 0,
    sku: product.sku,
    name: product.name,
    purchase_price_centavos: product.purchase_price_centavos,
    sale_price_centavos: product.sale_price_centavos,
    minimum_sale_price_centavos: product.minimum_sale_price_centavos,
    low_stock_threshold: product.low_stock_threshold,
    primary_location_id: product.primary_location_id,
    activity: activityOf(product.active),
    revision: product.revision,
    attribute_definitions: category ? definitions(category) : [],
    attribute_values: product.attribute_values.map((value) => ({ definition_id: value.definition_id, value: value.value })),
  };
}

function validateProductPrices(purchase: unknown, sale: unknown, minimum: unknown) {
  if (purchase !== null && !validPrice(purchase)) return catalogError(CATALOG_ERROR.INVALID_PURCHASE, "El precio de compra tiene que ser un entero positivo.");
  if (!validPrice(sale)) return catalogError(CATALOG_ERROR.INVALID_SALE, "El precio de venta tiene que ser un entero positivo.");
  if (!validPrice(minimum)) return catalogError(CATALOG_ERROR.INVALID_MINIMUM, "El precio mínimo tiene que ser un entero positivo.");
  if (minimum > sale) return catalogError(CATALOG_ERROR.MINIMUM_ABOVE_SALE, "El precio mínimo no puede superar el precio de venta.");
  return null;
}

export const catalogRoutes = {
  // ---- access gate -----------------------------------------------------------
  catalog_access_status_command: () => ({ kind: "status", status: state().catalog_locked ? "locked" : "unlocked" }),
  catalog_access_unlock_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    if (request.password !== demo.catalog_password) return { kind: "error", code: "invalid_credentials", message: "La contraseña no es correcta." };
    demo.catalog_locked = false;
    return { kind: "success" };
  },
  catalog_access_lock_command: () => {
    state().catalog_locked = true;
    return { kind: "success" };
  },
  catalog_access_begin_setup_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    if (typeof request.password !== "string" || request.password.trim().length < 4) return { kind: "error", code: "validation_error", message: "La contraseña es demasiado corta." };
    state().catalog_password = request.password;
    return { kind: "success" };
  },
  catalog_access_finish_setup_command: () => ({ kind: "success" }),
  catalog_access_change_password_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    if (request.current_password !== demo.catalog_password) return { kind: "error", code: "invalid_credentials", message: "La contraseña actual no es correcta." };
    if (typeof request.new_password !== "string" || request.new_password.trim().length < 4) return { kind: "error", code: "validation_error", message: "La contraseña nueva es demasiado corta." };
    demo.catalog_password = request.new_password;
    return { kind: "success" };
  },
  catalog_access_begin_recovery_command: () => ({ kind: "recovery_code", recovery_code: "A1B2C3D4E5F60718293A4B5C6D7E8F9012345678ABCDEF01" }),
  catalog_access_finish_recovery_command: () => ({ kind: "success" }),

  // ---- maintenance -----------------------------------------------------------
  list_catalog_maintenance_command: () => {
    const demo = state();
    return {
      kind: "success",
      records: [
        ...demo.categories.map((category) => maintenanceRecord({ entity_id: category.category_id, target: "category", label: category.name, activity: activityOf(category.active), revision: category.revision })),
        ...demo.products.map((product) => maintenanceRecord({ entity_id: product.product_id, target: "product", label: `${product.sku} · ${product.name}`, activity: activityOf(product.active), revision: product.revision })),
      ],
    };
  },

  list_catalog_categories_command: () => {
    const demo = state();
    return {
      kind: "success",
      records: demo.categories.map((category) => ({
        entity_id: category.category_id,
        target: "category" as const,
        label: category.name,
        activity: activityOf(category.active),
        revision: category.revision,
        active_product_count: demo.products.filter((product) => product.category_id === category.category_id && product.active).length,
      })),
    };
  },

  maintain_catalog_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    const archive = request.intent === "archive";
    if (request.target === "category") {
      const category = findCategory(demo, Number(request.entity_id));
      if (!category) return catalogError(CATALOG_ERROR.UNAVAILABLE, "Esta categoría ya no está disponible.");
      if (category.revision !== Number(request.expected_revision)) return catalogError(CATALOG_ERROR.STALE, "Este registro cambió.");
      if (archive && demo.products.some((product) => product.category_id === category.category_id && product.active)) {
        return catalogError(CATALOG_ERROR.LIFECYCLE, "No se puede archivar una categoría con productos activos.");
      }
      category.active = !archive;
      category.revision = nextRevision(category.revision);
      return { kind: "success", ...maintenanceRecord({ entity_id: category.category_id, target: "category", label: category.name, activity: activityOf(category.active), revision: category.revision }) };
    }
    const product = findProduct(demo, Number(request.entity_id));
    if (!product) return catalogError(CATALOG_ERROR.UNAVAILABLE, "Este producto ya no está disponible.");
    if (product.revision !== Number(request.expected_revision)) return catalogError(CATALOG_ERROR.STALE, "Este registro cambió.");
    product.active = !archive;
    product.revision = nextRevision(product.revision);
    return { kind: "success", ...maintenanceRecord({ entity_id: product.product_id, target: "product", label: `${product.sku} · ${product.name}`, activity: activityOf(product.active), revision: product.revision }) };
  },

  // The vendored decoder reads the metadata record at the top level (entity_id, name,
  // sku, prices…), not inside a `detail` envelope: wrapping it made every product
  // uneditable because the dialog could not load the record it had just listed.
  catalog_metadata_detail_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    if (request.target === "category") {
      const category = findCategory(demo, Number(request.entity_id));
      return category ? categoryDetail(category) : catalogError(CATALOG_ERROR.UNAVAILABLE, "Esta categoría ya no está disponible.");
    }
    const product = findProduct(demo, Number(request.entity_id));
    return product ? productDetail(product) : catalogError(CATALOG_ERROR.UNAVAILABLE, "Este producto ya no está disponible.");
  },

  edit_catalog_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();

    if (request.target === "category") {
      const category = findCategory(demo, Number(request.entity_id));
      if (!category) return catalogError(CATALOG_ERROR.UNAVAILABLE, "Esta categoría ya no está disponible.");
      if (category.revision !== Number(request.expected_revision)) return catalogError(CATALOG_ERROR.STALE, "Este registro cambió.");
      const name = typeof request.name === "string" ? request.name.trim() : "";
      if (!name) return catalogError(CATALOG_ERROR.VALIDATION, "El nombre de la categoría es obligatorio.");
      if (demo.categories.some((candidate) => candidate.category_id !== category.category_id && candidate.name.toLowerCase() === name.toLowerCase())) {
        return catalogError(CATALOG_ERROR.VALIDATION, "Ya existe una categoría con ese nombre.");
      }
      category.name = name;
      category.revision = nextRevision(category.revision);
      return { kind: "success", ...maintenanceRecord({ entity_id: category.category_id, target: "category", label: category.name, activity: activityOf(category.active), revision: category.revision }) };
    }

    const product = findProduct(demo, Number(request.entity_id));
    if (!product) return catalogError(CATALOG_ERROR.UNAVAILABLE, "Este producto ya no está disponible.");
    if (product.revision !== Number(request.expected_revision)) return catalogError(CATALOG_ERROR.STALE, "Este registro cambió.");
    const category = findCategory(demo, product.category_id);
    if (category && category.revision !== Number(request.expected_category_revision)) return catalogError(CATALOG_ERROR.STALE_SCHEMA, "Los campos de la categoría cambiaron.");

    const sku = typeof request.sku === "string" ? request.sku.trim() : "";
    const name = typeof request.name === "string" ? request.name.trim() : "";
    if (!sku || !name) return catalogError(CATALOG_ERROR.VALIDATION, "El SKU y el nombre son obligatorios.");
    if (demo.products.some((candidate) => candidate.product_id !== product.product_id && candidate.sku.toLowerCase() === sku.toLowerCase())) {
      return catalogError(CATALOG_ERROR.DUPLICATE_SKU, "Ya existe un producto con ese SKU.");
    }
    const priceError = validateProductPrices(request.purchase_price_centavos ?? null, request.sale_price_centavos, request.minimum_sale_price_centavos);
    if (priceError) return priceError;

    product.sku = sku;
    product.name = name;
    product.purchase_price_centavos = typeof request.purchase_price_centavos === "number" ? request.purchase_price_centavos : 0;
    product.sale_price_centavos = request.sale_price_centavos as number;
    product.list_price_centavos = request.sale_price_centavos as number;
    product.minimum_sale_price_centavos = request.minimum_sale_price_centavos as number;
    if (typeof request.low_stock_threshold === "number" && request.low_stock_threshold > 0) product.low_stock_threshold = request.low_stock_threshold;
    if (Array.isArray(request.attribute_values)) {
      product.attribute_values = request.attribute_values.flatMap((value) => {
        const entry = value as Record<string, unknown>;
        return typeof entry.definition_id === "number" && typeof entry.value === "string" ? [{ definition_id: entry.definition_id, value: entry.value }] : [];
      });
    }
    product.revision = nextRevision(product.revision);
    return { kind: "success", ...maintenanceRecord({ entity_id: product.product_id, target: "product", label: `${product.sku} · ${product.name}`, activity: activityOf(product.active), revision: product.revision }) };
  },

  edit_category_schema_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    const category = findCategory(demo, Number(request.category_id));
    if (!category) return catalogError(CATALOG_ERROR.UNAVAILABLE, "Esta categoría ya no está disponible.");
    if (category.revision !== Number(request.expected_revision)) return catalogError(CATALOG_ERROR.STALE, "Este registro cambió.");
    if (!Array.isArray(request.fields)) return catalogError(CATALOG_ERROR.VALIDATION, "Los campos de la categoría son inválidos.");

    category.attribute_definitions = request.fields.map((field) => {
      const entry = field as Record<string, unknown>;
      const definitionId = typeof entry.definition_id === "number" && entry.definition_id > 0 ? entry.definition_id : demo.next_definition_id++;
      return {
        definition_id: definitionId,
        label: typeof entry.label === "string" ? entry.label.trim() : "",
        field_type: entry.field_type === "number" || entry.field_type === "option" ? entry.field_type : "text",
        required: entry.required === true,
        options: Array.isArray(entry.options) ? entry.options.map(String) : [],
      };
    });
    category.revision = nextRevision(category.revision);
    return { kind: "success", ...maintenanceRecord({ entity_id: category.category_id, target: "category", label: category.name, activity: activityOf(category.active), revision: category.revision }) };
  },
};

// Exported for the onboarding routes, which reuse the same identity helpers.
export { definitions as categoryDefinitions, activityOf, maintenanceRecord, productDetail, validateProductPrices };
export { attributeLabel, categoryName, findLocation, lineTotal };
