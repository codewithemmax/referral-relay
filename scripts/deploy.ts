// Deploys the six sites to their Cloudflare Pages projects with Cloudflare's wrangler.
//
//   bun run deploy               build the live network, deploy all six, rebuild for local
//   bun run deploy ikoyi-teaching   deploy only the sites named (by id)
//   bun run deploy --dry-run     stage the files and show what would go, deploying nothing
//
// Wrangler needs a Cloudflare login: `bunx wrangler@4 login` once on your computer, or a
// CLOUDFLARE_API_TOKEN with "Cloudflare Pages: Edit" in the environment. The token is
// read by wrangler from the environment only; nothing here prints or writes it.
//
// Each site is copied to a staging folder first, without its tests, so only the pages,
// the agent files, the runtime and (for the clinic) its Functions are uploaded. The
// clinic's network is built with the partners' pages.dev URLs for the upload and built
// again for this computer afterwards, so the repo stays as it was.

import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { SITES, liveOrigin } from "../sites.config.ts";
import { ROOT, run } from "./lib.ts";

// "bun x" is bunx through the bun binary itself, so it starts the same way on Windows.
const WRANGLER = [process.execPath, "x", "wrangler@4"];
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const chosen = args.filter((a) => !a.startsWith("--"));
const unknown = chosen.filter((id) => !SITES.some((s) => s.id === id));
if (unknown.length) {
  console.error(`ERROR: no site called ${unknown.join(", ")}. Sites: ${SITES.map((s) => s.id).join(", ")}.`);
  process.exit(1);
}
const sites = chosen.length ? SITES.filter((s) => chosen.includes(s.id)) : SITES;

/** Files and folders that stay out of the upload. */
const LEAVE_OUT = new Set(["tests", "functions", ".wrangler", "node_modules", ".dev.vars", ".DS_Store"]);

/**
 * Copy a site to its staging folder: public/ for the static files and, when the site has
 * them, functions/ beside it, where wrangler looks for Pages Functions.
 */
async function stage(id: string, to: string): Promise<boolean> {
  const from = join(ROOT, "sites", id);
  await rm(to, { recursive: true, force: true });
  await mkdir(join(to, "public"), { recursive: true });
  for (const entry of await readdir(from)) {
    if (!LEAVE_OUT.has(entry)) {
      await cp(join(from, entry), join(to, "public", entry), { recursive: true });
    }
  }
  const functions = join(from, "functions");
  const hasFunctions = await Bun.file(join(functions, "api", "demo", "v1", "chat", "completions.js")).exists();
  if (hasFunctions) {
    await cp(functions, join(to, "functions"), { recursive: true });
  }
  return hasFunctions;
}

/** Make the Pages project if it is not there yet. Wrangler says so when it exists. */
function ensureProject(project: string): void {
  const p = Bun.spawnSync([...WRANGLER, "pages", "project", "create", project, "--production-branch", "main"], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  const out = `${p.stdout}${p.stderr}`;
  if (p.exitCode === 0) {
    console.log(`Created the Pages project ${project}.`);
  } else if (/already exists|8000002/i.test(out)) {
    console.log(`The Pages project ${project} exists.`);
  } else {
    console.error(out.trim());
    throw new Error(`Could not create the Pages project ${project}.`);
  }
}

/**
 * Stop when Cloudflare gave the project another address, as it does when the name is
 * taken on pages.dev: every partner URL in this repo assumes <project>.pages.dev.
 */
function checkAddress(project: string): void {
  const p = Bun.spawnSync([...WRANGLER, "pages", "project", "list"], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  const line = p.stdout.toString().split("\n").find((l) => l.includes(` ${project} `) || l.includes(`│ ${project}`)) || "";
  const want = `${project}.pages.dev`;
  const got = line.match(new RegExp(`${project}[a-z0-9-]*\\.pages\\.dev`))?.[0] || "";
  if (got && got !== want) {
    throw new Error(`Cloudflare gave ${project} the address ${got}, not ${want}. Choose another pagesProject in sites.config.ts.`);
  }
}

const needsClinic = sites.some((s) => s.role === "clinic");
const stageRoot = join(ROOT, ".wrangler", "stage");
let failed = 0;

if (needsClinic && run(["bun", "scripts/clinic-network.ts", "--live"]) !== 0) {
  console.error("ERROR: the clinic's live network did not build.");
  process.exit(1);
}
try {
  for (const site of sites) {
    const dir = join(stageRoot, site.id);
    const hasFunctions = await stage(site.id, dir);
    const url = liveOrigin(site);
    console.log(`\n${site.name}: ${url}${hasFunctions ? " (with demo mode's Function)" : ""}`);
    if (dryRun) {
      console.log(`  staged in ${dir}`);
      continue;
    }
    try {
      ensureProject(site.pagesProject);
      checkAddress(site.pagesProject);
      const code = run([...WRANGLER, "pages", "deploy", "public", "--project-name", site.pagesProject, "--branch", "main", "--commit-dirty=true"], dir);
      if (code !== 0) {
        throw new Error(`wrangler stopped with ${code}`);
      }
    } catch (error) {
      failed += 1;
      console.error(`ERROR: ${site.name} was not deployed: ${(error as Error).message}`);
    }
  }
} finally {
  // Put the clinic's network back to this computer's URLs, whatever happened.
  if (needsClinic) {
    run(["bun", "scripts/clinic-network.ts"]);
  }
}

if (dryRun) {
  console.log("\nDry run: nothing was deployed.");
} else if (failed) {
  console.error(`\n${failed} site(s) failed. Fix the error above and run \`bun run deploy <site id>\` for those.`);
  process.exit(1);
} else {
  console.log("\nAll sites deployed. Check them with:\n  node vendor/agentic-web/conformance/check_site.mjs https://referral-relay.pages.dev/");
}
