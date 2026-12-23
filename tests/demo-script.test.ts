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

// What the runtime gives a partner's agent when no answer came back: a receipt, no result.
const receipt = (error: string) => ({action: "https://rr-lekki-specialist.pages.dev/lekki_specialist#request_bed_hold", requestId: "20700677-7121-4d42-96b0-474e969edf4d:0", status: "unknown", error});
const succeeded = (value: object) => ({action: "https://x.pages.dev/x#y", requestId: "r:0", status: "succeeded", result: value});
const RAW = /[{}"]|https?:|localhost|pages\.dev|requestId|undefined|null/;
const PARTNERS = {
  ikoyi_teaching: {host: "localhost:8081", read: "website_get_bed_availability", act: "website_request_bed_hold", nothing: "No bed is held."},
  mainland_general: {host: "localhost:8082", read: "website_get_bed_availability", act: "website_request_bed_hold", nothing: "No bed is held."},
  lekki_specialist: {host: "localhost:8083", read: "website_get_bed_availability", act: "website_request_bed_hold", nothing: "No bed is held."},
  lagos_blood: {host: "localhost:8084", read: "website_get_stock", act: "website_hold_units", nothing: "No blood is held."},
  harbour_health: {host: "localhost:8085", read: "", act: "website_check_cover", nothing: "Cover is not confirmed."},
};
type PartnerId = keyof typeof PARTNERS;

/** Take one result all the way: the partner's agent, then the chat, the board and the ledger. */
function follow(id: PartnerId, outcome: unknown) {
  const partner = PARTNERS[id];
  const messages: object[] = [user("Case RR-0412. Request.")];
  if (partner.read) messages.push(called(partner.read), result({ok: true}));
  messages.push(called(partner.act, "c2"), result(outcome, "c2"));
  const reply = DemoScript.reply({messages, tools: [tool(partner.read || "website_get_plans"), tool(partner.act)]}).content;
  desk.liveSent(partner.host, "x");
  desk.liveReply(partner.host, reply, 1);
  const hospital = partner.act === "website_request_bed_hold";
  const ask = hospital ? "Ask the hospitals for a bed." : "Hold blood and check cover.";
  const before = hospital
    ? [called("website_get_case"), result({requestText: "x"})]
    : [called("website_get_board"), result({rows: [{site: "ikoyi_teaching", name: "Ikoyi Teaching Hospital", status: "accepted"}]})];
  const chat = DemoScript.reply({messages: [user(ask), ...before, called(id, "c3"), result({cruse: 1, text: reply}, "c3")], tools: relayTools}).content;
  const line = chat.split("\n").find((l: string) => /^(- )?(Ikoyi|Mainland|Lekki|Lagos|Harbour)/.test(l)) || "";
  return {line, row: desk.getBoard().rows.find((r: {site: string}) => r.site === id), entry: desk.getLedger().entries.at(-1)};
}

for (const id of Object.keys(PARTNERS) as PartnerId[]) {
  const {nothing} = PARTNERS[id];
  test(`${id}: a cancelled, closed, late or broken answer is said plainly, and is never a decline or a hold`, () => {
    const cases: [unknown, string, string][] = [
      [receipt("Action window cancelled; action not started."), `the request was cancelled in its own window. ${nothing}`, "cancelled"],
      [receipt("User declined; action not started."), `the request was cancelled in its own window. ${nothing}`, "cancelled"],
      [{action: "x", status: "cancelled", message: "Customer declined; nothing was submitted."}, `the request was cancelled in its own window. ${nothing}`, "cancelled"],
      [receipt("Action bridge closed; outcome unknown."), `the window was closed before anyone answered. ${nothing}`, "cancelled"],
      [receipt("Action timed out; outcome unknown. Check the site before retrying."), `no answer came in time. ${nothing}`, "timeout"],
      ...["", "{\"ok\": tru", "[]", "null", {}, succeeded({}), "Error from tool: fetch https://x.pages.dev failed"].map((broken) => [broken, `no answer could be read. ${nothing}`, "timeout"] as [unknown, string, string]),
    ];
    for (const [outcome, sentence, status] of cases) {
      const {line, row, entry} = follow(id, outcome);
      expect(line).toEndWith(`: ${sentence}`);
      expect(row).toMatchObject({status, ref: null, holdSeconds: null});
      for (const text of [line, row.reason, entry.text]) expect(text).not.toMatch(RAW);
      expect(entry.text.toLowerCase()).toBe(sentence.toLowerCase());
    }
  });

  test(`${id}: a refusal keeps its reason, and says so when it has none that can be shown`, () => {
    const {line, row} = follow(id, succeeded({ok: false, reason: "No room today."}));
    expect(line).toContain("No room today.");
    expect(row.status).toBe("declined");
    for (const reason of [undefined, "", 7, "{\"a\":1}", "See https://x.pages.dev"]) {
      const none = follow(id, succeeded({ok: false, reason}));
      expect(none.line).toMatch(/it gave no reason/i);
      expect(none.line).not.toMatch(RAW);
      expect(none.row.status).toBe("declined");
    }
  });
}

test("only an acceptance with its reference is a hold", () => {
  const bed = {ok: true, wardName: "Maternity", heldUntil: "14:34", reference: "LSC-H-2207", askFor: "Dr Eze"};
  expect(follow("lekki_specialist", succeeded(bed))).toMatchObject({line: "- Lekki Specialist Clinic: Accepted. Maternity bed held until 14:34, ref LSC-H-2207.", row: {status: "accepted", ref: "LSC-H-2207"}});
  const units = {ok: true, units: 2, bloodGroup: "O+", forHospitalName: "Ikoyi Teaching Hospital", heldUntil: "15:44", reference: "LBS-U-3310"};
  expect(follow("lagos_blood", succeeded(units))).toMatchObject({line: "Lagos Blood Service: Held. 2 units O+ for Ikoyi Teaching Hospital until 15:44, ref LBS-U-3310.", row: {status: "held", ref: "LBS-U-3310"}});
  expect(follow("harbour_health", succeeded({ok: true, cover: "covered"}))).toMatchObject({row: {status: "covered"}});
  for (const id of ["lekki_specialist", "lagos_blood"] as const) {
    const {line, row} = follow(id, succeeded({ok: true}));
    expect(line).toEndWith(`: no answer could be read. ${PARTNERS[id].nothing}`);
    expect(row.status).toBe("timeout");
  }
});

test("a declined card and a cancelled handover are said without a web address or a receipt", () => {
  const chat = DemoScript.reply({messages: [user("Ask the hospitals for a bed."), called("website_get_case"), result({requestText: "x"}), called("lekki_specialist", "c2"), result("The user declined to contact localhost:8083. Proceed without it and note that to the user.", "c2")], tools: relayTools}).content;
  expect(chat).toContain("Lekki Specialist Clinic: you declined the card. Nothing was sent.");
  expect(chat).not.toMatch(RAW);
  const board = result({rows: [{site: "ikoyi_teaching", name: "Ikoyi Teaching Hospital", status: "accepted"}]});
  const handover = DemoScript.reply({messages: [user("Open it."), called("website_get_board"), board, called("website_confirm_handover", "c2"), result({action: "x", status: "cancelled", message: "Customer declined; nothing was submitted."}, "c2")], tools: [tool("website_get_board"), tool("website_confirm_handover")]}).content;
  expect(handover).toBe("Nothing was handed over. The request was cancelled.");
});
