import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { FORBIDDEN_NAMES, colourLiterals, forbiddenHue } from "./colour-rules.ts";
import { ROOT, ourFiles } from "./scan.ts";

describe("the colour rule itself", () => {
  test("rejects green, teal and purple", () => {
    for (const hex of ["#2E7D32", "#4CAF50", "#008080", "#00A3A3", "#6A1B9A", "#8E24AA", "#9C27B0"]) {
      const [{ rgb }] = colourLiterals(hex);
      expect(forbiddenHue(rgb)).not.toBeNull();
    }
  });
  test("allows the design's colours", () => {
    const allowed = ["#1A1612", "#EEE8DA", "#FBF8F1", "#D8CEB6", "#2142B5", "#F2B80F", "#16130F", "#C2361D",
      "#7D97F0", "#B9C7F3", "#1E3768", "#2F4A63", "#A4511E", "#9E1B24", "#8A5A00", "#FFFFFF", "#8C806A"];
    for (const hex of allowed) {
      const [{ rgb }] = colourLiterals(hex);
      expect(forbiddenHue(rgb), hex).toBeNull();
    }
  });
  test("reads rgb() and hsl()", () => {
    expect(forbiddenHue(colourLiterals("rgb(0, 128, 0)")[0].rgb)).toBe("green");
    expect(forbiddenHue(colourLiterals("hsl(280 60% 40%)")[0].rgb)).toBe("purple");
  });
});

const TEXT = /\.(css|html|m?js|ts|svg|json)$/;

describe("every site", async () => {
  const files = await ourFiles(TEXT);
  test("has files to check", () => expect(files.length).toBeGreaterThan(0));
  for (const file of files) {
    test(`${file}: no green, teal or purple; no gradients or glass blur; no emoji`, async () => {
      const text = await Bun.file(join(ROOT, file)).text();
      const bad = colourLiterals(text).filter((c) => forbiddenHue(c.rgb)).map((c) => `${c.literal} (${forbiddenHue(c.rgb)})`);
      if (/\.(css|html|svg)$/.test(file)) {
        // Colour words count only outside comments and visible text: in properties and attributes.
        const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/>[^<]*</g, "><");
        bad.push(...[...code.matchAll(FORBIDDEN_NAMES)].map((m) => `"${m[0]}"`));
      }
      expect(bad, `${file}`).toEqual([]);
      expect(text, `${file} uses a gradient`).not.toMatch(/gradient\s*\(/i);
      expect(text, `${file} uses glass blur`).not.toMatch(/backdrop-filter/i);
      if (/\.(html|m?js)$/.test(file)) expect(text, `${file} has an emoji`).not.toMatch(/\p{Extended_Pictographic}/u);
    });
  }
});
