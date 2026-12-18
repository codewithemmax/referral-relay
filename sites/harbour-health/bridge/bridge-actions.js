// The actions Harbour Health Cover shares with other agent sites, through its action
// bridge. The build names this file in bridge/agent-manifest.json. When another site's
// assistant calls this site, the bridge loads it in a hidden frame on this site's origin,
// which has no page. Only the names in the manifest's "actions.agentTools" reach a
// partner's agents.
import { CoverData } from "../js/cover-data.js";
import { CoverDesk } from "../js/cover-desk.js";

/**
 * Shares the plans and the cover check with the referring clinic. Both only read: the
 * insurer books, claims and keeps nothing for a caller.
 */
class BridgeActions {
  /**
   * The sites allowed to call these actions, as exact origins with the port: the
   * Referral Relay clinic, locally and once deployed.
   */
  static CALLERS = [
    "http://127.0.0.1:8080",
    "https://referral-relay.pages.dev",
  ];

  /**
   * Register the two reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readPlansAction());
    actions.register(BridgeActions.checkCoverAction());
  }

  /**
   * Describe the shared read of the plans.
   *
   * :return: The action definition.
   */
  static readPlansAction() {
    return {
      // The page's own action has the same name and input, so the network's instructions
      // fit both.
      name: "get_plans",
      description: `Read ${CoverData.NAME}'s plans now: today's date, each plan's id, yearly limit, co-payment, the care it covers and the hospitals in its network, the kinds of care by id, the care that needs pre-authorisation, the emergency rule and the desk facts. Changes nothing. Call it before answering about plans.`,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.readPlans,
    };
  }

  /**
   * Read the plans with the insurer's own rules, as a fresh page would.
   *
   * :return: The plans.
   */
  static readPlans() {
    const desk = new CoverDesk();
    const now = desk.now();
    return {
      insurer: CoverData.NAME,
      page: new URL("../", import.meta.url).href,
      today: desk.dateOf(now),
      timeNow: `${desk.timeOfDay(now)} WAT`,
      plans: desk.plans(),
      hospitals: {...CoverData.HOSPITALS},
      careTypes: {...CoverData.CARE_TYPES},
      preauthCare: [...CoverData.PREAUTH_CARE],
      emergencyHours: CoverData.EMERGENCY_HOURS,
      desk: {...CoverData.DESK},
    };
  }

  /**
   * Describe the shared cover check, the same check as the page's.
   *
   * :return: The action definition.
   */
  static checkCoverAction() {
    return {
      name: "check_cover",
      description: CoverDesk.COVER_DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: CoverDesk.coverSchema(),
      execute: BridgeActions.checkCover,
    };
  }

  /**
   * Check cover with the insurer's own rules.
   *
   * :param args: The validated arguments.
   * :return: The answer, or {ok: false, reason, field}.
   */
  static checkCover(args) {
    return new CoverDesk().checkCover(args);
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
