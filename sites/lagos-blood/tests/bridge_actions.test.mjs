// Checks Lagos Blood Service's stock rules, the read it shares with the referring clinic,
// and the window where the duty officer accepts or declines a request to hold units.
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

const { UnitDesk } = await import("../js/unit-desk.js");
const { BloodData } = await import("../js/blood-data.js");
const { UnitHoldWindow } = await import("../bridge/unit-hold-window.js");
const { registerActions } = await import("../bridge/bridge-actions.js");

// Friday 18 December 2026, 14:30 in Lagos.
const NOW = Date.parse("2026-12-18T13:30:00Z");
UnitDesk.clock = () => NOW;

/**
 * Checks for the stock rules and what the bridge shares.
 */
class BridgeActionsTest {
  /**
   * The Referral Relay clinic, locally and once deployed.
   */
  static CLINIC = ["http://127.0.0.1:8080", "https://referral-relay.pages.dev"];

  /**
   * The only things a request may tell the blood service.
   */
  static REQUEST_FIELDS = ["caseRef", "bloodGroup", "units", "forHospital", "neededInMinutes"];

  /**
   * Give a fresh desk with no holds.
   *
   * :return: The desk.
   */
  static desk() {
    const desk = new UnitDesk();
    desk.store.clear();
    return desk;
  }

  /**
   * Give a request the service accepts: the design's case RR-0412.
   *
   * :param changes: Fields to change.
   * :return: The request.
   */
  static request(changes = {}) {
    return {
      caseRef: "RR-0412",
      bloodGroup: "O+",
      units: 2,
      forHospital: "ikoyi_teaching",
      neededInMinutes: 40,
      ...changes,
    };
  }

  /**
   * Give the reference of the nth hold the service makes, counting from 0.
   *
   * :param n: Which hold.
   * :return: Such as "LBS-U-3310".
   */
  static reference(n) {
    return `${BloodData.CODE}-U-${BloodData.FIRST_REFERENCE + n}`;
  }

  /**
   * Give the time of day some minutes from the pinned now.
   *
   * :param minutes: Minutes after 14:30.
   * :return: Such as "16:30 WAT".
   */
  static timeAfter(minutes) {
    return `${new UnitDesk().timeOfDay(NOW + minutes * 60000)} WAT`;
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
    const answer = UnitHoldWindow.start(request, {callerOrigin: "http://127.0.0.1:8080"});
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
   * The data has what these tests and the demo rely on.
   */
  static testDataHasEveryGroup() {
    assert.deepEqual(BloodData.groups(), ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"]);
    assert.ok(BloodData.STOCK["O+"] >= 2, "The demo case RR-0412 needs 2 units of O+.");
    assert.ok(BloodData.groups().some((group) => BloodData.STOCK[group] === 0), "Give one group no units, so the out-of-stock rule is tested.");
    assert.ok(BloodData.groups().some((group) => BloodData.STOCK[group] === 1), "Give one group one unit, so the last-unit rules are tested.");
    assert.deepEqual(Object.keys(BloodData.HOSPITALS), ["ikoyi_teaching", "mainland_general", "lekki_specialist"]);
  }

  /**
   * Each rule of the hold check refuses with its own reason and field, and changes nothing.
   */
  static testEachRuleRefuses() {
    const desk = BridgeActionsTest.desk();
    const out = BloodData.groups().find((group) => BloodData.STOCK[group] === 0);
    const cases = [
      [{caseRef: "RR-412"}, "caseRef", "Give the clinic's case reference as RR- and four digits, such as RR-0412."],
      [{bloodGroup: "C+"}, "bloodGroup", "This service does not know the blood group C+."],
      [{forHospital: "nowhere_general"}, "forHospital", "This service does not supply nowhere_general."],
      [{units: 0}, "units", "Give how many units to hold, 1 or more."],
      [{units: BloodData.MAX_UNITS + 1}, "units", `We hold at most ${BloodData.MAX_UNITS} units for one case. Call the issue desk for more.`],
      [{neededInMinutes: 0}, "neededInMinutes", "Give the minutes until the hospital needs the units."],
      [{neededInMinutes: BloodData.MAX_NEEDED_MINUTES + 1}, "neededInMinutes", `We hold units only for a hospital that needs them within ${BloodData.MAX_NEEDED_MINUTES} minutes.`],
      [{bloodGroup: out, units: 1}, "units", `We have none of ${out} free, not 1.`],
      [{bloodGroup: "O-", units: BloodData.STOCK["O-"] + 1}, "units", `We have only ${BloodData.STOCK["O-"]} units of O- free, not ${BloodData.STOCK["O-"] + 1}.`],
    ];
    for (const [changes, field, reason] of cases) {
      assert.deepEqual(desk.checkHold(BridgeActionsTest.request(changes)), {ok: false, reason: reason, field: field});
      assert.deepEqual(desk.placeHold(BridgeActionsTest.request(changes)), {ok: false, reason: reason, field: field});
    }
    assert.deepEqual(desk.holds(), []);
  }

  /**
   * Values exactly at each limit are accepted.
   */
  static testLimitsAreAccepted() {
    const desk = BridgeActionsTest.desk();
    assert.equal(desk.checkHold(BridgeActionsTest.request({units: BloodData.MAX_UNITS, neededInMinutes: BloodData.MAX_NEEDED_MINUTES})).ok, true);
    assert.equal(desk.checkHold(BridgeActionsTest.request({units: 1, neededInMinutes: 1})).ok, true);
    assert.equal(desk.checkHold(BridgeActionsTest.request({bloodGroup: "O-", units: BloodData.STOCK["O-"]})).ok, true);
  }

  /**
   * A hold takes units for the service's hold time and refuses a second hold for the same
   * case. With the last unit of a group held, the next case is refused. Once the hold runs
   * out, the units are free again.
   */
  static testHoldTakesUnitsForItsTime() {
    const desk = BridgeActionsTest.desk();
    const last = BloodData.groups().find((group) => BloodData.STOCK[group] === 1);
    const held = desk.placeHold(BridgeActionsTest.request({bloodGroup: last, units: 1}));
    assert.equal(held.reference, BridgeActionsTest.reference(0));
    assert.equal(held.heldUntilTime, BridgeActionsTest.timeAfter(BloodData.HOLD_MINUTES));
    assert.equal(held.forHospitalName, BloodData.HOSPITALS.ikoyi_teaching);
    assert.deepEqual(desk.placeHold(BridgeActionsTest.request()), {
      ok: false,
      reason: `Case RR-0412 already holds 1 unit of ${last} here, reference ${held.reference}, until ${held.heldUntilTime}.`,
      field: "caseRef",
    });
    assert.deepEqual(desk.checkHold(BridgeActionsTest.request({caseRef: "RR-0413", bloodGroup: last, units: 1})), {
      ok: false,
      reason: `We have none of ${last} free, not 1.`,
      field: "units",
    });
    const lastNow = () => desk.stock().find((item) => item.group === last);
    assert.deepEqual(lastNow(), {group: last, onShelf: 1, held: 1, free: 0});
    UnitDesk.clock = () => NOW + BloodData.HOLD_MINUTES * 60000;
    try {
      assert.equal(lastNow().free, 1);
      assert.equal(desk.holds()[0].status, "expired");
      assert.equal(desk.checkHold(BridgeActionsTest.request({caseRef: "RR-0413", bloodGroup: last, units: 1})).ok, true);
    } finally {
      UnitDesk.clock = () => NOW;
    }
  }

  /**
   * The bridge shares the stock and the hold with the clinic only, by exact origin, and
   * the hold asks for nothing that names a person.
   */
  static testSharedActionsListTheClinic() {
    const shared = BridgeActionsTest.shared();
    assert.deepEqual([...shared.keys()], ["get_stock", "hold_units"]);
    for (const definition of shared.values()) {
      assert.equal(definition.availability, "bridge");
      assert.deepEqual(definition.callerOrigins, BridgeActionsTest.CLINIC);
    }
    assert.equal(shared.get("get_stock").effect, "read");
    const hold = shared.get("hold_units");
    assert.equal(hold.effect, "irreversible");
    assert.equal(hold.confirmsInWindow, true);
    assert.deepEqual(Object.keys(hold.inputSchema.properties), BridgeActionsTest.REQUEST_FIELDS);
    assert.deepEqual(hold.inputSchema.required, BridgeActionsTest.REQUEST_FIELDS);
    assert.equal(hold.inputSchema.additionalProperties, false);
    assert.deepEqual(hold.inputSchema.properties.forHospital.enum, Object.keys(BloodData.HOSPITALS));
    assert.match(hold.description, /never a name, phone number, address or insurance number/);
  }

  /**
   * The shared read gives the same stock as the page, and leaves out the holds list.
   */
  static testSharedReadLeavesOutHolds() {
    const desk = BridgeActionsTest.desk();
    desk.placeHold(BridgeActionsTest.request());
    const stock = BridgeActionsTest.shared().get("get_stock").execute({});
    assert.deepEqual(stock.stock, desk.stock());
    assert.equal(stock.stock.find((item) => item.group === "O+").free, BloodData.STOCK["O+"] - 2);
    assert.deepEqual(stock.hospitals, BloodData.HOSPITALS);
    assert.deepEqual(stock.today, {iso: "2026-12-18", text: "Fri, 18 Dec 2026"});
    assert.equal(stock.service, BloodData.NAME);
    assert.equal(stock.holds, undefined);
    assert.equal(stock.groupShown, undefined);
    assert.ok(!JSON.stringify(stock).includes("RR-0412"));
  }

  /**
   * A request the service refuses opens no window and gives the reason.
   */
  static testRefusedRequestOpensNoWindow() {
    BridgeActionsTest.desk();
    document.body = new StubElement("body");
    const result = UnitHoldWindow.start(BridgeActionsTest.request({units: BloodData.MAX_UNITS + 1}), {callerOrigin: "http://127.0.0.1:8080"});
    assert.deepEqual(result, {ok: false, reason: `We hold at most ${BloodData.MAX_UNITS} units for one case. Call the issue desk for more.`});
    assert.equal(document.body.children.length, 0);
  }

  /**
   * Accepting holds the units and gives the clinic the reference, never anything typed.
   */
  static async testAcceptHoldsTheUnits() {
    const desk = BridgeActionsTest.desk();
    const window = BridgeActionsTest.open(BridgeActionsTest.request());
    // The demo notice comes first, as on every page of the site.
    assert.equal(window.notice.className, "demo-notice");
    assert.equal(window.notice.children[0].textContent, "Demo");
    assert.equal(window.notice.children[1], " with invented hospitals and data. Not for real emergencies.");
    assert.equal(window.main.children[0].className, "judge-banner");
    assert.equal(window.accept.textContent, "Accept and hold units");
    assert.equal(window.accept.focused, true);
    const lines = window.main.children[2].children[0].children.map((child) => child.textContent);
    assert.deepEqual(lines, [
      "Case", "RR-0412",
      "Units", `2 units O+ (${BloodData.STOCK["O+"]} free now)`,
      "For", BloodData.HOSPITALS.ikoyi_teaching,
      "Needed in", "40 minutes",
      "Hold lasts", `${BloodData.HOLD_MINUTES / 60} hours from acceptance`,
    ]);
    window.form.dispatch("submit");
    const result = await window.answer;
    assert.deepEqual(result, {
      ok: true,
      service: BloodData.NAME,
      reference: BridgeActionsTest.reference(0),
      caseRef: "RR-0412",
      bloodGroup: "O+",
      units: 2,
      forHospital: "ikoyi_teaching",
      forHospitalName: BloodData.HOSPITALS.ikoyi_teaching,
      heldUntil: BridgeActionsTest.timeAfter(BloodData.HOLD_MINUTES),
      heldUntilIso: new Date(NOW + BloodData.HOLD_MINUTES * 60000).toISOString(),
      holdMinutes: BloodData.HOLD_MINUTES,
      collection: "The hospital collects the units from the issue desk, or a courier delivers them, with the hold reference.",
      note: "Units held. The blood service's duty officer accepted it in this site's window, which has now closed.",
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
    window.reason.value = "no_courier";
    window.decline.dispatch("click");
    assert.deepEqual(await window.answer, {
      ok: false,
      declined: true,
      reason: `${BloodData.NAME} declined the request: no courier free to deliver in time. Nothing is held.`,
    });
    assert.deepEqual(desk.holds(), []);
  }

  /**
   * When the last unit goes while the window is open, Accept shows why and only a decline
   * is left.
   */
  static async testLastUnitGoneLeavesOnlyDecline() {
    const desk = BridgeActionsTest.desk();
    const last = BloodData.groups().find((group) => BloodData.STOCK[group] === 1);
    const window = BridgeActionsTest.open(BridgeActionsTest.request({bloodGroup: last, units: 1}));
    desk.placeHold(BridgeActionsTest.request({caseRef: "RR-0999", bloodGroup: last, units: 1}));
    window.form.dispatch("submit");
    const message = window.form.children[0];
    assert.equal(message.hidden, false);
    assert.equal(message.textContent, `We have none of ${last} free, not 1. Decline the request below.`);
    assert.equal(window.reason.focused, true);
    window.reason.value = "low_stock";
    window.decline.dispatch("click");
    assert.equal((await window.answer).reason, `${BloodData.NAME} declined the request: stock is needed for another emergency. Nothing is held.`);
    assert.equal(desk.holds().length, 1);
  }
}

test("the data has every blood group and the cases the rules need", BridgeActionsTest.testDataHasEveryGroup);
test("each rule of the hold check refuses with its own reason", BridgeActionsTest.testEachRuleRefuses);
test("values at each limit are accepted", BridgeActionsTest.testLimitsAreAccepted);
test("a hold takes units for the service's hold time", BridgeActionsTest.testHoldTakesUnitsForItsTime);
test("the bridge shares the stock and the hold with the clinic only", BridgeActionsTest.testSharedActionsListTheClinic);
test("the shared read leaves out the holds list", BridgeActionsTest.testSharedReadLeavesOutHolds);
test("a refused request opens no window", BridgeActionsTest.testRefusedRequestOpensNoWindow);
test("accepting holds the units and returns only the hold", BridgeActionsTest.testAcceptHoldsTheUnits);
test("declining holds nothing", BridgeActionsTest.testDeclineHoldsNothing);
test("when the last unit goes, only a decline is left", BridgeActionsTest.testLastUnitGoneLeavesOnlyDecline);
