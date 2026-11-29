// Backup and restore, simulated.
//
// A browser has no filesystem and no SQLite, so the dialog steps are replaced with
// in-memory tokens: choosing a destination or a source hands back a token, creating a
// backup answers the same created summary the desktop app persists, and the restore
// confirmation reports a completed restore. The demo data is never replaced, so a
// walkthrough cannot be destroyed by clicking "Restaurar datos".
import { state } from "../store.ts";

const SCHEMA_VERSION = 7;

let tokenSequence = 0;
const destinationTokens = new Map<string, string>();
const sourceTokens = new Map<string, { file_name: string; size_bytes: number; schema_version: number }>();
const preparedRestores = new Map<string, { size_bytes: number; schema_version: number }>();

function nextToken(kind: string): string {
  tokenSequence += 1;
  return `${kind}-${Date.now().toString(36)}-${tokenSequence}`;
}

/** A plausible on-disk size, derived from the demo store so it changes as data grows. */
function databaseSizeBytes(): number {
  const demo = state();
  return 4096
    + demo.products.length * 640
    + demo.categories.length * 320
    + demo.sales.length * 256
    + demo.movements.length * 128;
}

const requestOf = (payload: Record<string, unknown>): Record<string, unknown> =>
  typeof payload.request === "object" && payload.request !== null ? (payload.request as Record<string, unknown>) : {};

const error = (code: string, message: string) => ({ kind: "error" as const, code, message });

export const backupRoutes = {
  // Both pickers are simulated: the demo always "selects" a location.
  choose_backup_destination_command: () => {
    const token = nextToken("destination");
    destinationTokens.set(token, "Copia local de la demo");
    return { kind: "selected" as const, token };
  },

  choose_restore_source_command: () => {
    const token = nextToken("source");
    sourceTokens.set(token, {
      file_name: `velay-respaldo-${new Date().toISOString().slice(0, 10)}.sqlite`,
      size_bytes: databaseSizeBytes(),
      schema_version: SCHEMA_VERSION,
    });
    return { kind: "selected" as const, token };
  },

  create_backup_command: (payload: Record<string, unknown>) => {
    const request = requestOf(payload);
    const token = typeof request.destination_token === "string" ? request.destination_token : "";
    if (!destinationTokens.has(token)) return error("destination_token_invalid", "The backup destination is no longer valid.");

    const created = new Date();
    return {
      kind: "created" as const,
      file_name: `velay-${created.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.sqlite`,
      created_at_unix_seconds: Math.floor(created.getTime() / 1000),
      size_bytes: databaseSizeBytes(),
      schema_version: SCHEMA_VERSION,
      durability_warning: false,
      cleanup_warning: false,
    };
  },

  prepare_restore_command: (payload: Record<string, unknown>) => {
    const request = requestOf(payload);
    const token = typeof request.source_token === "string" ? request.source_token : "";
    const source = sourceTokens.get(token);
    if (!source) return error("source_token_invalid", "The selected backup is no longer valid.");

    const restoreToken = nextToken("restore");
    preparedRestores.set(restoreToken, { size_bytes: source.size_bytes, schema_version: source.schema_version });
    return {
      kind: "prepared" as const,
      token: restoreToken,
      size_bytes: source.size_bytes,
      schema_version: source.schema_version,
    };
  },

  confirm_restore_command: (payload: Record<string, unknown>) => {
    const request = requestOf(payload);
    const token = typeof request.token === "string" ? request.token : "";
    if (!preparedRestores.has(token) || request.confirmed !== true) {
      return error("token_invalid", "The restore confirmation is invalid.");
    }
    preparedRestores.delete(token);
    // A simulated restore reports a completed, writable restore without touching the
    // seeded demo data the client is looking at.
    return {
      kind: "restored" as const,
      restore_certainty: "restored" as const,
      write_admission: "allowed" as const,
      cleanup_warning: false,
    };
  },
};
