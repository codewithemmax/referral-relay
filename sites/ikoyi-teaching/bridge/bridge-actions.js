// The actions this hospital shares with other agent sites through its action bridge: the
// bed board, and holding a bed in this site's own window. The code is the hospitals'
// shared code, copied into shared/hospital/ by scripts/sync-shared.ts. The build names
// this file in bridge/agent-manifest.json.
export { registerActions } from "../shared/hospital/bridge-actions.js";
