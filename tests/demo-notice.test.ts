import { expect, test } from "bun:test";
import { join } from "node:path";
import { DEMO_NOTICE } from "../sites.config.ts";
import { ROOT, ourFiles } from "./scan.ts";

// Every page a visitor can open shows the notice before anything else in <body>, without
// needing JavaScript. (bridge/action-bridge.html is a hidden frame the skill's build writes,
// with nothing to see, so it is skipped.)
const pages = (await ourFiles(/\.html$/)).filter((f) => f.startsWith("sites/"));

test("there are pages", () => expect(pages.length).toBeGreaterThan(0));

for (const page of pages) {
  test(`${page} shows the demo notice first`, async () => {
    const html = await Bun.file(join(ROOT, page)).text();
    const body = html.split(/<body[^>]*>/i)[1] ?? "";
    const first = body.match(/<p class="demo-notice"[^>]*>([\s\S]*?)<\/p>/);
    expect(first, "no .demo-notice paragraph").not.toBeNull();
    expect(body.trimStart().startsWith("<p class=\"demo-notice\""), "the notice is not the first thing in <body>").toBe(true);
    const text = first![1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    expect(text).toBe(DEMO_NOTICE);
    expect(html).toContain("shared/demo-notice.css");
  });
}
