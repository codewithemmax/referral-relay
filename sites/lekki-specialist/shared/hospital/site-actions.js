// Registers a hospital page's operations with the agent runtime. Shared by every hospital
// site (copied in by scripts/sync-shared.ts); each site's site-actions.js re-exports it,
// and agent-manifest.json loads that file through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method of the page object, so the assistant and the page's own
// controls share one set of rules. It imports the page script by the URL the page uses.
import { App, HospitalPage } from "./hospital-page.js";
import { HospitalData } from "../../js/hospital-data.js";

/**
 * Describes the page's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.showWardAction());
    actions.register(SiteActions.releaseHoldAction());
  }

  /**
   * Describe the read of the bed board.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_bed_availability",
      description: `Read ${HospitalData.NAME}'s bed board now: today's date, each ward's free beds after holds, beds held for referrals, total beds, the conditions it takes and its note, blood on hand by group, the ward the board shows, the beds held from referrals in this browser, and the referral desk facts. Call it before answering about beds or holds, and again in each turn that needs it: the board changes.`,
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /**
   * Return a fresh copy of the board.
   *
   * :return: The page state as plain data.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * Describe the board's ward filter.
   *
   * :return: The action definition.
   */
  static showWardAction() {
    return {
      name: "show_ward",
      description: "Call it only when the visitor asks to see one ward, or all wards again. Filters the visible bed board to that ward. Holds nothing and changes no bed. Returns the updated board.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["ward"],
        properties: {
          ward: {
            type: "string",
            enum: HospitalPage.filterIds(),
            description: "A ward id from website_get_bed_availability, or all.",
          },
        },
      },
      execute: SiteActions.showWard,
    };
  }

  /**
   * Filter the board through the page's own method.
   *
   * :param args: The validated arguments with ward.
   * :return: The updated board.
   */
  static showWard(args) {
    return App.page.showWard(args.ward);
  }

  /**
   * Describe releasing a held bed, which the visitor confirms.
   *
   * :return: The action definition.
   */
  static releaseHoldAction() {
    return {
      name: "release_hold",
      description: `Release a bed held for a referral, so the ward counts it as free again. Use a reference from the holds in website_get_bed_availability, such as ${HospitalData.CODE}-H-${HospitalData.FIRST_REFERENCE}. The browser asks the visitor to confirm. The site refuses a hold that is unknown, already released or run out. Returns the released hold.`,
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["reference"],
        properties: {
          reference: {
            type: "string",
            minLength: 1,
            maxLength: 20,
            description: `The hold's reference from website_get_bed_availability, such as ${HospitalData.CODE}-H-${HospitalData.FIRST_REFERENCE}.`,
          },
        },
      },
      execute: SiteActions.releaseHold,
    };
  }

  /**
   * Release through the method the page's own button uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The released hold, or {ok: false, reason, field}.
   */
  static releaseHold(args) {
    return App.page.releaseHold(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
