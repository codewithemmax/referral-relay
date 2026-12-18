// The actions a hospital shares with other agent sites, through its action bridge. Shared
// by every hospital site (copied in by scripts/sync-shared.ts); each site's
// bridge/bridge-actions.js re-exports it, and the build names that file in
// bridge/agent-manifest.json. When another site's assistant calls this site, the bridge
// loads it in a hidden frame on this site's origin, which has no page. Only the names in
// the manifest's "actions.agentTools" reach a partner's agents.
import { BedDesk } from "./bed-desk.js";
import { HospitalData } from "../../js/hospital-data.js";
import { BedHoldWindow } from "./bed-hold-window.js";

/**
 * Shares the bed board, and the request to hold a bed, with the referring clinic.
 *
 * A partner's agent calls them from the partner's page. The read runs here, in a hidden
 * frame on this site's origin, with this site's own code. The hold runs in a window on
 * this site, where the hospital's bed manager accepts or declines it
 * (bed-hold-window.js). Nothing here can see the page or this hospital's list of holds.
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
    actions.register(BedHoldWindow.definition(BridgeActions.CALLERS));
  }

  /**
   * Describe the shared read of the bed board.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      // The page's own action has the same name and input, so the network's instructions
      // fit both.
      name: "get_bed_availability",
      description: `Read ${HospitalData.NAME}'s bed board now: today's date, each ward's id, free beds, total beds, the conditions it takes and the fewest weeks of pregnancy an obstetric ward takes, blood on hand by group, how long a hold lasts, the longest journey a hold waits for, and the referral desk facts. Changes nothing. Call it before answering about beds.`,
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
   * Read the board with the hospital's own rules, as a fresh page would. It leaves out
   * the holds list: those are the hospital's records, not the caller's.
   *
   * :return: The board.
   */
  static readState() {
    const desk = new BedDesk(HospitalData);
    const now = desk.now();
    return {
      hospital: HospitalData.NAME,
      page: new URL("../../", import.meta.url).href,
      today: desk.dateOf(now),
      timeNow: `${desk.timeOfDay(now)} WAT`,
      wards: desk.availability(),
      bloodOnHand: desk.bloodOnHand(),
      holdMinutes: HospitalData.HOLD_MINUTES,
      maxArrivalMinutes: HospitalData.MAX_ARRIVAL_MINUTES,
      referralDesk: {...HospitalData.REFERRAL_DESK},
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
