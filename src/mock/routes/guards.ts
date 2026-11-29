// Shared guards for the demo: the desktop app gates catalog writes behind a stored
// password and a revision check. The demo keeps the unlock gate unlocked, but the
// envelope has to exist because the screens read it on entry.
import { state } from "../store.ts";

export const CATALOG_ERROR = {
  ACCESS: "catalog_access_required",
  STALE: "stale_catalog_record",
  STALE_SCHEMA: "stale_category_schema",
  VALIDATION: "validation_error",
  DUPLICATE_SKU: "duplicate_sku",
  LIFECYCLE: "lifecycle_blocked",
  UNAVAILABLE: "catalog_unavailable",
  INVALID_PURCHASE: "invalid_purchase_price",
  INVALID_SALE: "invalid_sale_price",
  INVALID_MINIMUM: "invalid_minimum_sale_price",
  MINIMUM_ABOVE_SALE: "minimum_sale_price_exceeds_sale_price",
  PERSISTENCE: "persistence_failure",
} as const;

export type CatalogErrorCode = (typeof CATALOG_ERROR)[keyof typeof CATALOG_ERROR];

export function catalogError(code: CatalogErrorCode, message: string) {
  return { kind: "error" as const, code, message };
}

/** Returns an error envelope when the catalog is locked, or null when writes are allowed. */
export function requireCatalogAccess(): ReturnType<typeof catalogError> | null {
  return state().catalog_locked ? catalogError(CATALOG_ERROR.ACCESS, "Desbloqueá el catálogo para continuar.") : null;
}

export function nextRevision(revision: number): number {
  return revision + 1;
}

export function validPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
