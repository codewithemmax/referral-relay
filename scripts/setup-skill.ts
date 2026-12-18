// Fetches the challenge repo (cognizant-ai-labs/agentic-web) at the commit in
// agentic-web.lock into vendor/agentic-web. The skill's runtime, templates and scripts,
// and conformance/check_site.mjs, are used from there unchanged. vendor/ is not committed.
//
//   bun run setup

import { mkdir } from "node:fs/promises";
import { VENDOR, pinnedCommit, run } from "./lib.ts";

const sha = await pinnedCommit();
const head = Bun.spawnSync(["git", "-C", VENDOR, "rev-parse", "HEAD"]);
if (head.exitCode === 0 && head.stdout.toString().trim() === sha) {
  console.log(`vendor/agentic-web is already at ${sha}.`);
  process.exit(0);
}
await mkdir(VENDOR, { recursive: true });
// Start from a clean remote, quietly: a fresh folder has none yet.
Bun.spawnSync(["git", "-C", VENDOR, "init", "-q"]);
Bun.spawnSync(["git", "-C", VENDOR, "remote", "remove", "origin"], { stderr: "ignore" });
const steps = [
  ["git", "-C", VENDOR, "remote", "add", "origin", "https://github.com/cognizant-ai-labs/agentic-web.git"],
  ["git", "-C", VENDOR, "fetch", "-q", "--depth", "1", "origin", sha],
  ["git", "-C", VENDOR, "checkout", "-q", "--force", "FETCH_HEAD"],
];
for (const step of steps) {
  const code = run(step);
  if (code !== 0) process.exit(code);
}
console.log(`vendor/agentic-web is at ${sha}.`);
