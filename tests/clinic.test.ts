// The clinic desk's rules: the request text, the privacy guard, the board, the ledger,
// the handover and the page actions the agent gets. No browser needed.
import { beforeEach, expect, test } from "bun:test";
import { ClinicData } from "../sites/referral-relay/js/clinic-data.js";
import { ClinicDesk, ClinicStore } from "../sites/referral-relay/js/clinic-desk.js";
import { PrivacyGuard, RequestText } from "../sites/referral-relay/js/request-text.js";
import { registerActions } from "../sites/referral-relay/site-actions.js";

const desk = new ClinicDesk();
let now = Date.UTC(2026, 11, 18, 13, 7, 32);

beforeEach(() => {
  ClinicStore.clear();
  now = Date.UTC(2026, 11, 18, 13, 7, 32);
  ClinicDesk.clock = () => now;
});

test("the case's request is the design's text, 122 characters", () => {
  const built = RequestText.build(ClinicData.CASE.need);
  expect(built.ok).toBe(true);
  expect(built.text).toBe(ClinicData.REQUEST_TEXT);
  expect(built.characters).toBe(122);
});

test("requests never pass 140 characters", () => {
  const big = RequestText.build({...ClinicData.CASE.need, needs: ["maternity_bed", "blood", "icu_bed", "theatre_slot"], condition: "obstetric_haemorrhage", urgency: "within_2_hours"});
  expect(big.ok ? big.characters <= 140 : big.field === "needs").toBe(true);
});

test("requests refuse unknown words instead of passing them on", () => {
  expect(RequestText.build({...ClinicData.CASE.need, condition: "Adaeze Okafor"})).toMatchObject({ok: false, field: "condition"});
  expect(RequestText.build({...ClinicData.CASE.need, ageBand: "29"})).toMatchObject({ok: false, field: "ageBand"});
  expect(RequestText.build({...ClinicData.CASE.need, needs: ["blood"]})).toMatchObject({ok: false, field: "needs"});
});

test("the privacy guard finds what must stay at the clinic", () => {
  expect(PrivacyGuard.scan(ClinicData.REQUEST_TEXT, ClinicData.CASE.kept)).toEqual([]);
  expect(PrivacyGuard.scan(ClinicData.BLOCKED_FULL, ClinicData.CASE.kept)).toContain("phone");
  const found = PrivacyGuard.scan("Patient Adaeze, cover HHC-22-0046190", ClinicData.CASE.kept);
  expect(found).toContain("cover");
  expect(found).toContain("name");
  expect(PrivacyGuard.maskPhone("0803 555 0142")).toBe("0803 ••• ••42");
});

test("get_case gives no name, phone or cover number", () => {
  const text = JSON.stringify(desk.getCase());
  expect(text).not.toContain("Adaeze");
  expect(text).not.toContain("555 0142");
  expect(text).not.toContain("0046190");
});

test("every demo state is reachable and the bed hold runs down", () => {
  for (const id of Object.keys(ClinicData.DEMO_STATES)) {
    expect(desk.setDemoState(id).demoState).toBe(id);
  }
  desk.setDemoState("bed_held");
  expect(desk.getBoard().bedHoldSeconds).toBe(1640);
  now += 40_000;
  expect(desk.getBoard().bedHoldSeconds).toBe(1600);
  expect(desk.sceneTime(true)).toBe("14:08:12");
  expect(desk.setDemoState("nope")).toMatchObject({ok: false, field: "demoState"});
});

test("the timeout is a connection problem, not a refusal", () => {
  desk.setDemoState("timeout");
  const row = desk.getBoard().rows.find((item) => item.site === "lekki_specialist");
  expect(row.status).toBe("timeout");
  expect(desk.getLedger().entries.some((entry) => entry.kind === "timeout" && /not a refusal/.test(entry.text))).toBe(true);
});

test("the injection is quarantined, and the blocked message never had a number sent", () => {
  desk.setDemoState("injection");
  const ledger = desk.getLedger();
  expect(ledger.entries.find((entry) => entry.kind === "quarantined").text).toBe(ClinicData.INJECTION_TEXT);
  desk.setDemoState("blocked");
  for (const entry of desk.getLedger("sent").entries) {
    expect(PrivacyGuard.scan(entry.text, ClinicData.CASE.kept)).toEqual([]);
    expect(entry.text.length).toBeLessThanOrEqual(140);
  }
  expect(desk.getLedger("blocked").entries[0].text).not.toContain("0803");
});

test("drafts keep only the need's fields", () => {
  const result = desk.draftRequest({...ClinicData.CASE.need, name: "Adaeze Okafor"} as never);
  expect(result.ok).toBe(true);
  expect(JSON.stringify(desk.state().draft)).not.toContain("Adaeze");
});

test("handover goes only to a hospital holding a bed, once", () => {
  desk.setDemoState("all_declined");
  expect(desk.confirmHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching"})).toMatchObject({ok: false, field: "hospital"});
  desk.setDemoState("bed_held");
  expect(desk.checkHandover({caseRef: "RR-0412", hospital: "mainland_general"})).toMatchObject({ok: false, field: "hospital"});
  expect(desk.checkHandover({caseRef: "RR-0411", hospital: "ikoyi_teaching"})).toMatchObject({ok: false, field: "caseRef"});
  now += 1700_000;
  expect(desk.checkHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching"}).reason).toContain("run out");
  desk.setDemoState("bed_held");
  const done = desk.confirmHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching"});
  expect(done).toMatchObject({ok: true, hospital: "ikoyi_teaching"});
  expect(desk.getCase().status).toBe("handed_over");
  expect(desk.confirmHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching"}).reason).toContain("already");
  expect(JSON.stringify(desk.getLedger())).not.toContain("Adaeze");
});

test("the page actions are the five the agent card names, with the right effects", () => {
  const actions: Record<string, {effect: string; inputSchema: {additionalProperties: boolean}}> = {};
  registerActions({register: (definition: {name: string; effect: string; inputSchema: {additionalProperties: boolean}}) => { actions[definition.name] = definition; }});
  expect(Object.fromEntries(Object.entries(actions).map(([name, item]) => [name, item.effect]))).toEqual({
    get_case: "read", get_board: "read", get_ledger: "read", draft_request: "write", confirm_handover: "irreversible",
  });
  for (const action of Object.values(actions)) {
    expect(action.inputSchema.additionalProperties).toBe(false);
  }
});

test("the agent's draft_request takes no field for a name, phone or cover number", async () => {
  const actions: Record<string, {inputSchema: {properties: Record<string, unknown>}; execute: (args: object) => unknown}> = {};
  registerActions({register: (definition: {name: string; inputSchema: {properties: Record<string, unknown>}; execute: (args: object) => unknown}) => { actions[definition.name] = definition; }});
  expect(Object.keys(actions.draft_request.inputSchema.properties).sort()).toEqual(["ageBand", "bloodGroup", "bloodUnits", "condition", "gestationWeeks", "needs", "sex", "urgency"]);
  expect(await actions.draft_request.execute(ClinicData.CASE.need)).toMatchObject({ok: true, characters: 122});
  expect(await actions.confirm_handover.execute({caseRef: "RR-0412", hospital: "mainland_general"})).toMatchObject({ok: false});
});
