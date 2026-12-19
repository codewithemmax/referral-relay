import { expect, test } from "bun:test";
import { join } from "node:path";
import { FONTS, FONT_SUBSETS, SITES } from "../sites.config.ts";
import { hasChar, hasFeature, woff2Tables } from "./woff2.ts";

const ROOT = join(import.meta.dir, "..");
const read = async (path: string) => woff2Tables(new Uint8Array(await Bun.file(join(ROOT, path)).arrayBuffer()));

// Every font a site lists is self-hosted: each weight in both subsets, with its OFL licence.
for (const [key, font] of Object.entries(FONTS)) {
  if (!SITES.some((s) => s.fonts.includes(key))) continue;
  test(`${font.family}: every weight in latin and latin-ext, with its licence`, async () => {
    for (const weight of font.weights) {
      for (const subset of FONT_SUBSETS) {
        const file = Bun.file(join(ROOT, "shared/fonts", font.pkg, `${font.pkg}-${subset}-${weight}-normal.woff2`));
        expect(await file.exists(), `${font.pkg} ${subset} ${weight}`).toBe(true);
      }
    }
    expect((await Bun.file(join(ROOT, "shared/fonts", font.pkg, "OFL.txt")).text())).toContain("SIL Open Font License");
  });
}

// The clinic shows naira amounts and ticking timers: both its fonts carry ₦ in their own
// files, and the number font has tabular figures, so digits keep their width.
const clinic = SITES.find((s) => s.role === "clinic")!;
for (const key of ["plus-jakarta-sans", "space-grotesk"]) {
  const font = FONTS[key];
  test(`${font.family}: ₦ in its own file, tabular figures`, async () => {
    expect(clinic.fonts).toContain(key);
    for (const weight of font.weights) {
      const ext = await read(`shared/fonts/${font.pkg}/${font.pkg}-latin-ext-${weight}-normal.woff2`);
      const latin = await read(`shared/fonts/${font.pkg}/${font.pkg}-latin-${weight}-normal.woff2`);
      expect(hasChar(ext, 0x20a6), `₦ in ${font.pkg} ${weight}`).toBe(true);
      expect(hasChar(latin, 0x30), `digits in ${font.pkg} ${weight}`).toBe(true);
      expect(hasFeature(latin, "tnum"), `tnum in ${font.pkg} ${weight}`).toBe(true);
    }
  });
}

test("the clinic no longer ships Overpass, only Overpass Mono for quoted text", () => {
  expect(clinic.fonts).not.toContain("overpass");
  expect(clinic.fonts).toContain("overpass-mono");
});
