// Checks what Harbour Health Cover shares with the referring clinic: two reads, the plans
// and the cover check, with nothing that names a person.
// These tests use the real site code. They call no LLM provider.
import assert from "node:assert/strict";
import test from "node:test";

const { CoverDesk } = await import("../js/cover-desk.js");
const { CoverData } = await import("../js/cover-data.js");
const { registerActions } = await import("../bridge/bridge-actions.js");

// Friday 18 December 2026, 14:30 in Lagos.
const NOW = Date.parse("2026-12-18T13:30:00Z");
CoverDesk.clock = () => NOW;

/**
 * Checks for the insurer's bridge.
 */
class BridgeActionsTest {
  /**
   * The Referral Relay clinic, locally and once deployed.
   */
  static CLINIC = ["http://127.0.0.1:8080", "https://referral-relay.pages.dev"];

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
   * The bridge shares two reads with the clinic only, by exact origin.
   */
  static testSharedActionsListTheClinic() {
    const shared = BridgeActionsTest.shared();
    assert.deepEqual([...shared.keys()], ["get_plans", "check_cover"]);
    for (const definition of shared.values()) {
      assert.equal(definition.availability, "bridge");
      assert.equal(definition.effect, "read");
      assert.deepEqual(definition.callerOrigins, BridgeActionsTest.CLINIC);
    }
  }

  /**
   * The cover check takes a plan, a hospital and a kind of care, by id, and nothing else.
   */
  static testCoverCheckAsksForNoPerson() {
    const check = BridgeActionsTest.shared().get("check_cover");
    assert.deepEqual(Object.keys(check.inputSchema.properties), ["plan", "hospital", "careType"]);
    assert.deepEqual(check.inputSchema.required, ["plan", "hospital", "careType"]);
    assert.equal(check.inputSchema.additionalProperties, false);
    for (const property of Object.values(check.inputSchema.properties)) {
      assert.ok(Array.isArray(property.enum), "Each argument is one of a fixed list of ids.");
    }
    assert.match(check.description, /never a name, phone number, address, birth date or member number/);
  }

  /**
   * The shared check gives the same answer as the rules, for the design's case.
   */
  static testSharedCheckAnswers() {
    const args = {plan: "harbour_maternity_plus", hospital: "ikoyi_teaching", careType: "blood_transfusion"};
    const answer = BridgeActionsTest.shared().get("check_cover").execute(args);
    assert.deepEqual(answer, new CoverDesk().checkCover(args));
    assert.equal(answer.cover, "covered");
    assert.equal(answer.summary, "Harbour Maternity Plus covers blood transfusion at Ikoyi Teaching Hospital, up to ₦3,000,000 a year, with no co-payment.");
  }

  /**
   * The shared read gives every plan, today and the desk facts, and no page filter.
   */
  static testSharedReadGivesThePlans() {
    const plans = BridgeActionsTest.shared().get("get_plans").execute({});
    assert.equal(plans.insurer, CoverData.NAME);
    assert.deepEqual(plans.today, {iso: "2026-12-18", text: "Fri, 18 Dec 2026"});
    assert.deepEqual(plans.plans, new CoverDesk().plans());
    assert.deepEqual(plans.hospitals, CoverData.HOSPITALS);
    assert.deepEqual(plans.careTypes, CoverData.CARE_TYPES);
    assert.deepEqual(plans.desk, CoverData.DESK);
    assert.equal(plans.planShown, undefined);
  }

  /**
   * Every plan covers only known care and lists only known hospitals, and the care that
   * needs pre-authorisation is known too.
   */
  static testDataUsesKnownIds() {
    for (const plan of CoverData.PLANS) {
      for (const care of plan.careTypes) {
        assert.ok(care in CoverData.CARE_TYPES, `${plan.id} covers unknown care ${care}.`);
      }
      for (const hospital of plan.hospitals) {
        assert.ok(hospital in CoverData.HOSPITALS, `${plan.id} lists unknown hospital ${hospital}.`);
      }
    }
    for (const care of CoverData.PREAUTH_CARE) {
      assert.ok(care in CoverData.CARE_TYPES);
    }
  }
}

test("the bridge shares two reads with the clinic only", BridgeActionsTest.testSharedActionsListTheClinic);
test("the cover check asks for no person", BridgeActionsTest.testCoverCheckAsksForNoPerson);
test("the shared check gives the rules' answer", BridgeActionsTest.testSharedCheckAnswers);
test("the shared read gives the plans", BridgeActionsTest.testSharedReadGivesThePlans);
test("the plans use known ids", BridgeActionsTest.testDataUsesKnownIds);
