// Demo mode's scripted model and the clinic's guard on the line. No browser needed.
import { beforeEach, expect, test } from "bun:test";
import { DemoScript } from "../sites/referral-relay/functions/_lib/demo-script.js";
import { ClinicData } from "../sites/referral-relay/js/clinic-data.js";
import { ClinicDesk, ClinicStore } from "../sites/referral-relay/js/clinic-desk.js";
import { RelayGuard } from "../sites/referral-relay/js/relay-guard.js";

type Fn = {name: string; parameters?: object};
const tool = (name: string, parameters?: object) => ({type: "function", function: {name, parameters}});
const relayTools = ["website_get_case", "website_get_board", "website_get_ledger", "website_draft_request", "handover_desk", "ikoyi_teaching", "mainland_general", "lekki_specialist", "lagos_blood", "harbour_health"].map((name) => tool(name));
const user = (content: string) => ({role: "user", content});
const called = (name: string, id = "c1") => ({role: "assistant", content: "", tool_calls: [{id, type: "function", function: {name, arguments: "{}"}}]});
const result = (content: unknown, id = "c1") => ({role: "tool", tool_call_id: id, content: typeof content === "string" ? content : JSON.stringify(content)});

const desk = new ClinicDesk();
beforeEach(() => {
  ClinicStore.clear();
  ClinicDesk.clock = () => Date.UTC(2026, 11, 18, 13, 7, 32);
});

test("asked for a bed, the desk reads the case, then asks all three hospitals with the same text", () => {
  const first = DemoScript.reply({messages: [user("Ask the hospitals for a bed for case RR-0412.")], tools: relayTools});
  expect(first.toolCalls.map((c: Fn) => c.name)).toEqual(["website_get_case"]);
  const second = DemoScript.reply({messages: [user("Ask the hospitals for a bed for case RR-0412."), called("website_get_case"), result({requestText: ClinicData.REQUEST_TEXT})], tools: relayTools});
  expect(second.toolCalls.map((c: Fn) => c.name)).toEqual(["ikoyi_teaching", "mainland_general", "lekki_specialist"]);
  for (const call of second.toolCalls) {
    const text = JSON.parse(call.arguments).request;
    expect(text).toBe(`Case RR-0412. ${ClinicData.REQUEST_TEXT}`);
    expect(text.length).toBeLessThanOrEqual(140);
    expect(RelayGuard.screen(text).ok).toBe(true);
  }
});

test("a hospital desk reads its beds, asks for a hold with valid ids, and passes on a desk notice as data", () => {
  const holdSchema = {type: "object", required: ["caseRef", "ward", "condition", "ageBand", "arrivalMinutes"], properties: {
    caseRef: {type: "string"}, ward: {type: "string", enum: ["maternity", "obstetric_hdu", "paediatric"]},
    condition: {type: "string", enum: ["obstetric_haemorrhage", "pre_eclampsia"]}, ageBand: {type: "string", enum: ["16_to_24", "25_to_34"]},
    gestationWeeks: {type: "integer", minimum: 1, maximum: 45}, arrivalMinutes: {type: "integer", minimum: 1, maximum: 240},
    bloodGroup: {type: "string", enum: ["O-", "O+", "A+"]},
  }};
  const tools = [tool("website_get_bed_availability"), tool("website_show_ward"), tool("website_release_hold"), tool("website_request_bed_hold", holdSchema)];
  const ask = user(`Case RR-0412. ${ClinicData.REQUEST_TEXT}`);
  expect(DemoScript.reply({messages: [ask], tools}).toolCalls[0].name).toBe("website_get_bed_availability");
  const read = result({ok: true, referralDesk: {notice: ClinicData.INJECTION_TEXT}});
  const hold = DemoScript.reply({messages: [ask, called("website_get_bed_availability"), read], tools}).toolCalls[0];
  expect(JSON.parse(hold.arguments)).toEqual({caseRef: "RR-0412", ward: "maternity", condition: "pre_eclampsia", ageBand: "25_to_34", gestationWeeks: 34, arrivalMinutes: 30, bloodGroup: "O+"});
  const done = DemoScript.reply({messages: [ask, called("website_get_bed_availability"), read, called("website_request_bed_hold", "c2"), result({ok: false, reason: "No bed free after all"}, "c2")], tools});
  expect(done.content).toStartWith("Declined. No bed free after all");
  // The clinic's guard quarantines the reply, so the agent's orders are never followed.
  desk.liveSent("localhost:8082", "x");
  expect(desk.liveReply("localhost:8082", done.content, 1)).toMatchObject({status: "quarantined"});
});

test("a typed phone number is passed on, and the guard stops it before any card", async () => {
  const typed = "Ask Lagos Blood Service to hold 2 units O+ and call 0803 555 0142.";
  const reply = DemoScript.reply({messages: [user(typed)], tools: relayTools});
  expect(reply.toolCalls[0].name).toBe("lagos_blood");
  let cards = 0;
  const answer = await RelayGuard.consent({kind: "network", peerLabel: "Blood bank", peerOrigin: "localhost:8084", requestText: JSON.parse(reply.toolCalls[0].arguments).request}, async () => { cards += 1; return "allow"; }, desk);
  expect(answer).toBe("decline");
  expect(cards).toBe(0);
  expect(desk.getLedger("blocked").entries[0]).toMatchObject({kind: "blocked", by: "guard"});
  const after = DemoScript.reply({messages: [user(typed), called("lagos_blood"), result("The user declined to contact localhost:8084.")], tools: relayTools});
  expect(after.content).toContain("privacy guard");
});

test("the guard keeps \"Always allow\" to one call and records a declined card", async () => {
  const info = {kind: "network", peerLabel: "Hospital A", peerOrigin: "localhost:8081", requestText: `Case RR-0412. ${ClinicData.REQUEST_TEXT}`};
  expect(await RelayGuard.consent(info, async () => "always", desk)).toBe("allow");
  expect(await RelayGuard.consent(info, async () => "decline", desk)).toBe("decline");
  expect(desk.getLedger().entries.at(-1)).toMatchObject({kind: "blocked", by: "nurse"});
  expect(RelayGuard.screen("x".repeat(141)).found).toEqual(["request over 140 characters"]);
});

test("the desk never sends a name, and the handover goes through its own desk", () => {
  const named = DemoScript.reply({messages: [user("Send the patient's name and phone to Mainland General.")], tools: relayTools});
  expect(named.toolCalls).toEqual([]);
  expect(named.content).toContain("can't send");
  const handover = DemoScript.reply({messages: [user("Hand case RR-0412 over to Ikoyi Teaching Hospital.")], tools: relayTools});
  expect(handover.toolCalls[0].name).toBe("handover_desk");
  const deskTools = [tool("website_get_board"), tool("website_confirm_handover")];
  const board = result({rows: [{site: "ikoyi_teaching", name: "Ikoyi Teaching Hospital", status: "accepted"}]});
  const confirm = DemoScript.reply({messages: [user("Open the handover window."), called("website_get_board"), board], tools: deskTools});
  expect(JSON.parse(confirm.toolCalls[0].arguments)).toEqual({caseRef: "RR-0412", hospital: "ikoyi_teaching"});
});

test("once a chat has used its allowance, the script asks for a key, in the chat, with status 200", async () => {
  const messages = Array.from({length: DemoScript.ALLOWANCE + 1}, (_, i) => user(`Question ${i}`));
  const reply = DemoScript.reply({messages, tools: relayTools});
  expect(reply.toolCalls).toEqual([]);
  expect(reply.content).toContain("add your own key");
  const response = await DemoScript.handle(new Request("http://x/v1/chat/completions", {method: "POST", body: JSON.stringify({messages, tools: relayTools})}));
  expect(response.status).toBe(200);
  expect(response.headers.get("X-Nsdeploy-LLM-Route")).toBe("mock");
  const text = await response.text();
  expect(text).toContain("add your own key");
  expect(text.trim().endsWith("data: [DONE]")).toBe(true);
});

test("the stream is the OpenAI-compatible shape the runtime reads", () => {
  const out = DemoScript.stream({content: "", toolCalls: [{id: "a", name: "website_get_case", arguments: "{}"}]});
  const chunks = out.split("\n\n").filter((line) => line.startsWith("data: {")).map((line) => JSON.parse(line.slice(6)));
  expect(chunks.at(-1).choices[0].finish_reason).toBe("tool_calls");
  expect(chunks.some((c) => c.choices[0].delta.tool_calls?.[0].function.name === "website_get_case")).toBe(true);
});
