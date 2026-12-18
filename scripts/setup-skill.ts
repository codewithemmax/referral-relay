// Fetches the challenge repo (cognizant-ai-labs/agentic-web) at the commit in
// agentic-web.lock into vendor/agentic-web. The skill's runtime, templates and scripts,
// and conformance/check_site.mjs, are used from there unchanged. vendor/ is not committed.
//
//   bun run setup

import { mkdir } from "node:fs/promises";
import { VENDOR, pinnedCommit, run } from "./lib.ts";

/**
 * Keep the skill's files byte for byte as published, with LF line endings, on every
 * system. On Windows, git's usual core.autocrlf would turn them into CRLF, and the skill
 * checks compare each site's runtime/ with this copy byte for byte.
 *
 * :return: True when the setting was not there before, so files may need rewriting.
 */
function keepLineEndings(): boolean {
  const before = Bun.spawnSync(["git", "-C", VENDOR, "config", "--local", "core.autocrlf"]).stdout.toString().trim();
  Bun.spawnSync(["git", "-C", VENDOR, "config", "--local", "core.autocrlf", "false"]);
  Bun.spawnSync(["git", "-C", VENDOR, "config", "--local", "core.eol", "lf"]);
  return before !== "false";
}

const sha = await pinnedCommit();
const head = Bun.spawnSync(["git", "-C", VENDOR, "rev-parse", "HEAD"]);
if (head.exitCode === 0 && head.stdout.toString().trim() === sha) {
  if (keepLineEndings()) {
    // An earlier checkout may have CRLF files: write them all again from git.
    for (const step of [["git", "-C", VENDOR, "rm", "-r", "-q", "--cached", "."], ["git", "-C", VENDOR, "reset", "-q", "--hard", sha]]) {
      const code = run(step);
      if (code !== 0) process.exit(code);
    }
    console.log(`vendor/agentic-web is at ${sha}, with its files rewritten with LF line endings.`);
  } else {
    console.log(`vendor/agentic-web is already at ${sha}.`);
  }
  process.exit(0);
}
await mkdir(VENDOR, { recursive: true });
// Start from a clean remote, quietly: a fresh folder has none yet.
Bun.spawnSync(["git", "-C", VENDOR, "init", "-q"]);
keepLineEndings();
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
