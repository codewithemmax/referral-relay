// The files the repo-wide tests look at: everything we write under sites/ and shared/,
// but not the skill's runtime/ (copied unchanged, checked by scripts/skill-checks.ts),
// fonts, or the two bridge files the skill's build writes.
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";

export const ROOT = join(import.meta.dir, "..");
const SKIP = [/(^|\/)runtime\//, /(^|\/)fonts\//, /(^|\/)bridge\/action-bridge\.html$/, /(^|\/)bridge\/agent-manifest\.json$/, /\.network\.json$/];

export async function ourFiles(exts: RegExp): Promise<string[]> {
  const out: string[] = [];
  for (const top of ["sites", "shared"]) {
    for (const e of await readdir(join(ROOT, top), { withFileTypes: true, recursive: true })) {
      if (!e.isFile()) continue;
      const rel = relative(ROOT, join(e.parentPath, e.name)).split("\\").join("/");
      if (exts.test(rel) && !SKIP.some((r) => r.test(rel))) out.push(rel);
    }
  }
  return out.sort();
}
