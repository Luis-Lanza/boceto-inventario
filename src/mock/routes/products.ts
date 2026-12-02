// Browse, search, image and location routes shared by Sales, Inventory and Catalog.
// Key sets are exact: the vendored decoders reject any extra or missing key.
import {
  attributeLabel,
  categoryName,
  classifyQuantity,
  findCategory,
  findLocation,
  findProduct,
  locationCode,
  state,
  type DemoProduct,
} from "../store.ts";
import { DEMO_PHOTOS_BASE64 } from "../photos.generated.ts";
import { nextRevision, requireCatalogAccess } from "./guards.ts";

const MAX_PAGE_SIZE = 50;

type BrowseFilters = {
  query: string | null;
  category_id: number | null;
  stock_state: string;
  activity: string;
  page: number;
  page_size: number;
};

function readFilters(payload: Record<string, unknown>): BrowseFilters {
  const request = (payload.request ?? {}) as Record<string, unknown>;
  return {
    query: typeof request.query === "string" && request.query.trim() ? request.query.trim().toLowerCase() : null,
    category_id: typeof request.category_id === "number" ? request.category_id : null,
    stock_state: typeof request.stock_state === "string" ? request.stock_state : "all",
    activity: typeof request.activity === "string" ? request.activity : "active",
    page: typeof request.page === "number" && request.page > 0 ? request.page : 1,
    page_size: typeof request.page_size === "number" && request.page_size > 0 ? Math.min(request.page_size, MAX_PAGE_SIZE) : 20,
  };
}

function matches(product: DemoProduct, filters: BrowseFilters): boolean {
  if (filters.query && !`${product.sku} ${product.name}`.toLowerCase().includes(filters.query)) return false;
  if (filters.category_id !== null && product.category_id !== filters.category_id) return false;
  if (filters.activity === "active" && !product.active) return false;
  if (filters.activity === "archived" && product.active) return false;
  const classification = classifyQuantity(product);
  if (filters.stock_state === "alerts" && classification === null) return false;
  if (filters.stock_state === "low_stock" && classification !== "low_stock") return false;
  if (filters.stock_state === "out_of_stock" && classification !== "out_of_stock") return false;
  if (filters.stock_state === "available" && product.available_quantity <= product.low_stock_threshold) return false;
  return true;
}

function page<T>(rows: T[], filters: BrowseFilters) {
  const total = rows.length;
  const total_pages = total === 0 ? 0 : Math.ceil(total / filters.page_size);
  const start = (filters.page - 1) * filters.page_size;
  return { rows: rows.slice(start, start + filters.page_size), total, total_pages };
}

// Product photos are keyed by SKU: the demo store has no image table, and a SKU is the
// stable identity the seed and the generated photo set share.
function productPhoto(product: DemoProduct): string | null {
  return DEMO_PHOTOS_BASE64[product.sku] ?? null;
}

// Sales and inventory browse only carry product_id, so `unavailable` is the right answer
// when a product has no picture: the UI renders that as its own "sin imagen" state.
function salesImageResponse(payload: Record<string, unknown>) {
  const request = (payload.request ?? {}) as Record<string, unknown>;
  const product = findProduct(state(), Number(request.product_id));
  const bytes = product ? productPhoto(product) : null;
  if (!product || !bytes) return { kind: "unavailable" as const };
  return { kind: "success" as const, product_id: product.product_id, mime_type: "image/jpeg" as const, encoding: "base64" as const, bytes };
}

function categories() {
  return state().categories.map((category) => ({ category_id: category.category_id, name: category.name }));
}

function salesProduct(product: DemoProduct) {
  const demo = state();
  const category = findCategory(demo, product.category_id);
  return {
    product_id: product.product_id,
    category_id: product.category_id,
    sku: product.sku,
    name: product.name,
    category_name: categoryName(demo, product.category_id),
    available_quantity: product.available_quantity,
    purchase_price_centavos: product.purchase_price_centavos,
    sale_price_centavos: product.sale_price_centavos,
    minimum_sale_price_centavos: product.minimum_sale_price_centavos,
    primary_location_code: locationCode(demo, product.primary_location_id),
    attribute_values: product.attribute_values.map((value) => ({
      definition_id: value.definition_id,
      label: attributeLabel(category, value.definition_id),
      value: value.value,
    })),
  };
}

function inventoryProduct(product: DemoProduct) {
  const demo = state();
  return {
    product_id: product.product_id,
    category_id: product.category_id,
    sku: product.sku,
    name: product.name,
    category_name: categoryName(demo, product.category_id),
    available_quantity: product.available_quantity,
    sale_price_centavos: product.sale_price_centavos,
    minimum_sale_price_centavos: product.minimum_sale_price_centavos,
    primary_location_code: locationCode(demo, product.primary_location_id),
  };
}

function catalogProduct(product: DemoProduct) {
  const demo = state();
  const category = findCategory(demo, product.category_id);
  return {
    product_id: product.product_id,
    revision: product.revision,
    category_id: product.category_id,
    sku: product.sku,
    name: product.name,
    category_name: categoryName(demo, product.category_id),
    available_quantity: product.available_quantity,
    purchase_price_centavos: product.purchase_price_centavos,
    sale_price_centavos: product.sale_price_centavos,
    list_price_centavos: product.list_price_centavos,
    catalog_unit_price_centavos: product.list_price_centavos,
    minimum_sale_price_centavos: product.minimum_sale_price_centavos,
    primary_location_code: locationCode(demo, product.primary_location_id),
    attribute_values: product.attribute_values.map((value) => ({
      definition_id: value.definition_id,
      label: attributeLabel(category, value.definition_id),
      value: value.value,
    })),
  };
}

function locationRecord(location: { location_id: number; code: string; values: string[]; active: boolean; revision: number }) {
  return { location_id: location.location_id, code: location.code, values: [...location.values], active: location.active, revision: location.revision };
}

export const productRoutes = {
  // ---- browse + search -------------------------------------------------------
  browse_sale_products_command: (payload: Record<string, unknown>) => {
    const filters = readFilters(payload);
    const rows = state().products.filter((product) => matches(product, filters));
    const { rows: products, total, total_pages } = page(rows, filters);
    return { kind: "success", products: products.map(salesProduct), categories: categories(), page: filters.page, page_size: filters.page_size, total, total_pages };
  },

  browse_inventory_products_command: (payload: Record<string, unknown>) => {
    const filters = readFilters(payload);
    const rows = state().products.filter((product) => matches(product, filters));
    const { rows: products, total, total_pages } = page(rows, filters);
    return { kind: "success", products: products.map(inventoryProduct), categories: categories(), page: filters.page, page_size: filters.page_size, total, total_pages };
  },

  browse_products_command: (payload: Record<string, unknown>) => {
    const filters = readFilters(payload);
    const rows = state().products.filter((product) => matches(product, filters));
    const { rows: products, total, total_pages } = page(rows, filters);
    return { kind: "success", products: products.map(catalogProduct), categories: categories(), page: filters.page, page_size: filters.page_size, total, total_pages };
  },

  search_products_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const query = typeof request.query === "string" ? request.query.trim().toLowerCase() : "";
    const demo = state();
    return demo.products
      .filter((product) => product.active && (!query || `${product.sku} ${product.name}`.toLowerCase().includes(query)))
      .slice(0, 20)
      .map((product) => ({
        product_id: product.product_id,
        revision: product.revision,
        sku: product.sku,
        name: product.name,
        category_name: categoryName(demo, product.category_id),
        available_quantity: product.available_quantity,
        purchase_price_centavos: product.purchase_price_centavos,
        sale_price_centavos: product.sale_price_centavos,
        list_price_centavos: product.list_price_centavos,
        catalog_unit_price_centavos: product.list_price_centavos,
        minimum_sale_price_centavos: product.minimum_sale_price_centavos,
      }));
  },

  // ---- images ----------------------------------------------------------------
  // The desktop app reads product photos from disk. The demo ships real product shots
  // as base64 JPEGs (src/mock/photos.generated.ts) and answers with them through the
  // same commands, so every screen renders a picture instead of its placeholder.
  sales_product_image_thumbnail_command: (payload: Record<string, unknown>) => salesImageResponse(payload),
  sales_product_image_original_command: (payload: Record<string, unknown>) => salesImageResponse(payload),
  catalog_product_image_thumbnail_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const product = findProduct(state(), Number(request.product_id));
    const bytes = product ? productPhoto(product) : null;
    if (!product || !bytes) return { kind: "error", code: "image_unavailable", message: "This product image is unavailable." };
    // The screen sends the revision it rendered. Serving the current photo under a stale
    // revision would hide a real catalog conflict the product itself reports.
    if (request.expected_revision !== product.revision) {
      return { kind: "error", code: "stale_catalog_record", message: "This catalog record changed. Reload and try again." };
    }
    return { kind: "success", product_id: product.product_id, revision: product.revision, mime_type: "image/jpeg", encoding: "base64", bytes };
  },
  choose_product_image_command: () => ({ kind: "cancelled" }),
  remove_product_image_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const product = findProduct(state(), Number(request.product_id));
    if (!product) return { kind: "error", code: "unavailable", message: "This catalog record is unavailable." };
    return { kind: "success", product_id: product.product_id, revision: product.revision };
  },

  // ---- locations -------------------------------------------------------------
  location_schema_command: () => {
    const schema = state().location_schema;
    return { kind: "schema_success", schema: { revision: schema.revision, segments: schema.segments.map((segment) => ({ ...segment })) } };
  },

  list_product_locations_command: (payload: Record<string, unknown>) => {
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const includeInactive = request.include_inactive === true;
    return {
      kind: "locations_success",
      locations: state().locations.filter((location) => includeInactive || location.active).map(locationRecord),
    };
  },

  save_location_schema_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    if (demo.location_schema.revision !== Number(request.expected_revision)) {
      return { kind: "error", code: "stale_location", message: "La estructura de ubicaciones cambió; recargá e intentá de nuevo." };
    }
    const labels = Array.isArray(request.segments) ? request.segments.map(String) : [];
    const existing = demo.location_schema.segments;
    if (labels.length === 0) return { kind: "error", code: "validation_error", message: "Definí al menos un tramo de ubicación." };
    // Changing the number of segments would invalidate every stored code, and the
    // desktop app refuses that while locations exist; the demo keeps the same rule.
    if (labels.length !== existing.length && demo.locations.length > 0) {
      return { kind: "error", code: "location_schema_in_use", message: "No se puede cambiar la cantidad de tramos mientras existan ubicaciones." };
    }
    const segments = labels.map((label, position) => ({ id: existing[position]?.id ?? demo.location_schema.segments.length + position + 1, label: label.trim() || `Tramo ${position + 1}`, position }));
    demo.location_schema = { revision: nextRevision(demo.location_schema.revision), segments };
    return { kind: "schema_success", schema: { revision: demo.location_schema.revision, segments: segments.map((segment) => ({ ...segment })) } };
  },

  create_product_location_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const demo = state();
    const values = Array.isArray(request.values) ? request.values.map(String) : [];
    if (values.length !== demo.location_schema.segments.length) return { kind: "error", code: "validation_error", message: "Completá todos los tramos de la ubicación." };
    const code = values.join("-").toUpperCase();
    if (demo.locations.some((location) => location.code === code)) return { kind: "error", code: "duplicate_location_code", message: "Ya existe una ubicación con ese código." };
    const location = { location_id: demo.next_location_id++, code, values, active: true, revision: 0 };
    demo.locations.push(location);
    return { kind: "location_success", location: locationRecord(location) };
  },

  activate_product_location_command: (payload: Record<string, unknown>) => setLocationActive(payload, true),
  deactivate_product_location_command: (payload: Record<string, unknown>) => setLocationActive(payload, false),

  delete_product_location_command: (payload: Record<string, unknown>) => {
    const blocked = requireCatalogAccess();
    if (blocked) return blocked;
    const demo = state();
    const request = (payload.request ?? {}) as Record<string, unknown>;
    const location = findLocation(demo, Number(request.location_id));
    if (!location) return { kind: "error", code: "location_unavailable", message: "La ubicación ya no está disponible." };
    if (demo.products.some((product) => product.primary_location_id === location.location_id)) {
      return { kind: "error", code: "location_in_use", message: "La ubicación está asignada a productos." };
    }
    demo.locations = demo.locations.filter((candidate) => candidate.location_id !== location.location_id);
    return { kind: "deleted" };
  },

  assign_product_primary_location_command: (payload: Record<string, unknown>) => assignPrimary(payload),
  onboarding_location_schema_command: () => productRoutes.location_schema_command(),
  onboarding_list_product_locations_command: () => productRoutes.list_product_locations_command({}),
  onboarding_assign_product_primary_location_command: (payload: Record<string, unknown>) => assignPrimary(payload),
};

function setLocationActive(payload: Record<string, unknown>, active: boolean) {
  const blocked = requireCatalogAccess();
  if (blocked) return blocked;
  const demo = state();
  const request = (payload.request ?? {}) as Record<string, unknown>;
  const location = findLocation(demo, Number(request.location_id));
  if (!location) return { kind: "error", code: "location_unavailable", message: "La ubicación ya no está disponible." };
  if (location.revision !== Number(request.expected_revision)) return { kind: "error", code: "stale_location", message: "La ubicación cambió; recargá e intentá de nuevo." };
  location.active = active;
  location.revision = nextRevision(location.revision);
  return { kind: "location_success", location: locationRecord(location) };
}

function assignPrimary(payload: Record<string, unknown>) {
  const demo = state();
  const request = (payload.request ?? {}) as Record<string, unknown>;
  const product = findProduct(demo, Number(request.product_id));
  if (!product) return { kind: "error", code: "location_unavailable", message: "El producto ya no está disponible." };
  const locationId = request.location_id === null ? null : Number(request.location_id);
  if (locationId !== null) {
    const location = findLocation(demo, locationId);
    if (!location) return { kind: "error", code: "location_unavailable", message: "La ubicación ya no está disponible." };
    if (!location.active) return { kind: "error", code: "location_inactive", message: "La ubicación está inactiva." };
  }
  product.primary_location_id = locationId;
  product.revision = nextRevision(product.revision);
  return { kind: "assignment_success", product_id: product.product_id, location_id: locationId, revision: product.revision };
}
