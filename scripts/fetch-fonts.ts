// Downloads the fonts in sites.config.ts from @fontsource on the npm registry into
// shared/fonts/<package>/, with each family's OFL licence. Run once; the files are
// committed, so visitors never load a font from a third party.
//
//   bun scripts/fetch-fonts.ts

import { mkdir, mkdtemp, rm, copyFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FONTS, FONT_SUBSETS } from "../sites.config.ts";

const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "shared", "fonts");

async function fetchPackage(pkg: string): Promise<{ dir: string; version: string }> {
  const meta = await (await fetch(`https://registry.npmjs.org/@fontsource/${pkg}/latest`)).json();
  const tgz = await (await fetch(meta.dist.tarball)).arrayBuffer();
  const dir = await mkdtemp(join(tmpdir(), `font-${pkg}-`));
  const file = join(dir, "pkg.tgz");
  await Bun.write(file, tgz);
  const tar = Bun.spawnSync(["tar", "-xzf", file, "-C", dir]);
  if (tar.exitCode !== 0) throw new Error(`tar failed for ${pkg}: ${tar.stderr}`);
  return { dir: join(dir, "package"), version: meta.version };
}

for (const font of Object.values(FONTS)) {
  const { dir, version } = await fetchPackage(font.pkg);
  const dest = join(OUT, font.pkg);
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  const available = new Set(await readdir(join(dir, "files")));
  const faces: string[] = [];
  for (const weight of font.weights) {
    for (const subset of FONT_SUBSETS) {
      const name = `${font.pkg}-${subset}-${weight}-normal.woff2`;
      if (!available.has(name)) throw new Error(`missing ${name} in @fontsource/${font.pkg}@${version}`);
      await copyFile(join(dir, "files", name), join(dest, name));
      faces.push(name);
    }
  }
  const licence = ["LICENSE", "LICENSE.md", "OFL.txt"].find((n) => Bun.file(join(dir, n)).size > 0);
  if (!licence) throw new Error(`no licence file in @fontsource/${font.pkg}`);
  await copyFile(join(dir, licence), join(dest, "OFL.txt"));
  await Bun.write(join(dest, "SOURCE.txt"), `@fontsource/${font.pkg}@${version} (npm), files/*.woff2, SIL Open Font License 1.1.\n`);
  console.log(`${font.family}: ${faces.length} files from @fontsource/${font.pkg}@${version}`);
  await rm(join(dir, ".."), { recursive: true, force: true });
}
