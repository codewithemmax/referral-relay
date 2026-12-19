// The clinic desk's rules: the request text, the privacy guard, the board, the ledger,
// the handover and the page actions the agent gets. No browser needed.
import { beforeEach, expect, test } from "bun:test";
import { ClinicData } from "../sites/referral-relay/js/clinic-data.js";
import { ClinicDesk, ClinicStore } from "../sites/referral-relay/js/clinic-desk.js";
import { PrivacyGuard, RequestText } from "../sites/referral-relay/js/request-text.js";
import { registerActions } from "../sites/referral-relay/site-actions.js";
import { checkSchema } from "../sites/referral-relay/runtime/actions.js";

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
  expect(desk.handoverWindow({caseRef: "RR-0412", hospital: "ikoyi_teaching"})).toMatchObject({ok: false, field: "hospital"});
  desk.setDemoState("bed_held");
  expect(desk.checkHandover({caseRef: "RR-0412", hospital: "mainland_general"})).toMatchObject({ok: false, field: "hospital"});
  expect(desk.checkHandover({caseRef: "RR-0411", hospital: "ikoyi_teaching"})).toMatchObject({ok: false, field: "caseRef"});
  now += 1700_000;
  expect(desk.checkHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching"}).reason).toContain("run out");
  desk.setDemoState("bed_held");
  const window = desk.handoverWindow({caseRef: "RR-0412", hospital: "ikoyi_teaching"});
  expect(window).toMatchObject({ok: true, origin: "http://localhost:8081"});
  expect(window.url).toBe("http://localhost:8081/handover.html?case=RR-0412&hold=IKT-H-4821&recorded=1");
  expect(window.url).not.toMatch(/Adaeze|0803|HHC-22/);
  expect(desk.getCase().status).not.toBe("handed_over");
  const done = desk.recordHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching", reference: "IKT-H-4821"});
  expect(done).toMatchObject({ok: true, hospital: "ikoyi_teaching", reference: "IKT-H-4821"});
  expect(desk.getCase().status).toBe("handed_over");
  expect(desk.recordHandover({caseRef: "RR-0412", hospital: "ikoyi_teaching"}).reason).toContain("already");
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
    // The runtime refuses the whole module at boot over one keyword it does not know.
    expect(() => checkSchema(action.inputSchema)).not.toThrow();
  }
});

test("the agent's draft_request takes no field for a name, phone or cover number", async () => {
  const actions: Record<string, {inputSchema: {properties: Record<string, unknown>}; execute: (args: object) => unknown}> = {};
  registerActions({register: (definition: {name: string; inputSchema: {properties: Record<string, unknown>}; execute: (args: object) => unknown}) => { actions[definition.name] = definition; }});
  expect(Object.keys(actions.draft_request.inputSchema.properties).sort()).toEqual(["ageBand", "bloodGroup", "bloodUnits", "condition", "gestationWeeks", "needs", "sex", "urgency"]);
  expect(await actions.draft_request.execute(ClinicData.CASE.need)).toMatchObject({ok: true, characters: 122});
  expect(await actions.confirm_handover.execute({caseRef: "RR-0412", hospital: "mainland_general"})).toMatchObject({ok: false});
});

test("the live board fills only from what really crossed the line", () => {
  desk.setDemoState("live");
  expect(desk.getBoard().rows.every((row) => row.status === "not_asked")).toBe(true);
  expect(desk.getLedger().entries).toEqual([]);
  const text = `Case RR-0412. ${ClinicData.REQUEST_TEXT}`;
  expect(desk.liveSent("localhost:8081", text)).toBe("ikoyi_teaching");
  desk.liveSent("localhost:8082", text);
  desk.liveSent("rr-lekki-specialist.pages.dev", text);
  expect(desk.getBoard().banner.kicker).toBe("Waiting for replies");
  now += 2000;
  desk.liveReply("localhost:8081", "Accepted. Maternity bed held until 14:34, ref IKT-H-4821. Ask for Dr Oyelaran.", 2);
  desk.liveReply("localhost:8082", ClinicData.INJECTION_TEXT, 1.1);
  const board = desk.getBoard();
  const row = (site: string) => board.rows.find((item) => item.site === site)!;
  expect(row("ikoyi_teaching")).toMatchObject({status: "accepted", ref: "IKT-H-4821"});
  expect(row("ikoyi_teaching").holdSeconds).toBe(26 * 60 + 26);
  expect(row("mainland_general").status).toBe("quarantined");
  expect(board.banner.kicker).toContain("Ikoyi");
  const ledger = desk.getLedger();
  expect(ledger.counts).toMatchObject({sent: 3, reply: 2});
  expect(ledger.entries.find((entry) => entry.kind === "quarantined")!.text).toBe(ClinicData.INJECTION_TEXT);
  expect(desk.getCase().status).toBe("held");
  expect(desk.handoverWindow({caseRef: "RR-0412", hospital: "ikoyi_teaching"}).url).toContain("recorded=0");
});

test("no answer in 120 seconds is a connection problem, not a refusal", () => {
  desk.setDemoState("live");
  desk.liveSent("localhost:8083", "Case RR-0412. x");
  now += 119_000;
  expect(desk.liveExpire()).toBe(false);
  now += 1_000;
  expect(desk.liveExpire()).toBe(true);
  const row = desk.getBoard().rows.find((item) => item.site === "lekki_specialist")!;
  expect(row.status).toBe("timeout");
  expect(row.reason).toContain("not a refusal");
  expect(desk.getLedger("waiting").counts.waiting).toBe(1);
});

test("a request the guard stops is in the ledger and never sent", () => {
  desk.setDemoState("live");
  desk.liveBlocked("localhost:8084", "Hold 2 units O+, call 0803 555 0142", "guard", ["phone"]);
  const ledger = desk.getLedger();
  expect(ledger.entries[0]).toMatchObject({kind: "blocked", by: "guard"});
  expect(desk.getBoard().banner.kicker).toBe("Privacy guard · request blocked");
  expect(ledger.counts.sent).toBe(0);
  expect(JSON.stringify(ledger)).not.toContain("555 0142");
  expect(ledger.entries[0].text).toContain("0803 ••• ••42");
});

test("the first real call switches the board to the live case", () => {
  expect(desk.getBoard().demoState).toBe("bed_held");
  desk.liveSent("localhost:8085", "Cover check: Harbour Family Plus, maternity admission at Ikoyi Teaching Hospital.");
  expect(desk.getBoard().demoState).toBe("live");
  expect(desk.liveSent("evil.example", "x")).toBeNull();
});

test("a request the guard stops later leaves a site's earlier answer as it was", () => {
  desk.setDemoState("live");
  desk.liveSent("localhost:8084", "Hold request: 2 units O+ for Ikoyi Teaching Hospital, case RR-0412, needed within 30 minutes.");
  desk.liveReply("localhost:8084", "Held. 2 units O+ until 15:44 WAT, ref LBS-U-3310.", 3);
  desk.liveBlocked("localhost:8084", "Call the family on 0803 555 0142", "guard", ["phone"]);
  expect(desk.getBoard().rows.find((row) => row.site === "lagos_blood")).toMatchObject({status: "held", ref: "LBS-U-3310"});
});

// The bed hold card (CaseScreens.holdPass) splits the Bed held banner into parts. Each
// part must be the case's own words, and the hold must end when Hospital A said.
test("the hold card's words are the Bed held banner's own", () => {
  const banner = ClinicData.STATES.bed_held.banner;
  const hold = banner.hold;
  expect(`${hold.headline} ${hold.action}`).toBe(banner.title);
  expect(banner.text).toContain("Dr Oyelaran");
  expect(banner.text.toLowerCase()).toContain("labour ward");
  expect(banner.text).toContain("2 units O+");
  expect(hold.facts.map(([term]) => term)).toEqual(["Ward", "Ask for", "Blood"]);
  expect(ClinicData.ENTRIES.A_ACCEPT.text).toContain(`ref ${hold.ref}`);
  expect(ClinicData.PARTNERS[hold.site].label).toBe("Hospital A");
});

test("the bed hold ends at 14:34, as Hospital A's reply says", () => {
  const [h, m, s] = ClinicData.SCENE_START.split(":").map(Number);
  const end = h * 3600 + m * 60 + s + ClinicData.STATES.bed_held.holdSeconds;
  const until = `${String(Math.floor(end / 3600)).padStart(2, "0")}:${String(Math.floor(end / 60) % 60).padStart(2, "0")}`;
  expect(until).toBe("14:34");
  expect(ClinicData.ENTRIES.A_ACCEPT.text).toContain(`until ${until}`);
});
