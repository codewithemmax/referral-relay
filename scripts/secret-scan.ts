// Fails when a committed (or about to be committed) file holds an API key, using the
// challenge's own key patterns (conformance/secret_scan.mjs, the scan judges run on the
// public agent files), here over every file in the repo. It also refuses files that
// usually hold secrets, such as .env and Cloudflare's .dev.vars.
//
//   bun run check   (or: bun scripts/secret-scan.ts)

import { join } from "node:path";
import { ROOT, VENDOR, requireVendor } from "./lib.ts";

await requireVendor();
const { SecretScan } = await import(join(VENDOR, "conformance", "secret_scan.mjs"));

const list = (args: string[]) =>
  Bun.spawnSync(["git", "ls-files", "-z", ...args], { cwd: ROOT }).stdout.toString().split("\0").filter(Boolean);
const files = [...new Set([...list([]), ...list(["--others", "--exclude-standard"])])];

const SECRET_FILES = /(^|\/)(\.env(\..*)?|\.dev\.vars|.*\.pem|.*\.key|id_rsa.*|credentials\.json)$/i;
const BINARY = /\.(woff2?|ttf|otf|png|jpe?g|gif|ico|webp|pdf)$/i;

let problems = 0;
for (const file of files) {
  if (SECRET_FILES.test(file) && !file.endsWith(".env.example")) {
    console.error(`ERROR: ${file} looks like a secrets file. Keep it out of git (see .gitignore).`);
    problems++;
    continue;
  }
  if (BINARY.test(file)) continue;
  const f = Bun.file(join(ROOT, file));
  if (!(await f.exists())) continue; // deleted in the working tree
  const found = SecretScan.scan(await f.text(), undefined);
  for (const key of found) {
    console.error(`ERROR: ${file}: a ${key.name} ${key.noun} (${key.masked}). Revoke it, then remove it.`);
    problems++;
  }
}
if (problems) process.exit(1);
console.log(`OK: no keys or secrets files in ${files.length} files.`);
