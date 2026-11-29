// Licence gate: the demo is always licensed, so the activation screen never blocks
// a client walkthrough. `license_status_command` is the first call the app makes.
import { LICENSE_STATUS } from "../../../vendor/velay/commands/license.ts";

export const licenseRoutes = {
  license_status_command: () => ({ kind: "status", code: LICENSE_STATUS.ACTIVE }),
  license_installation_code_command: () => ({ kind: "code", code: "a".repeat(64) }),
  choose_license_file_command: () => ({ kind: "selected" }),
  import_license_command: () => ({ kind: "imported", status: LICENSE_STATUS.ACTIVE }),
};
