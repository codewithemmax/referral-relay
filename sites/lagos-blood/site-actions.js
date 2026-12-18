// Registers Lagos Blood Service's page operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method of the page object, so the assistant and the page's own
// controls share one set of rules. It imports the page script by the URL the page uses.
import { App, BloodPage } from "./js/blood-page.js";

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
    actions.register(SiteActions.showGroupAction());
    actions.register(SiteActions.releaseUnitsAction());
  }

  /**
   * Describe the read of the stock.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_stock",
      description: "Read Lagos Blood Service's stock now: today's date, each blood group's units free to hold, held for cases and on the shelf, the group the page shows, the hospitals it supplies, the hold terms, the units held in this browser, and the desk facts. Call it before answering about blood or holds, and again in each turn that needs it: stock changes.",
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
   * Return a fresh copy of the stock.
   *
   * :return: The page state as plain data.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * Describe the stock table's group filter.
   *
   * :return: The action definition.
   */
  static showGroupAction() {
    return {
      name: "show_group",
      description: "Call it only when the visitor asks to see one blood group, or all groups again. Filters the visible stock table. Holds nothing and changes no stock. Returns the updated stock.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["group"],
        properties: {
          group: {
            type: "string",
            enum: BloodPage.filterIds(),
            description: "A blood group such as O+, or all.",
          },
        },
      },
      execute: SiteActions.showGroup,
    };
  }

  /**
   * Filter the stock through the page's own method.
   *
   * :param args: The validated arguments with group.
   * :return: The updated stock.
   */
  static showGroup(args) {
    return App.page.showGroup(args.group);
  }

  /**
   * Describe releasing held units, which the visitor confirms.
   *
   * :return: The action definition.
   */
  static releaseUnitsAction() {
    return {
      name: "release_units",
      description: "Release units held for a case, so they go back into stock. Use a reference from the holds in website_get_stock, such as LBS-U-3310. The browser asks the visitor to confirm. The site refuses a hold that is unknown, already released or run out. Returns the released hold.",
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
            description: "The hold's reference from website_get_stock, such as LBS-U-3310.",
          },
        },
      },
      execute: SiteActions.releaseUnits,
    };
  }

  /**
   * Release through the method the page's own button uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The released hold, or {ok: false, reason, field}.
   */
  static releaseUnits(args) {
    return App.page.releaseHold(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
