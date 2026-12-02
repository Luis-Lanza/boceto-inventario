import { createElement } from "react";
import { createRoot } from "react-dom/client";

// The vendored Velay frontend is the product's own entry point minus Tauri.
// Its screens reach native code only through vendor/velay/commands/*.ts, which
// resolve to src/mock/core.ts (see scripts/sync-velay.mjs).
import { App } from "../vendor/velay/ui/app.ts";
import "../vendor/velay/ui/styles.css";
// Demo-owned overrides, loaded after the product stylesheet so they win.
import "./demo.css";
import { mountDemoBadge } from "./demo-badge.ts";

const root = document.querySelector<HTMLDivElement>("#root");
if (root) createRoot(root).render(createElement(App));
mountDemoBadge();
