// Browser replacement for `@tauri-apps/api/core`.
//
// Vite aliases the specifier here (vite.config.ts), so every vendored
// `invoke("some_command", { request })` call lands in the demo store instead of
// Tauri IPC. The route table lives in registry.ts; nothing else in the vendored
// frontend knows this module exists.
export { invoke } from "./registry.ts";
