import { afterEach } from "node:test";
import { JSDOM } from "jsdom";

// jsdom globals for mounting the vendored React frontend under node --test.
// Mirrors how Velay mounts its own screens, minus the Tauri IPC mocks: the demo
// talks to src/mock/core.ts directly.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });

Object.defineProperties(globalThis, {
  window: { configurable: true, value: dom.window },
  document: { configurable: true, value: dom.window.document },
  navigator: { configurable: true, value: dom.window.navigator },
  HTMLElement: { configurable: true, value: dom.window.HTMLElement },
  Element: { configurable: true, value: dom.window.Element },
  Node: { configurable: true, value: dom.window.Node },
  Event: { configurable: true, value: dom.window.Event },
  MouseEvent: { configurable: true, value: dom.window.MouseEvent },
  KeyboardEvent: { configurable: true, value: dom.window.KeyboardEvent },
  MutationObserver: { configurable: true, value: dom.window.MutationObserver },
  getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
  IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true, writable: true },
});

const { cleanup } = await import("@testing-library/react");

afterEach(() => {
  cleanup();
});
