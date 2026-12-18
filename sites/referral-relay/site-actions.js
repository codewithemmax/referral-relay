// Registers the clinic page's operations with the agent runtime. agent-manifest.json will
// load this module through "actions.module". The definitions are in js/clinic-actions.js;
// each runs a method of the page object, imported by the URL index.html loads it from.
import { App } from "./js/clinic-page.js";
import { ClinicActions } from "./js/clinic-actions.js";

/**
 * Give the page object.
 *
 * :return: App.page.
 */
function currentPage() {
  return App.page;
}

/**
 * Register every site action with the runtime.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  for (const definition of ClinicActions.definitions(currentPage)) {
    actions.register(definition);
  }
}
