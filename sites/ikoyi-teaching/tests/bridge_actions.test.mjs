// Checks the hospital's bed rules, the read it shares with the referring clinic, and the
// window where the bed manager accepts or declines a referral (bridge/).
// These tests use the real site code with a stub document. They call no LLM provider.
import assert from "node:assert/strict";
import test from "node:test";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";
import { StubOption } from "./stub_option.mjs";

// The partner window builds its page in a document of its own, with no ids to know.
globalThis.document = new StubDocument();
globalThis.document.head = new StubElement("head");
globalThis.Option = StubOption;

const { BedDesk } = await import("../js/bed-desk.js");
const { HospitalData } = await import("../js/hospital-data.js");
const { BedHoldWindow } = await import("../bridge/bed-hold-window.js");
const { registerActions } = await import("../bridge/bridge-actions.js");

// Friday 18 December 2026, 14:30 in Lagos.
const NOW = Date.parse("2026-12-18T13:30:00Z");
BedDesk.clock = () => NOW;

/**
 * Checks for the bed rules and what the bridge shares.
 */
class BridgeActionsTest {
  /**
   * The Referral Relay clinic, locally and once deployed.
   */
  static CLINIC = ["http://127.0.0.1:8080", "https://referral-relay.pages.dev"];

  /**
   * The only things a referral may tell the hospital.
   */
  static REQUEST_FIELDS = ["caseRef", "ward", "condition", "ageBand", "gestationWeeks", "arrivalMinutes"];

  /**
   * Give a fresh desk with no holds.
   *
   * :return: The desk.
   */
  static desk() {
    const desk = new BedDesk(HospitalData);
    desk.store.clear();
    return desk;
  }

  /**
   * Give a request the hospital accepts: the design's case RR-0412.
   *
   * :param changes: Fields to change.
   * :return: The request.
   */
  static request(changes = {}) {
    return {
      caseRef: "RR-0412",
      ward: "maternity",
      condition: "pre_eclampsia",
      ageBand: "25_to_34",
      gestationWeeks: 34,
      arrivalMinutes: 25,
      ...changes,
    };
  }

  /**
   * List the bridge's actions by name.
   *
   * :return: A map of name to definition.
   */
  static shared() {
    const definitions = [];
    registerActions({register: definitions.push.bind(definitions)});
    return new Map(definitions.map((definition) => [definition.name, definition]));
  }

  /**
   * Open the window for a request, as the bridge would.
   *
   * :param request: The request.
   * :return: The window's parts and the promise of its result.
   */
  static open(request) {
    document.body = new StubElement("body");
    const answer = BedHoldWindow.start(request, {callerOrigin: "http://127.0.0.1:8080"});
    const [notice, header, main] = document.body.children;
    const form = main.children[3];
    return {
      answer: answer,
      notice: notice,
      header: header,
      main: main,
      form: form,
      accept: form.querySelector("button"),
      decline: form.querySelectorAll("button")[1],
      reason: form.querySelector("select"),
    };
  }

  /**
   * Each rule of the hold check refuses with its own reason and field, and changes nothing.
   */
  static testEachRuleRefuses() {
    const desk = BridgeActionsTest.desk();
    const cases = [
      [{caseRef: "RR-412"}, "caseRef", "Give the clinic's case reference as RR- and four digits, such as RR-0412."],
      [{condition: "trauma"}, "condition", "Maternity (labour ward) does not take trauma. It takes severe pre-eclampsia, obstetric haemorrhage, obstructed labour, preterm labour."],
      [{gestationWeeks: undefined}, "gestationWeeks", "Give the weeks of pregnancy for Maternity (labour ward)."],
      [{gestationWeeks: 23}, "gestationWeeks", "Maternity (labour ward) takes pregnancies from 24 weeks."],
      [{arrivalMinutes: 91}, "arrivalMinutes", "We hold a bed only for a patient arriving within 90 minutes."],
      [{ward: "adult_icu", condition: "sepsis", gestationWeeks: undefined}, "ward", "No bed is free in Adult intensive care right now."],
    ];
    for (const [changes, field, reason] of cases) {
      assert.deepEqual(desk.checkHold(BridgeActionsTest.request(changes)), {ok: false, reason: reason, field: field});
      assert.deepEqual(desk.placeHold(BridgeActionsTest.request(changes)), {ok: false, reason: reason, field: field});
    }
    assert.deepEqual(desk.holds(), []);
  }

  /**
   * Values exactly at each limit are accepted, and a non-obstetric ward needs no weeks.
   */
  static testLimitsAreAccepted() {
    const desk = BridgeActionsTest.desk();
    assert.equal(desk.checkHold(BridgeActionsTest.request({gestationWeeks: 24, arrivalMinutes: 90})).ok, true);
    assert.equal(desk.checkHold(BridgeActionsTest.request({arrivalMinutes: 1})).ok, true);
    const child = BridgeActionsTest.request({ward: "paediatric", condition: "severe_malaria", ageBand: "1_to_15", gestationWeeks: undefined});
    const held = desk.placeHold(child);
    assert.equal(held.ok, true);
    assert.equal(held.gestationWeeks, null);
  }

  /**
   * A hold takes a bed for 30 minutes, refuses a second hold for the same case, and a full
   * ward refuses the next case. Once it runs out, the bed is free again.
   */
  static testHoldTakesABedForThirtyMinutes() {
    const desk = BridgeActionsTest.desk();
    const hdu = {ward: "obstetric_hdu"};
    const held = desk.placeHold(BridgeActionsTest.request(hdu));
    assert.equal(held.reference, "IKT-H-4821");
    assert.equal(held.heldUntilTime, "15:00 WAT");
    assert.equal(held.askFor, "the obstetric HDU charge nurse");
    assert.deepEqual(desk.placeHold(BridgeActionsTest.request({ward: "maternity"})), {
      ok: false,
      reason: "Case RR-0412 already holds bed IKT-H-4821 here until 15:00 WAT.",
      field: "caseRef",
    });
    assert.deepEqual(desk.checkHold(BridgeActionsTest.request({...hdu, caseRef: "RR-0413"})), {
      ok: false,
      reason: "No bed is free in Obstetric high dependency right now.",
      field: "ward",
    });
    const hduNow = () => desk.availability().find((ward) => ward.id === "obstetric_hdu");
    assert.equal(hduNow().freeBeds, 0);
    BedDesk.clock = () => NOW + 30 * 60000;
    try {
      assert.equal(hduNow().freeBeds, 1);
      assert.equal(desk.holds()[0].status, "expired");
      assert.equal(desk.checkHold(BridgeActionsTest.request({...hdu, caseRef: "RR-0413"})).ok, true);
    } finally {
      BedDesk.clock = () => NOW;
    }
  }

  /**
   * The bridge shares the board and the hold with the clinic only, by exact origin, and
   * the hold asks for nothing that names a person.
   */
  static testSharedActionsListTheClinic() {
    const shared = BridgeActionsTest.shared();
    assert.deepEqual([...shared.keys()], ["get_bed_availability", "request_bed_hold"]);
    for (const definition of shared.values()) {
      assert.equal(definition.availability, "bridge");
      assert.deepEqual(definition.callerOrigins, BridgeActionsTest.CLINIC);
    }
    assert.equal(shared.get("get_bed_availability").effect, "read");
    const hold = shared.get("request_bed_hold");
    assert.equal(hold.effect, "irreversible");
    assert.equal(hold.confirmsInWindow, true);
    assert.deepEqual(Object.keys(hold.inputSchema.properties), BridgeActionsTest.REQUEST_FIELDS);
    assert.equal(hold.inputSchema.additionalProperties, false);
    assert.match(hold.description, /never a name, phone number, address or insurance number/);
  }

  /**
   * The shared read gives the same wards as the page, and leaves out the holds list.
   */
  static testSharedReadLeavesOutHolds() {
    const desk = BridgeActionsTest.desk();
    desk.placeHold(BridgeActionsTest.request());
    const board = BridgeActionsTest.shared().get("get_bed_availability").execute({});
    assert.deepEqual(board.wards, desk.availability());
    assert.equal(board.wards.find((ward) => ward.id === "maternity").freeBeds, 1);
    assert.deepEqual(board.today, {iso: "2026-12-18", text: "Fri, 18 Dec 2026"});
    assert.equal(board.holds, undefined);
    assert.equal(board.wardShown, undefined);
    assert.ok(!JSON.stringify(board).includes("RR-0412"));
  }

  /**
   * A request the hospital refuses opens no window and gives the reason.
   */
  static testRefusedRequestOpensNoWindow() {
    BridgeActionsTest.desk();
    document.body = new StubElement("body");
    const result = BedHoldWindow.start(BridgeActionsTest.request({arrivalMinutes: 120}), {callerOrigin: "http://127.0.0.1:8080"});
    assert.deepEqual(result, {ok: false, reason: "We hold a bed only for a patient arriving within 90 minutes."});
    assert.equal(document.body.children.length, 0);
  }

  /**
   * Accepting holds the bed and gives the clinic the reference, never anything typed.
   */
  static async testAcceptHoldsTheBed() {
    const desk = BridgeActionsTest.desk();
    const window = BridgeActionsTest.open(BridgeActionsTest.request());
    // The demo notice comes first, as on every page of the site.
    assert.equal(window.notice.className, "demo-notice");
    assert.equal(window.notice.children[0].textContent, "Demo");
    assert.equal(window.notice.children[1], " with invented hospitals and data. Not for real emergencies.");
    assert.equal(window.main.children[0].className, "judge-banner");
    assert.equal(window.accept.textContent, "Accept and hold bed");
    assert.equal(window.accept.focused, true);
    const lines = window.main.children[2].children[0].children.map((child) => child.textContent);
    assert.deepEqual(lines, [
      "Case", "RR-0412",
      "Ward", "Maternity (labour ward) (2 free now)",
      "Condition", "Severe pre-eclampsia",
      "Age band", "25 to 34",
      "Pregnancy", "34 weeks",
      "Arriving in", "25 minutes",
      "Hold lasts", "30 minutes from acceptance",
      "On arrival, ask for", "Dr Oyelaran at the labour ward",
    ]);
    window.form.dispatch("submit");
    const result = await window.answer;
    assert.deepEqual(result, {
      ok: true,
      hospital: "Ikoyi Teaching Hospital",
      reference: "IKT-H-4821",
      caseRef: "RR-0412",
      ward: "maternity",
      wardName: "Maternity (labour ward)",
      heldUntil: "15:00 WAT",
      heldUntilIso: "2026-12-18T14:00:00.000Z",
      holdMinutes: 30,
      askFor: "Dr Oyelaran at the labour ward",
      note: "Bed held. The hospital's bed manager accepted it in this site's window, which has now closed.",
    });
    assert.equal(desk.holds()[0].status, "held");
    // A second click does nothing.
    window.form.dispatch("submit");
    assert.equal(desk.holds().length, 1);
  }

  /**
   * Declining holds nothing and gives the clinic the reason chosen.
   */
  static async testDeclineHoldsNothing() {
    const desk = BridgeActionsTest.desk();
    const window = BridgeActionsTest.open(BridgeActionsTest.request());
    window.reason.value = "no_staff";
    window.decline.dispatch("click");
    assert.deepEqual(await window.answer, {
      ok: false,
      declined: true,
      reason: "Ikoyi Teaching Hospital declined the referral: no specialist free to receive. Nothing is held.",
    });
    assert.deepEqual(desk.holds(), []);
  }

  /**
   * When the last bed goes while the window is open, Accept shows why and only a decline
   * is left.
   */
  static async testLastBedGoneLeavesOnlyDecline() {
    const desk = BridgeActionsTest.desk();
    const window = BridgeActionsTest.open(BridgeActionsTest.request({ward: "obstetric_hdu"}));
    desk.placeHold(BridgeActionsTest.request({ward: "obstetric_hdu", caseRef: "RR-0999"}));
    window.form.dispatch("submit");
    const message = window.form.children[0];
    assert.equal(message.hidden, false);
    assert.equal(message.textContent, "No bed is free in Obstetric high dependency right now. Decline the referral below.");
    assert.equal(window.reason.focused, true);
    window.reason.value = "no_bed";
    window.decline.dispatch("click");
    assert.equal((await window.answer).reason, "Ikoyi Teaching Hospital declined the referral: no bed free after all. Nothing is held.");
    assert.equal(desk.holds().length, 1);
  }
}

test("each rule of the hold check refuses with its own reason", BridgeActionsTest.testEachRuleRefuses);
test("values at each limit are accepted", BridgeActionsTest.testLimitsAreAccepted);
test("a hold takes a bed for 30 minutes", BridgeActionsTest.testHoldTakesABedForThirtyMinutes);
test("the bridge shares the board and the hold with the clinic only", BridgeActionsTest.testSharedActionsListTheClinic);
test("the shared read leaves out the holds list", BridgeActionsTest.testSharedReadLeavesOutHolds);
test("a refused request opens no window", BridgeActionsTest.testRefusedRequestOpensNoWindow);
test("accepting holds the bed and returns only the hold", BridgeActionsTest.testAcceptHoldsTheBed);
test("declining holds nothing", BridgeActionsTest.testDeclineHoldsNothing);
test("when the last bed goes, only a decline is left", BridgeActionsTest.testLastBedGoneLeavesOnlyDecline);
