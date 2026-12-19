import { expect, test } from "bun:test";
import { SITES, devOrigin } from "../sites.config.ts";
import { staleness } from "../scripts/sync-shared.ts";

test("six sites with unique ids, networks, ports and Pages projects", () => {
  expect(SITES.length).toBe(6);
  for (const key of ["id", "network", "pagesProject"] as const) {
    expect(new Set(SITES.map((s) => s[key])).size).toBe(6);
  }
  expect(new Set(SITES.map((s) => s.dev.port)).size).toBe(6);
});

test("network names use only characters the runtime keeps in a URL", () => {
  for (const s of SITES) expect(s.network).toMatch(/^[a-z][a-z0-9_]*$/);
});

test("the clinic has its local host name to itself, so its key cookie reaches no partner", () => {
  const clinic = SITES.find((s) => s.role === "clinic")!;
  for (const s of SITES) if (s !== clinic) expect(s.dev.host).not.toBe(clinic.dev.host);
  expect(devOrigin(clinic)).toBe("http://127.0.0.1:8080");
});

// These tests read every shared file byte for byte, fonts included (about 1.3 MB a site).
// On a slow or cold disk, or with a virus scanner reading each file, that can pass bun's
// 5 s default, so they get longer.
const FILE_CHECK_MS = 30_000;

for (const site of SITES) {
  test(`sites/${site.id}/shared/ matches shared/ (run \`bun run sync\`)`, async () => {
    expect(await staleness(site)).toEqual([]);
  }, FILE_CHECK_MS);
}

// The hospitals run the same shared code, so their per-site wrappers and their tests must
// stay identical copies of Ikoyi Teaching's. Each site's data, page and look differ.
const HOSPITAL_COPIES = [
  "site.js",
  "site-actions.js",
  "bridge/bridge-actions.js",
  "css/assistant.css",
  "tests/agentified.test.mjs",
  "tests/bridge_actions.test.mjs",
  "tests/scripted_model.mjs",
  "tests/stub_dialog.mjs",
  "tests/stub_document.mjs",
  "tests/stub_element.mjs",
  "tests/stub_option.mjs",
];
for (const site of SITES.filter((s) => s.role === "hospital" && s.id !== "ikoyi-teaching")) {
  test(`sites/${site.id} keeps the hospitals' shared wrappers and tests in step`, async () => {
    for (const path of HOSPITAL_COPIES) {
      const ours = await Bun.file(`sites/${site.id}/${path}`).text();
      const theirs = await Bun.file(`sites/ikoyi-teaching/${path}`).text();
      expect(ours === theirs, `${path} differs from sites/ikoyi-teaching/${path}`).toBe(true);
    }
  }, FILE_CHECK_MS);
}
