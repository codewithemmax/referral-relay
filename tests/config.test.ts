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

for (const site of SITES) {
  test(`sites/${site.id}/shared/ matches shared/ (run \`bun run sync\`)`, async () => {
    expect(await staleness(site)).toEqual([]);
  });
}
