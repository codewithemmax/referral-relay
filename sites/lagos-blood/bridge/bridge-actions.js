// The actions Lagos Blood Service shares with other agent sites, through its action
// bridge. The build names this file in bridge/agent-manifest.json. When another site's
// assistant calls this site, the bridge loads it in a hidden frame on this site's origin,
// which has no page. Only the names in the manifest's "actions.agentTools" reach a
// partner's agents.
import { BloodData } from "../js/blood-data.js";
import { UnitDesk } from "../js/unit-desk.js";
import { UnitHoldWindow } from "./unit-hold-window.js";

/**
 * Shares the stock board, and the request to hold units, with the referring clinic.
 *
 * A partner's agent calls them from the partner's page. The read runs here, in a hidden
 * frame on this site's origin, with this site's own code. The hold runs in a window on
 * this site, where the duty officer accepts or declines it (unit-hold-window.js). Nothing
 * here can see the page or this service's list of holds.
 */
class BridgeActions {
  /**
   * The sites allowed to call these actions, as exact origins with the port: the
   * Referral Relay clinic, locally and once deployed. Never "*".
   */
  static CALLERS = [
    "http://127.0.0.1:8080",
    "https://referral-relay.pages.dev",
  ];

  /**
   * Register the shared read and the hold.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(UnitHoldWindow.definition(BridgeActions.CALLERS));
  }

  /**
   * Describe the shared read of the stock board.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      // The page's own action has the same name and input, so the network's instructions
      // fit both.
      name: "get_stock",
      description: `Read ${BloodData.NAME}'s stock now: today's date, each blood group's units on the shelf, held and free, the hospitals it supplies by id, how long a hold lasts, the most units one hold takes, the latest a hold may be needed, and the issue desk facts. Changes nothing. Call it before answering about blood.`,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.readState,
    };
  }

  /**
   * Read the stock with the service's own rules, as a fresh page would. It leaves out the
   * holds list: those are the service's records, not the caller's.
   *
   * :return: The stock.
   */
  static readState() {
    const desk = new UnitDesk();
    const now = desk.now();
    return {
      service: BloodData.NAME,
      page: new URL("../", import.meta.url).href,
      today: desk.dateOf(now),
      timeNow: `${desk.timeOfDay(now)} WAT`,
      stock: desk.stock(),
      hospitals: {...BloodData.HOSPITALS},
      holdMinutes: BloodData.HOLD_MINUTES,
      maxUnits: BloodData.MAX_UNITS,
      maxNeededMinutes: BloodData.MAX_NEEDED_MINUTES,
      desk: {...BloodData.DESK},
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
