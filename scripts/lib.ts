// Helpers the scripts share.
import { join } from "node:path";

export const ROOT = join(import.meta.dir, "..");
export const VENDOR = join(ROOT, "vendor", "agentic-web");
export const SKILL = join(VENDOR, "skills", "agentify-website");

/** The agentic-web commit this repo builds against (agentic-web.lock). */
export async function pinnedCommit(): Promise<string> {
  return (await Bun.file(join(ROOT, "agentic-web.lock")).text()).trim();
}

/** Run a command, streaming its output. Returns the exit code. */
export function run(cmd: string[], cwd = ROOT): number {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "inherit", stderr: "inherit" });
  return p.exitCode ?? 1;
}

/** Stop with a clear message when the pinned agentic-web copy is missing. */
export async function requireVendor(): Promise<void> {
  if (!(await Bun.file(join(SKILL, "SKILL.md")).exists())) {
    console.error("ERROR: vendor/agentic-web is missing. Run `bun run setup` first.");
    process.exit(1);
  }
}

/** Stop unless `node` is version 22 or newer: the challenge's scripts need it. */
export function requireNode22(): void {
  const p = Bun.spawnSync(["node", "--version"]);
  const version = p.exitCode === 0 ? p.stdout.toString().trim() : "";
  const major = Number(version.replace(/^v/, "").split(".")[0]);
  if (!(major >= 22)) {
    console.error(`ERROR: the challenge's scripts need Node.js 22 or newer (found ${version || "no node"}).`);
    process.exit(1);
  }
}
