// The write Lagos Blood Service shares with the referring clinic: hold units of blood for
// a case, for the hospital that takes it. bridge-actions.js registers it.
//
// A partner's request runs in a window on this site, not in the partner's page. The
// window shows the request to the duty officer, who accepts and holds the units or
// declines with a reason. The request carries no name, phone number, address or insurance
// number, and the window asks for none. The calling assistant gets back the hold's
// reference, the units, how long they are held and how they reach the hospital, or the
// decline's reason.
import { BloodData } from "../js/blood-data.js";
import { UnitDesk } from "../js/unit-desk.js";

/**
 * Shares one write, made in one call, with the rules the page's own board uses.
 */
export class UnitHoldWindow {
  /**
   * The confirm button's label, which says what it does.
   */
  static CONFIRM_LABEL = "Accept and hold units";

  /**
   * The decline button's label.
   */
  static DECLINE_LABEL = "Decline";

  /**
   * The stylesheets the window loads, relative to this module.
   */
  static STYLES = ["../shared/fonts.css", "../shared/demo-notice.css", "../css/tokens.css", "../css/site.css"];

  /**
   * The demo notice every page of this site shows first.
   */
  static DEMO_NOTICE = "with invented hospitals and data. Not for real emergencies.";

  /**
   * Describe the shared write.
   *
   * :param callers: The exact origins that may make it. Never "*".
   * :return: The action definition.
   */
  static definition(callers) {
    return {
      name: "hold_units",
      description: "Ask Lagos Blood Service to hold units of one blood group for a case, for the hospital that takes it, in one call. Call website_get_stock first. Give only the case reference, blood group, units, hospital id and minutes until the hospital needs them: never a name, phone number, address or insurance number, and never ask for them. A window opens on this site, where the duty officer accepts or declines. It returns only once they have answered: with ok true, the units are held and the result gives the hold reference, the units, the time they are held until and how they reach the hospital. With ok false, nothing is held and reason says why, such as a decline.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: callers,
      // The window shows the request and asks the duty officer to accept or decline, so
      // the bridge's generic dialog of the raw arguments is not needed.
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["caseRef", "bloodGroup", "units", "forHospital", "neededInMinutes"],
        properties: {
          caseRef: {
            type: "string",
            minLength: 7,
            maxLength: 7,
            description: "The clinic's case reference, RR- and four digits, such as RR-0412.",
          },
          bloodGroup: {
            type: "string",
            enum: BloodData.groups(),
            description: "The blood group to hold.",
          },
          units: {
            type: "integer",
            minimum: 1,
            maximum: BloodData.MAX_UNITS,
            description: "How many units to hold.",
          },
          forHospital: {
            type: "string",
            enum: Object.keys(BloodData.HOSPITALS),
            description: "The hospital that takes the patient, by id from website_get_stock.",
          },
          neededInMinutes: {
            type: "integer",
            minimum: 1,
            maximum: 600,
            description: "Minutes until the hospital needs the units.",
          },
        },
      },
      execute: UnitHoldWindow.start,
    };
  }

  /**
   * Check the request with the service's rules, then show it to the duty officer.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the decline.
   */
  static start(args, context) {
    const desk = new UnitDesk();
    // A request the service would refuse gets no window, only the reason.
    const check = desk.checkHold(args);
    if (!check.ok) {
      return {
        ok: false,
        reason: check.reason,
      };
    }
    const state = {
      desk: desk,
      request: args,
      caller: UnitHoldWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(UnitHoldWindow.showForm.bind(null, state));
  }

  /**
   * Show the request and the two answers, and wait for the duty officer.
   *
   * :param state: The desk, the request, the caller and whether the window is done.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `${BloodData.NAME} · Hold request`;
    UnitHoldWindow.addStyles();
    const box = UnitHoldWindow.element("main", "", "window wrap");
    box.append(
      UnitHoldWindow.judgeBanner(),
      UnitHoldWindow.intro(state),
      UnitHoldWindow.summaryCard(state),
      UnitHoldWindow.form(state, box),
    );
    document.body.append(UnitHoldWindow.notice(), UnitHoldWindow.header(), box);
    state.form.querySelector("button").focus();
  }

  /**
   * Add the site's stylesheets to the page head, and the phone width: the bridge page has
   * no viewport of its own, so a phone would draw this window as a tiny desktop page.
   */
  static addStyles() {
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    document.head.append(viewport);
    for (const path of UnitHoldWindow.STYLES) {
      const sheet = document.createElement("link");
      sheet.rel = "stylesheet";
      sheet.href = new URL(path, import.meta.url).href;
      document.head.append(sheet);
    }
  }

  /**
   * Make the demo notice, the first thing on every page of this site.
   *
   * :return: The notice.
   */
  static notice() {
    const notice = UnitHoldWindow.element("p", "", "demo-notice");
    notice.setAttribute("role", "note");
    notice.append(UnitHoldWindow.element("strong", "Demo"), ` ${UnitHoldWindow.DEMO_NOTICE}`);
    return notice;
  }

  /**
   * Make the site's header, so the visitor sees whose window this is.
   *
   * :return: The header element.
   */
  static header() {
    const header = UnitHoldWindow.element("header", "", "site-header");
    const row = UnitHoldWindow.element("div", "", "wrap header-row");
    const brand = UnitHoldWindow.element("span", "", "brand");
    const crest = document.createElement("img");
    crest.src = new URL("../img/crest.svg", import.meta.url).href;
    crest.alt = "";
    crest.width = 40;
    crest.height = 40;
    const name = UnitHoldWindow.element("span", "");
    name.append(
      UnitHoldWindow.element("span", BloodData.NAME, "brand-name"),
      UnitHoldWindow.element("span", "Issue desk", "brand-sub"),
    );
    brand.append(crest, name);
    row.append(brand);
    header.append(row);
    return header;
  }

  /**
   * Say who answers here in the demo.
   *
   * :return: The banner.
   */
  static judgeBanner() {
    const banner = UnitHoldWindow.element("aside", "", "judge-banner");
    banner.setAttribute("aria-label", "Judge view");
    banner.append(
      UnitHoldWindow.element("strong", "Judge view: you are the duty officer. "),
      "In a real network a person at the blood service answers this window. Accept to hold the units, or decline with a reason.",
    );
    return banner;
  }

  /**
   * Say which site asked, and what the request carries.
   *
   * :param state: The window's state, with the caller's host.
   * :return: The intro section.
   */
  static intro(state) {
    const intro = UnitHoldWindow.element("section", "", "intro");
    intro.append(
      UnitHoldWindow.element("p", "Incoming request", "kicker"),
      UnitHoldWindow.element("h1", "Hold blood for this case?"),
      UnitHoldWindow.element("p", `The assistant at the clinic on ${state.caller} asks us to hold units for a hospital. The request carries no name, phone number, address or insurance number. The hospital cross-matches the patient.`, "lede"),
    );
    return intro;
  }

  /**
   * Show the request and the units it would take, with the service's own terms.
   *
   * :param state: The window's state, with the desk and the request.
   * :return: The summary section.
   */
  static summaryCard(state) {
    const card = UnitHoldWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "The request");
    const list = UnitHoldWindow.element("dl", "", "facts");
    for (const [label, value] of UnitHoldWindow.summaryLines(state.desk, state.request)) {
      list.append(UnitHoldWindow.element("dt", label), UnitHoldWindow.element("dd", value));
    }
    card.append(list);
    return card;
  }

  /**
   * List what the duty officer sees before answering.
   *
   * :param desk: The hospital's desk.
   * :param request: The request.
   * :return: A list of [label, value] pairs.
   */
  static summaryLines(desk, request) {
    const stock = desk.stock().find((item) => item.group === request.bloodGroup);
    return [
      ["Case", request.caseRef.trim()],
      ["Units", `${UnitDesk.unitsText(request.units)} ${request.bloodGroup} (${stock.free} free now)`],
      ["For", BloodData.HOSPITALS[request.forHospital]],
      ["Needed in", `${request.neededInMinutes} minutes`],
      ["Hold lasts", `${BloodData.HOLD_MINUTES / 60} hours from acceptance`],
    ];
  }

  /**
   * Make the answer form: accept, or decline with a reason.
   *
   * :param state: The window's state. The form and its message are stored on it.
   * :param box: The window's content, replaced once the duty officer answers.
   * :return: The form.
   */
  static form(state, box) {
    const form = UnitHoldWindow.element("form", "", "panel answer");
    form.noValidate = true;
    state.form = form;
    state.message = UnitHoldWindow.element("p", "", "field-error");
    state.message.id = "hold-request-error";
    state.message.setAttribute("role", "alert");
    state.message.hidden = true;
    const accept = UnitHoldWindow.element("button", UnitHoldWindow.CONFIRM_LABEL);
    accept.type = "submit";
    const reasonLabel = UnitHoldWindow.element("label", "Reason to decline");
    reasonLabel.htmlFor = "decline-reason";
    const reason = document.createElement("select");
    reason.id = "decline-reason";
    reason.name = "reason";
    for (const [id, text] of Object.entries(BloodData.DECLINE_REASONS)) {
      reason.append(new Option(text, id));
    }
    const decline = UnitHoldWindow.element("button", UnitHoldWindow.DECLINE_LABEL, "secondary");
    decline.type = "button";
    const declineRow = UnitHoldWindow.element("div", "", "decline-row");
    declineRow.append(reasonLabel, reason, decline);
    const actions = UnitHoldWindow.element("div", "", "actions");
    actions.append(accept, declineRow);
    form.append(state.message, actions);
    form.addEventListener("submit", UnitHoldWindow.submit.bind(null, state, box));
    decline.addEventListener("click", UnitHoldWindow.decline.bind(null, state, box));
    return form;
  }

  /**
   * Hold the units with the service's rules, checked again now.
   *
   * :param state: The window's state, with the form, the desk and the resolver.
   * :param box: The window's content, replaced once the units are held.
   * :param event: The submit event.
   */
  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const held = state.desk.placeHold(state.request);
    if (!held.ok) {
      // The stock changed since the request, such as the last units going. Only a
      // decline is left.
      state.message.textContent = `${held.reason} Decline the request below.`;
      state.message.hidden = false;
      state.form.querySelector("select").focus();
      return;
    }
    state.done = true;
    box.replaceChildren(UnitHoldWindow.confirmation(state, held));
    state.resolve(UnitHoldWindow.result(held));
  }

  /**
   * Show the held units in this window.
   *
   * :param state: The window's state, with the caller's host.
   * :param held: The desk's hold.
   * :return: The confirmation section.
   */
  static confirmation(state, held) {
    const box = UnitHoldWindow.element("section", "", "panel confirmation");
    box.append(
      UnitHoldWindow.element("h2", `Units held: ${held.reference}`),
      UnitHoldWindow.element("p", `${UnitDesk.unitsText(held.units)} ${held.bloodGroup} for ${held.forHospitalName}, held until ${held.heldUntilTime} for case ${held.caseRef}.`),
      UnitHoldWindow.element("p", `This window closes now. The clinic on ${state.caller} gets the reference.`),
    );
    return box;
  }

  /**
   * End the action without a hold, after the duty officer declines.
   *
   * :param state: The window's state, with the form and the resolver.
   * :param box: The window's content.
   */
  static decline(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const reason = BloodData.DECLINE_REASONS[state.form.querySelector("select").value] || "No reason given";
    const notice = UnitHoldWindow.element("section", "", "panel");
    notice.append(
      UnitHoldWindow.element("h2", "Request declined"),
      UnitHoldWindow.element("p", `Nothing is held. This window closes now, and the clinic on ${state.caller} is told: ${reason.toLowerCase()}.`),
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      declined: true,
      reason: `${BloodData.NAME} declined the request: ${reason.toLowerCase()}. Nothing is held.`,
    });
  }

  /**
   * Describe the hold for the calling assistant: the reference and what was held.
   *
   * :param held: The desk's hold.
   * :return: The result.
   */
  static result(held) {
    return {
      ok: true,
      service: BloodData.NAME,
      reference: held.reference,
      caseRef: held.caseRef,
      bloodGroup: held.bloodGroup,
      units: held.units,
      forHospital: held.forHospital,
      forHospitalName: held.forHospitalName,
      heldUntil: held.heldUntilTime,
      heldUntilIso: held.heldUntil,
      holdMinutes: held.holdMinutes,
      collection: "The hospital collects the units from the issue desk, or a courier delivers them, with the hold reference.",
      note: "Units held. The blood service's duty officer accepted it in this site's window, which has now closed.",
    };
  }

  /**
   * Give the host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin from the bridge, if any.
   * :return: The host, or "another site" when the origin is missing or not a URL.
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :param className: The class, or "" for none.
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }
}
