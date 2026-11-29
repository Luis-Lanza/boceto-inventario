import { defineConfig } from "vite";

// The vendored frontend has no Tauri dependency left: scripts/sync-velay.mjs rewrites
// its `@tauri-apps/api/core` imports to src/mock/core.ts while copying, so what runs
// in the browser is the same module graph the demo tests exercise under tsx.
export default defineConfig({
  server: { host: "127.0.0.1", port: 5174, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
