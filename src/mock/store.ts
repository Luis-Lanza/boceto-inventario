// Shared demo state, lazily seeded once per page load.
import { createSeedState } from "./seed.ts";
import type { DemoState } from "./state.ts";

let current: DemoState | null = null;

export function state(): DemoState {
  current ??= createSeedState();
  return current;
}

/** Restarts the walkthrough with a fresh demo world (used by the smoke harness). */
export function resetDemoState(now?: Date): DemoState {
  current = createSeedState(now);
  return current;
}

export * from "./state.ts";
