// The challenge skill's own checks, for every site that has a network yet:
//
//   1. runtime/ is a byte-for-byte copy of the skill's runtime (the skill forbids edits);
//   2. node build_network.mjs <site>/<network>.hocon --manifest <site>/agent-manifest.json --check
//   3. node --test "<site>/tests/*.test.mjs"
//
// Steps 2 and 3 need Node.js 22+, as the skill says. Run with `bun run check`.

import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { SITES } from "../sites.config.ts";
import { ROOT, SKILL, requireNode22, requireVendor, run } from "./lib.ts";

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (e.isFile()) out.push(relative(dir, join(e.parentPath, e.name)).split("\\").join("/"));
  }
  return out.sort();
}

/** Differences between a site's runtime/ and the skill's, as readable lines. */
async function runtimeDiff(siteDir: string): Promise<string[]> {
  const ours = join(siteDir, "runtime");
  const theirs = join(SKILL, "runtime");
  const a = await filesUnder(ours);
  const b = await filesUnder(theirs);
  const problems: string[] = [];
  for (const f of b) if (!a.includes(f)) problems.push(`missing runtime/${f}`);
  for (const f of a) {
    if (!b.includes(f)) { problems.push(`extra runtime/${f}`); continue; }
    const x = Buffer.from(await Bun.file(join(ours, f)).arrayBuffer());
    const y = Buffer.from(await Bun.file(join(theirs, f)).arrayBuffer());
    if (!x.equals(y)) problems.push(`changed runtime/${f}`);
  }
  return problems;
}

await requireVendor();
requireNode22();
let failed = false;
let checked = 0;
for (const site of SITES) {
  const dir = join(ROOT, "sites", site.id);
  const hocon = join(dir, `${site.network}.hocon`);
  if (!(await Bun.file(hocon).exists())) {
    console.log(`${site.id}: no ${site.network}.hocon yet, skipped.`);
    continue;
  }
  checked++;
  console.log(`\n== ${site.id}`);
  const diff = await runtimeDiff(dir);
  for (const d of diff) console.error(`ERROR: ${site.id}: ${d} (copy the skill's runtime/ unchanged)`);
  failed ||= diff.length > 0;
  failed ||= run(["node", join(SKILL, "scripts", "build_network.mjs"), hocon, "--manifest", join(dir, "agent-manifest.json"), "--check"]) !== 0;
  if (await Bun.file(join(dir, "tests", "agentified.test.mjs")).exists()) {
    failed ||= run(["node", "--test", `sites/${site.id}/tests/*.test.mjs`]) !== 0;
  }
}
console.log(`\nSkill checks: ${checked} site(s) with a network, ${failed ? "FAILED" : "all passed"}.`);
process.exit(failed ? 1 : 0);
