// Serves all six sites on this machine with the skill's server (Node.js 22+), which sends
// the CORS header on the public agent files. Each site gets its own origin, as in
// production. Ctrl+C stops them all.
//
//   bun run dev                       all six sites
//   bun run dev referral-relay ikoyi-teaching

import { join } from "node:path";
import { SITES, devOrigin } from "../sites.config.ts";
import { ROOT, SKILL, requireNode22, requireVendor } from "./lib.ts";

await requireVendor();
requireNode22();
const only = process.argv.slice(2);
const chosen = only.length ? SITES.filter((s) => only.includes(s.id)) : SITES;
if (only.length && chosen.length !== only.length) {
  console.error(`Unknown site. Use: ${SITES.map((s) => s.id).join(", ")}`);
  process.exit(1);
}
const procs = chosen.map((site) => {
  const proc = Bun.spawn(
    ["node", join(SKILL, "scripts", "serve_site.mjs"), join(ROOT, "sites", site.id), "--host", site.dev.host, "--port", String(site.dev.port)],
    { stdout: "ignore", stderr: "inherit" },
  );
  console.log(`${site.name.padEnd(28)} ${devOrigin(site)}/`);
  return proc;
});
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await Promise.all(procs.map((p) => p.exited));
