import { expect, test } from "bun:test";
import { join } from "node:path";
import { DEMO_NOTICE, SITES, devOrigin, liveOrigin } from "../sites.config.ts";
import { DemoNotice } from "../shared/demo-notice.js";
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
    expect(html).toContain("shared/demo-notice.js");
  });
}

test("the notice's button links to the clinic's real addresses", () => {
  const clinic = SITES.find((s) => s.role === "clinic")!;
  expect(DemoNotice.CLINIC.dev).toBe(`${devOrigin(clinic)}/`);
  expect(DemoNotice.CLINIC.live).toBe(`${liveOrigin(clinic)}/`);
  expect(DemoNotice.clinicUrl("localhost")).toBe(DemoNotice.CLINIC.dev);
  expect(DemoNotice.clinicUrl("rr-ikoyi-teaching.pages.dev")).toBe(DemoNotice.CLINIC.live);
});

test("the notice's time is the real time in Lagos, two digits each", () => {
  // Lagos is UTC+1 all year, with no daylight saving.
  expect(DemoNotice.lagosTime(new Date("2026-12-19T13:04:09Z"))).toEqual(["14", "04", "09"]);
  expect(DemoNotice.lagosTime(new Date("2026-06-30T23:59:59Z"))).toEqual(["00", "59", "59"]);
});

test("the notice holds no phone number and no countdown", async () => {
  // The clinic's local address (127.0.0.1) is a link and a host name, never shown.
  const text = (await Bun.file(join(ROOT, "shared/demo-notice.js")).text() + await Bun.file(join(ROOT, "shared/demo-notice.css")).text())
    .replace(/https?:\/\/\S+/g, "").replaceAll('"127.0.0.1"', "");
  expect(text).not.toMatch(/\+?\d[\d\s.-]{7,}\d/);
  expect(text.toLowerCase()).not.toMatch(/countdown|offer|hurry|only \d+ left|ends in/);
});
