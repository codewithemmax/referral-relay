// The brief's colour rules: no green, teal or purple in any site; no gradients, no glass
// blur. Used by tests/colours.test.ts.

export type Rgb = [number, number, number];

/** Hue (0-360), saturation and lightness (0-1) of an sRGB colour. */
export function hsl([r, g, b]: Rgb): { h: number; s: number; l: number } {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s, l };
}

/**
 * Why a colour breaks the rule, or null when it is allowed. Greys and near-greys pass
 * (a slight cast is not a colour a visitor reads as green or purple). Green and teal run
 * from yellow-green to cyan (75-200 degrees); purple from violet to magenta (250-335).
 * Cobalt (227) and slate (209) sit in the blues between them.
 */
export function forbiddenHue(rgb: Rgb): string | null {
  const { h, s, l } = hsl(rgb);
  if (s < 0.12 || l < 0.06 || l > 0.97) return null;
  if (h >= 75 && h < 165) return "green";
  if (h >= 165 && h <= 200) return "teal";
  if (h >= 250 && h <= 335) return "purple";
  return null;
}

/** Every colour literal in CSS-like text, with its RGB value. */
export function colourLiterals(text: string): { literal: string; rgb: Rgb }[] {
  const out: { literal: string; rgb: Rgb }[] = [];
  for (const m of text.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g)) {
    let hex = m[1];
    if (hex.length <= 4) hex = [...hex.slice(0, 3)].map((c) => c + c).join("");
    hex = hex.slice(0, 6);
    out.push({ literal: m[0], rgb: [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb });
  }
  for (const m of text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)) {
    out.push({ literal: m[0], rgb: [Number(m[1]), Number(m[2]), Number(m[3])] });
  }
  for (const m of text.matchAll(/hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/g)) {
    const [h, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100];
    const k = (n: number) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
    out.push({ literal: m[0], rgb: [f(0), f(8), f(4)] });
  }
  return out;
}

/** CSS colour keywords in the forbidden families. */
export const FORBIDDEN_NAMES = /(?<![\w-])(green|lime|limegreen|lawngreen|chartreuse|olive|olivedrab|forestgreen|seagreen|mediumseagreen|springgreen|darkgreen|darkolivegreen|yellowgreen|greenyellow|palegreen|lightgreen|teal|darkcyan|cyan|aqua|aquamarine|turquoise|mediumturquoise|darkturquoise|lightseagreen|cadetblue|purple|violet|indigo|magenta|fuchsia|orchid|plum|mediumpurple|rebeccapurple|blueviolet|darkviolet|darkorchid|mediumorchid|darkmagenta|thistle|lavender)(?![\w-])/gi;
