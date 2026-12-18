// Registers Harbour Health Cover's page operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method of the page object, so the assistant and the page's own
// controls share one set of rules. It imports the page script by the URL the page uses.
// The site has no irreversible action: checking cover reads and changes nothing.
import { App, CoverPage } from "./js/cover-page.js";
import { CoverDesk } from "./js/cover-desk.js";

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
    actions.register(SiteActions.showPlanAction());
    actions.register(SiteActions.checkCoverAction());
  }

  /**
   * Describe the read of the plans.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_plans",
      description: "Read Harbour Health Cover's plans now: today's date, each plan's id, yearly limit, co-payment, the care it covers and the hospitals in its network, the plan the page shows, the kinds of care by id, the care that needs pre-authorisation, the emergency rule and the desk facts. Changes nothing. Call it before answering about plans.",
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
   * Return a fresh copy of the plans.
   *
   * :return: The page state as plain data.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * Describe the plan filter.
   *
   * :return: The action definition.
   */
  static showPlanAction() {
    return {
      name: "show_plan",
      description: "Call it only when the visitor asks to see one plan, or all plans again. Filters the plan cards on the page. Changes no cover. Returns the updated plans.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["plan"],
        properties: {
          plan: {
            type: "string",
            enum: CoverPage.filterIds(),
            description: "A plan id from website_get_plans, or all.",
          },
        },
      },
      execute: SiteActions.showPlan,
    };
  }

  /**
   * Filter the plans through the page's own method.
   *
   * :param args: The validated arguments with plan.
   * :return: The updated plans.
   */
  static showPlan(args) {
    return App.page.showPlan(args.plan);
  }

  /**
   * Describe the cover check. The bridge shares the same check, from cover-desk.js.
   *
   * :return: The action definition.
   */
  static checkCoverAction() {
    return {
      name: "check_cover",
      description: CoverDesk.COVER_DESCRIPTION,
      effect: "read",
      inputSchema: CoverDesk.coverSchema(),
      execute: SiteActions.checkCover,
    };
  }

  /**
   * Check cover with the insurer's rules.
   *
   * :param args: The validated arguments.
   * :return: The answer, or {ok: false, reason, field}.
   */
  static checkCover(args) {
    return App.page.checkCover(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
