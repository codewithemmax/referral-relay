// Builds the clinic's agent network for this computer or for the deployed sites.
//
//   bun run network          partners on localhost, demo router on 127.0.0.1:8090
//   bun run network --live   partners on pages.dev, demo router on the clinic's own site
//
// It rewrites the partner URLs in sites/referral-relay/referral_relay.hocon and the
// manifest's allowed_peers and llm_router, then runs the skill's build_network.mjs
// (Node.js 22+), which writes referral_relay.network.json and the discovery files.

import { join } from "node:path";
import { SITES, devOrigin } from "../sites.config.ts";
import { ROOT, SKILL, requireNode22, requireVendor } from "./lib.ts";

await requireVendor();
requireNode22();
const live = process.argv.includes("--live");
const clinic = SITES.find((s) => s.role === "clinic")!;
const partners = SITES.filter((s) => s.role !== "clinic");
const liveOrigin = (s: (typeof SITES)[number]) => `https://${s.pagesProject}.pages.dev`;
const dir = join(ROOT, "sites", clinic.id);

/** Every partner's network URL on this computer and once deployed. */
const urls = partners.map((s) => ({ dev: `${devOrigin(s)}/${s.network}`, live: `${liveOrigin(s)}/${s.network}`, devOrigin: devOrigin(s), liveOrigin: liveOrigin(s) }));
export const DEMO_ROUTER = { dev: "http://127.0.0.1:8090/v1", live: `${liveOrigin(clinic)}/api/demo/v1` };

const hoconPath = join(dir, `${clinic.network}.hocon`);
let hocon = await Bun.file(hoconPath).text();
for (const u of urls) {
  hocon = hocon.replaceAll(live ? u.dev : u.live, live ? u.live : u.dev);
}
await Bun.write(hoconPath, hocon);

const manifestPath = join(dir, "agent-manifest.json");
const manifest = await Bun.file(manifestPath).json();
manifest.allowed_peers = urls.map((u) => (live ? u.liveOrigin : u.devOrigin));
manifest.llm_router.base_url = live ? DEMO_ROUTER.live : DEMO_ROUTER.dev;
await Bun.write(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const proc = Bun.spawn(["node", join(SKILL, "scripts", "build_network.mjs"), hoconPath, "--manifest", manifestPath, ...process.argv.slice(2).filter((a) => a === "--check")], { stdout: "inherit", stderr: "inherit" });
const code = await proc.exited;
console.log(`\nClinic network built for ${live ? "the pages.dev sites" : "this computer"}.`);
process.exit(code);
