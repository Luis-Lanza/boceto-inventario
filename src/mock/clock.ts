/** Demo clock: one place to fake time if a walkthrough ever needs a fixed date. */
export function nowIso(): string {
  return new Date().toISOString();
}
