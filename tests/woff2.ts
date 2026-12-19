// Parses just enough of a WOFF2 file for tests/fonts.test.ts.
// Reads a WOFF2 font file just far enough to answer two questions: does it map a given
// character to a glyph (its cmap), and does it offer an OpenType feature (its GSUB), such
// as "tnum" for tabular figures. node:zlib's Brotli decompresses the table data.
import { brotliDecompressSync } from "node:zlib";

const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill"];

/** The font's tables, by tag, decompressed. Transformed tables (glyf, loca) are left out. */
export function woff2Tables(bytes: Uint8Array): Map<string, DataView> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x774f4632) throw new Error("not a WOFF2 file");
  const count = view.getUint16(12);
  const compressedSize = view.getUint32(20);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i += 1) {
      const byte = view.getUint8(at++);
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error("bad UIntBase128");
  };
  const dir: { tag: string; length: number; transformed: boolean }[] = [];
  for (let i = 0; i < count; i += 1) {
    const flags = view.getUint8(at++);
    let tag = KNOWN[flags & 0x3f];
    if ((flags & 0x3f) === 63) {
      tag = String.fromCharCode(...bytes.subarray(at, at + 4));
      at += 4;
    }
    const version = (flags >> 6) & 3;
    const original = base128();
    const nullTransform = tag === "glyf" || tag === "loca" ? version === 3 : version === 0;
    const length = nullTransform ? original : base128();
    dir.push({ tag, length, transformed: !nullTransform });
  }
  const data = brotliDecompressSync(bytes.subarray(at, at + compressedSize));
  const tables = new Map<string, DataView>();
  let offset = 0;
  for (const entry of dir) {
    if (!entry.transformed) tables.set(entry.tag, new DataView(data.buffer, data.byteOffset + offset, entry.length));
    offset += entry.length;
  }
  return tables;
}

/** Whether the font maps the character to a real glyph. */
export function hasChar(tables: Map<string, DataView>, code: number): boolean {
  const cmap = tables.get("cmap");
  if (!cmap) return false;
  const records = cmap.getUint16(2);
  for (let i = 0; i < records; i += 1) {
    const sub = new DataView(cmap.buffer, cmap.byteOffset + cmap.getUint32(4 + i * 8 + 4));
    const format = sub.getUint16(0);
    if (format === 12) {
      const groups = sub.getUint32(12);
      for (let g = 0; g < groups; g += 1) {
        const start = sub.getUint32(16 + g * 12), end = sub.getUint32(20 + g * 12), glyph = sub.getUint32(24 + g * 12);
        if (code >= start && code <= end && glyph + (code - start) !== 0) return true;
      }
    } else if (format === 4) {
      const segments = sub.getUint16(6) / 2;
      const ends = 14, starts = ends + segments * 2 + 2, deltas = starts + segments * 2, ranges = deltas + segments * 2;
      for (let s = 0; s < segments; s += 1) {
        const end = sub.getUint16(ends + s * 2), start = sub.getUint16(starts + s * 2);
        if (code < start || code > end) continue;
        const delta = sub.getInt16(deltas + s * 2), range = sub.getUint16(ranges + s * 2);
        let glyph = 0;
        if (range === 0) glyph = (code + delta) & 0xffff;
        else {
          const raw = sub.getUint16(ranges + s * 2 + range + (code - start) * 2);
          glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
        }
        if (glyph !== 0) return true;
      }
    }
  }
  return false;
}

/** Whether the font's GSUB lists the feature, such as "tnum". */
export function hasFeature(tables: Map<string, DataView>, feature: string): boolean {
  const gsub = tables.get("GSUB");
  if (!gsub) return false;
  const list = gsub.getUint16(6);
  const count = gsub.getUint16(list);
  for (let i = 0; i < count; i += 1) {
    const at = list + 2 + i * 6;
    const tag = String.fromCharCode(gsub.getUint8(at), gsub.getUint8(at + 1), gsub.getUint8(at + 2), gsub.getUint8(at + 3));
    if (tag === feature) return true;
  }
  return false;
}
