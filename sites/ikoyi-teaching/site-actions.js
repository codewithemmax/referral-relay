// Registers this hospital's page operations with the agent runtime. agent-manifest.json
// loads this module through "actions.module". The operations are the hospitals' shared
// code, copied into shared/hospital/ by scripts/sync-shared.ts.
export { registerActions } from "./shared/hospital/site-actions.js";
