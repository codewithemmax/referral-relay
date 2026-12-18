// Checks a hospital's bed rules, the read it shares with the referring clinic, and the
// window where the bed manager accepts or declines a referral (shared/hospital/).
// The same file tests every hospital site: expected values come from js/hospital-data.js.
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

const { BedDesk } = await import("../shared/hospital/bed-desk.js");
const { HospitalData } = await import("../js/hospital-data.js");
const { BedHoldWindow } = await import("../shared/hospital/bed-hold-window.js");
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
  static REQUEST_FIELDS = ["caseRef", "ward", "condition", "ageBand", "gestationWeeks", "arrivalMinutes", "bloodGroup"];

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
   * Give a request for the first condition of a ward, with weeks only for an obstetric one.
   *
   * :param ward: The ward from the hospital's data.
   * :param caseRef: The case reference.
   * :return: The request.
   */
  static requestFor(ward, caseRef = "RR-0412") {
    return BridgeActionsTest.request({
      caseRef: caseRef,
      ward: ward.id,
      condition: ward.conditions[0],
      gestationWeeks: ward.minGestationWeeks ? 34 : undefined,
    });
  }

  /**
   * Give the reference of the nth hold this hospital makes, counting from 0.
   *
   * :param n: Which hold.
   * :return: Such as "IKT-H-4821".
   */
  static reference(n) {
    return `${HospitalData.CODE}-H-${HospitalData.FIRST_REFERENCE + n}`;
  }

  /**
   * Give the time of day some minutes from the pinned now.
   *
   * :param minutes: Minutes after 14:30.
   * :return: Such as "15:00 WAT".
   */
  static timeAfter(minutes) {
    return `${new BedDesk(HospitalData).timeOfDay(NOW + minutes * 60000)} WAT`;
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
   * The hospital's data has what the shared code and these tests rely on.
   */
  static testDataHasTheSharedWards() {
    for (const id of ["maternity", "obstetric_hdu", "paediatric", "adult_icu", "general_medical", "surgical"]) {
      assert.ok(HospitalData.ward(id), `js/hospital-data.js has no ${id} ward.`);
    }
    assert.ok(HospitalData.ward("maternity").free > 0);
    assert.ok(HospitalData.WARDS.some((ward) => ward.free === 0), "Give one ward no free bed, so the full-ward rule is tested.");
    assert.ok(HospitalData.WARDS.some((ward) => ward.free === 1), "Give one ward one free bed, so the last-bed rules are tested.");
    for (const group of BedDesk.BLOOD_GROUPS) {
      assert.ok(Number.isInteger(HospitalData.BLOOD_ON_HAND[group]), `No blood stock for ${group}.`);
    }
  }

  /**
   * Each rule of the hold check refuses with its own reason and field, and changes nothing.
   */
  static testEachRuleRefuses() {
    const desk = BridgeActionsTest.desk();
    const maternity = HospitalData.ward("maternity");
    const takes = maternity.conditions.map((id) => HospitalData.CONDITIONS[id]).join(", ").toLowerCase();
    const full = HospitalData.WARDS.find((ward) => ward.free === 0);
    const cases = [
      [{caseRef: "RR-412"}, "caseRef", "Give the clinic's case reference as RR- and four digits, such as RR-0412."],
      [{condition: "trauma"}, "condition", `${maternity.name} does not take trauma. It takes ${takes}.`],
      [{gestationWeeks: undefined}, "gestationWeeks", `Give the weeks of pregnancy for ${maternity.name}.`],
      [{gestationWeeks: maternity.minGestationWeeks - 1}, "gestationWeeks", `${maternity.name} takes pregnancies from ${maternity.minGestationWeeks} weeks.`],
      [{arrivalMinutes: HospitalData.MAX_ARRIVAL_MINUTES + 1}, "arrivalMinutes", `We hold a bed only for a patient arriving within ${HospitalData.MAX_ARRIVAL_MINUTES} minutes.`],
      [{...BridgeActionsTest.requestFor(full)}, "ward", `No bed is free in ${full.name} right now.`],
    ];
    const missing = BedDesk.BLOOD_GROUPS.find((group) => HospitalData.BLOOD_ON_HAND[group] === 0);
    if (missing) {
      cases.push([{bloodGroup: missing}, "bloodGroup", `${HospitalData.NAME} has no ${missing} blood on hand, so it cannot take a patient who may need it.`]);
    }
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
    const weeks = HospitalData.ward("maternity").minGestationWeeks;
    assert.equal(desk.checkHold(BridgeActionsTest.request({gestationWeeks: weeks, arrivalMinutes: HospitalData.MAX_ARRIVAL_MINUTES})).ok, true);
    assert.equal(desk.checkHold(BridgeActionsTest.request({arrivalMinutes: 1})).ok, true);
    const stocked = BedDesk.BLOOD_GROUPS.find((group) => HospitalData.BLOOD_ON_HAND[group] > 0);
    assert.equal(desk.checkHold(BridgeActionsTest.request({bloodGroup: stocked})).ok, true);
    const general = HospitalData.ward("general_medical");
    const held = desk.placeHold(BridgeActionsTest.requestFor(general));
    assert.equal(held.ok, true);
    assert.equal(held.gestationWeeks, null);
    assert.equal(held.bloodGroup, null);
  }

  /**
   * A hold takes a bed for the hospital's hold time, refuses a second hold for the same
   * case, and a ward with its last bed held refuses the next case. Once the hold runs out,
   * the bed is free again.
   */
  static testHoldTakesABedForItsTime() {
    const desk = BridgeActionsTest.desk();
    const last = HospitalData.WARDS.find((ward) => ward.free === 1);
    const held = desk.placeHold(BridgeActionsTest.requestFor(last));
    assert.equal(held.reference, BridgeActionsTest.reference(0));
    assert.equal(held.heldUntilTime, BridgeActionsTest.timeAfter(HospitalData.HOLD_MINUTES));
    assert.equal(held.askFor, last.askFor);
    assert.deepEqual(desk.placeHold(BridgeActionsTest.request()), {
      ok: false,
      reason: `Case RR-0412 already holds bed ${held.reference} here until ${held.heldUntilTime}.`,
      field: "caseRef",
    });
    assert.deepEqual(desk.checkHold(BridgeActionsTest.requestFor(last, "RR-0413")), {
      ok: false,
      reason: `No bed is free in ${last.name} right now.`,
      field: "ward",
    });
    const lastNow = () => desk.availability().find((ward) => ward.id === last.id);
    assert.equal(lastNow().freeBeds, 0);
    BedDesk.clock = () => NOW + HospitalData.HOLD_MINUTES * 60000;
    try {
      assert.equal(lastNow().freeBeds, 1);
      assert.equal(desk.holds()[0].status, "expired");
      assert.equal(desk.checkHold(BridgeActionsTest.requestFor(last, "RR-0413")).ok, true);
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
    assert.equal(board.wards.find((ward) => ward.id === "maternity").freeBeds, HospitalData.ward("maternity").free - 1);
    assert.deepEqual(board.bloodOnHand, HospitalData.BLOOD_ON_HAND);
    assert.deepEqual(board.today, {iso: "2026-12-18", text: "Fri, 18 Dec 2026"});
    assert.equal(board.hospital, HospitalData.NAME);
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
    const result = BedHoldWindow.start(BridgeActionsTest.request({arrivalMinutes: HospitalData.MAX_ARRIVAL_MINUTES + 1}), {callerOrigin: "http://127.0.0.1:8080"});
    assert.deepEqual(result, {ok: false, reason: `We hold a bed only for a patient arriving within ${HospitalData.MAX_ARRIVAL_MINUTES} minutes.`});
    assert.equal(document.body.children.length, 0);
  }

  /**
   * Accepting holds the bed and gives the clinic the reference, never anything typed.
   */
  static async testAcceptHoldsTheBed() {
    const desk = BridgeActionsTest.desk();
    const stocked = BedDesk.BLOOD_GROUPS.find((group) => HospitalData.BLOOD_ON_HAND[group] > 0);
    const window = BridgeActionsTest.open(BridgeActionsTest.request({bloodGroup: stocked}));
    // The demo notice comes first, as on every page of the site.
    assert.equal(window.notice.className, "demo-notice");
    assert.equal(window.notice.children[0].textContent, "Demo");
    assert.equal(window.notice.children[1], " with invented hospitals and data. Not for real emergencies.");
    assert.equal(window.main.children[0].className, "judge-banner");
    assert.equal(window.accept.textContent, "Accept and hold bed");
    assert.equal(window.accept.focused, true);
    const maternity = HospitalData.ward("maternity");
    const lines = window.main.children[2].children[0].children.map((child) => child.textContent);
    assert.deepEqual(lines, [
      "Case", "RR-0412",
      "Ward", `${maternity.name} (${maternity.free} free now)`,
      "Condition", "Severe pre-eclampsia",
      "Age band", "25 to 34",
      "Pregnancy", "34 weeks",
      "May need blood", `${stocked} (${HospitalData.BLOOD_ON_HAND[stocked]} units on hand)`,
      "Arriving in", "25 minutes",
      "Hold lasts", `${HospitalData.HOLD_MINUTES} minutes from acceptance`,
      "On arrival, ask for", maternity.askFor,
    ]);
    window.form.dispatch("submit");
    const result = await window.answer;
    assert.deepEqual(result, {
      ok: true,
      hospital: HospitalData.NAME,
      reference: BridgeActionsTest.reference(0),
      caseRef: "RR-0412",
      ward: "maternity",
      wardName: maternity.name,
      bloodGroup: stocked,
      heldUntil: BridgeActionsTest.timeAfter(HospitalData.HOLD_MINUTES),
      heldUntilIso: new Date(NOW + HospitalData.HOLD_MINUTES * 60000).toISOString(),
      holdMinutes: HospitalData.HOLD_MINUTES,
      askFor: maternity.askFor,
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
      reason: `${HospitalData.NAME} declined the referral: no specialist free to receive. Nothing is held.`,
    });
    assert.deepEqual(desk.holds(), []);
  }

  /**
   * When the last bed goes while the window is open, Accept shows why and only a decline
   * is left.
   */
  static async testLastBedGoneLeavesOnlyDecline() {
    const desk = BridgeActionsTest.desk();
    const last = HospitalData.WARDS.find((ward) => ward.free === 1);
    const window = BridgeActionsTest.open(BridgeActionsTest.requestFor(last));
    desk.placeHold(BridgeActionsTest.requestFor(last, "RR-0999"));
    window.form.dispatch("submit");
    const message = window.form.children[0];
    assert.equal(message.hidden, false);
    assert.equal(message.textContent, `No bed is free in ${last.name} right now. Decline the referral below.`);
    assert.equal(window.reason.focused, true);
    window.reason.value = "no_bed";
    window.decline.dispatch("click");
    assert.equal((await window.answer).reason, `${HospitalData.NAME} declined the referral: no bed free after all. Nothing is held.`);
    assert.equal(desk.holds().length, 1);
  }
}

test("the hospital's data has the wards the shared code relies on", BridgeActionsTest.testDataHasTheSharedWards);
test("each rule of the hold check refuses with its own reason", BridgeActionsTest.testEachRuleRefuses);
test("values at each limit are accepted", BridgeActionsTest.testLimitsAreAccepted);
test("a hold takes a bed for the hospital's hold time", BridgeActionsTest.testHoldTakesABedForItsTime);
test("the bridge shares the board and the hold with the clinic only", BridgeActionsTest.testSharedActionsListTheClinic);
test("the shared read leaves out the holds list", BridgeActionsTest.testSharedReadLeavesOutHolds);
test("a refused request opens no window", BridgeActionsTest.testRefusedRequestOpensNoWindow);
test("accepting holds the bed and returns only the hold", BridgeActionsTest.testAcceptHoldsTheBed);
test("declining holds nothing", BridgeActionsTest.testDeclineHoldsNothing);
test("when the last bed goes, only a decline is left", BridgeActionsTest.testLastBedGoneLeavesOnlyDecline);
