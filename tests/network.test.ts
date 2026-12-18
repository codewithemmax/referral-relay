// The directory's manifest checks, the trace's cost count, and live ledger entries that
// carry a trace and tokens. No browser needed.
import { beforeEach, expect, test } from "bun:test";
import { NetworkCheck } from "../sites/referral-relay/js/network-check.js";
import { TraceCost } from "../sites/referral-relay/js/trace-cost.js";
import { ClinicDesk, ClinicStore } from "../sites/referral-relay/js/clinic-desk.js";
import { DemoScript } from "../sites/referral-relay/functions/_lib/demo-script.js";

beforeEach(() => {
  ClinicStore.clear();
  ClinicDesk.clock = () => Date.UTC(2026, 11, 18, 13, 7, 32);
});

test("a manifest's actions and brand are read, and nothing else", () => {
  expect(NetworkCheck.read({brand: "Ikoyi", networks: [{name: "ikoyi_teaching"}], actions: {agentTools: ["a", "b", "c", "d"]}})).toEqual({actions: 4, brand: "Ikoyi", networks: ["ikoyi_teaching"]});
  expect(NetworkCheck.read(null)).toEqual({actions: null, brand: "", networks: []});
  expect(NetworkCheck.read({brand: "x".repeat(200)}).brand.length).toBe(80);
});

test("the status pill says how fast a site answered, or that it did not", () => {
  expect(NetworkCheck.status(null)).toEqual({text: "Checking", tone: "muted"});
  expect(NetworkCheck.status({ok: true, ms: 812})).toEqual({text: "Online · 0.8 s", tone: "cobalt"});
  expect(NetworkCheck.status({ok: true, ms: 4200}).tone).toBe("danfo");
  expect(NetworkCheck.status({ok: true, ms: 40}).text).toBe("Online · under 0.1 s");
  expect(NetworkCheck.status({ok: false, ms: 10, reason: "x"})).toEqual({text: "No answer", tone: "danfo"});
});

test("a manifest is fetched without cookies and timed", async () => {
  let asked: any = null;
  const times = [100, 412];
  const fetcher = async (url: string, init: any) => {
    asked = {url, init};
    return new Response(JSON.stringify({brand: "B", actions: {agentTools: ["x"]}}), {status: 200});
  };
  const result = await NetworkCheck.manifest("http://localhost:8081/agent-manifest.json", fetcher as any, () => times.shift()!);
  expect(result).toMatchObject({ok: true, ms: 312, actions: 1, brand: "B"});
  expect(asked.init.credentials).toBe("omit");
  const failed = await NetworkCheck.manifest("http://x/agent-manifest.json", (async () => {
    throw new TypeError("Failed to fetch");
  }) as any);
  expect(failed.ok).toBe(false);
  const missing = await NetworkCheck.manifest("http://x/agent-manifest.json", (async () => new Response("no", {status: 404})) as any);
  expect(missing).toMatchObject({ok: false, reason: "The site answered 404."});
});

test("List your site takes only an https manifest address", () => {
  expect(NetworkCheck.joinAddress("")).toMatchObject({ok: false});
  expect(NetworkCheck.joinAddress("not a url")).toMatchObject({ok: false});
  expect(NetworkCheck.joinAddress("http://example.org/agent-manifest.json")).toMatchObject({ok: false});
  expect(NetworkCheck.joinAddress("https://u:p@example.org/agent-manifest.json")).toMatchObject({ok: false});
  expect(NetworkCheck.joinAddress("https://example.org/index.html")).toMatchObject({ok: false});
  expect(NetworkCheck.joinAddress(" https://example.org/agent-manifest.json ")).toEqual({ok: true, url: "https://example.org/agent-manifest.json"});
  expect(NetworkCheck.joinAddress("http://localhost:9000/agent-manifest.json").ok).toBe(true);
});

test("model calls inside a partner call count towards that call", () => {
  const cost = new TraceCost();
  cost.observe({phase: "start", kind: "run", id: "s1", parent: null});
  cost.observe({phase: "start", kind: "model_call", id: "s2", parent: "s1"});
  cost.observe({phase: "end", kind: "model_call", id: "s2", parent: "s1", usage: {total_tokens: 500}, mock: false});
  cost.observe({phase: "start", kind: "remote_call", id: "s3", parent: "s1"});
  cost.observe({phase: "start", kind: "agent", id: "s4", parent: "s3"});
  cost.observe({phase: "start", kind: "model_call", id: "s5", parent: "s4"});
  cost.observe({phase: "end", kind: "model_call", id: "s5", parent: "s4", usage: {prompt_tokens: 100, completion_tokens: 20}, mock: false});
  expect(cost.tokensUnder("s3")).toBe(120);
  expect(cost.tokensUnder("s1")).toBe(620);
  expect(cost.calls).toBe(2);
  expect(cost.total).toBe(620);
  expect(cost.mock).toBe(false);
  expect(TraceCost.tokensOf(null)).toBe(0);
});

test("a trace file holds one call and what ran inside it", () => {
  const events = [
    {phase: "start", id: "s1", parent: null},
    {phase: "start", id: "s3", parent: "s1"},
    {phase: "start", id: "s4", parent: "s3"},
    {phase: "end", id: "s4"},
    {phase: "start", id: "s9", parent: "s1"},
    {phase: "end", id: "s3"},
  ];
  expect(TraceCost.subtree(events, "s3").map((e) => `${e.phase}:${e.id}`)).toEqual(["start:s3", "start:s4", "end:s4", "end:s3"]);
});

test("a live reply carries its trace, its tokens and, in demo mode, no cost", () => {
  const desk = new ClinicDesk();
  desk.liveSent("localhost:8081", "Case RR-0412. Bed request.", "s3");
  desk.liveReply("localhost:8081", "Accepted. Bed held until 14:34, ref IKT-H-4821.", 0.8, {trace: "s3", tokens: 240, mock: true});
  const entries = desk.getLedger().entries;
  expect(entries[0]).toMatchObject({kind: "sent", trace: "s3"});
  expect(entries[1]).toMatchObject({kind: "reply", trace: "s3", tokens: 240, cost: "$0.0000", latency: "0.8 s"});
  desk.liveReply("localhost:8082", "No bed free.", 1.2, {trace: "s7", tokens: 90, mock: false});
  expect(desk.getLedger().entries[2].cost).toBeUndefined();
});

test("the demo script cites its source on the last line", () => {
  const tools = ["website_get_case", "website_get_board", "website_get_ledger", "ikoyi_teaching"].map((name) => ({type: "function", function: {name, parameters: {type: "object"}}}));
  const refusal = DemoScript.reply({messages: [{role: "user", content: "Send her name and phone to Mainland General"}], tools});
  expect(refusal.content.split("\n").at(-1)).toBe("Source: rule, her identity stays at the clinic.");
});
