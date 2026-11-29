// Route table for the mock transport: command name -> handler.
//
// Handlers answer in the exact envelope shapes the vendored decoders in
// vendor/velay/commands/*.ts validate, including their error envelopes. A
// command missing from the table throws loudly so demo work never silently
// renders an empty screen.
import { backupRoutes } from "./routes/backup.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { dashboardRoutes } from "./routes/dashboard.ts";
import { historyRoutes } from "./routes/history.ts";
import { inventoryRoutes } from "./routes/inventory.ts";
import { licenseRoutes } from "./routes/license.ts";
import { onboardingRoutes } from "./routes/onboarding.ts";
import { productRoutes } from "./routes/products.ts";
import { reportRoutes } from "./routes/reports.ts";
import { salesRoutes } from "./routes/sales.ts";

export type CommandPayload = Record<string, unknown>;
export type CommandHandler = (payload: CommandPayload) => unknown | Promise<unknown>;

const routes: Record<string, CommandHandler> = {
  ...licenseRoutes,
  ...dashboardRoutes,
  ...salesRoutes,
  ...historyRoutes,
  ...inventoryRoutes,
  ...productRoutes,
  ...catalogRoutes,
  ...onboardingRoutes,
  ...reportRoutes,
  ...backupRoutes,
};

export async function invoke<T>(command: string, payload: CommandPayload = {}): Promise<T> {
  const handler = routes[command];
  if (!handler) {
    const message = `demo: command "${command}" has no mock route yet`;
    console.error(message, payload);
    throw new Error(message);
  }
  return (await handler(payload)) as T;
}

export function routedCommands(): string[] {
  return Object.keys(routes).sort();
}
