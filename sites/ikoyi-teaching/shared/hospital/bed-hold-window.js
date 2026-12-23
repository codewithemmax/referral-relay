// The write a hospital shares with the referring clinic: hold a bed for a referral.
// Shared by every hospital site (copied in by scripts/sync-shared.ts). bridge-actions.js
// registers it.
//
// A partner's request runs in a window on this site, not in the partner's page. The
// window shows the referral to the hospital's bed manager, who accepts and holds a bed or
// declines with a reason. The request carries no name, phone number, address or insurance
// number, and the window asks for none. The calling assistant gets back the hold's
// reference, the ward, how long it is held and whom to ask for, or the decline's reason.
import { BedDesk } from "./bed-desk.js";
import { HospitalData } from "../../js/hospital-data.js";

/**
 * Shares one write, made in one call, with the rules the page's own board uses.
 */
export class BedHoldWindow {
  /**
   * The confirm button's label, which says what it does.
   */
  static CONFIRM_LABEL = "Accept and hold bed";

  /**
   * The decline button's label.
   */
  static DECLINE_LABEL = "Decline";

  /**
   * The stylesheets the window loads, relative to this module.
   */
  static STYLES = ["../fonts.css", "../demo-notice.css", "../../css/tokens.css", "../../css/site.css"];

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
      name: "request_bed_hold",
      description: `Ask ${HospitalData.NAME} to hold one bed for a referral, in one call. Call website_get_bed_availability first and use its ward ids. Give only the case reference, ward, condition, age band, weeks of pregnancy for an obstetric ward, minutes until arrival and the blood group the patient may need: never a name, phone number, address or insurance number, and never ask for them. A window opens on this site, where the hospital's bed manager accepts or declines. It returns only once they have answered: with ok true, the bed is held and the result gives the hold reference, the ward, the time it is held until and whom to ask for. With ok false, nothing is held and reason says why, such as a decline.`,
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: callers,
      // The window shows the referral and asks the bed manager to accept or decline, so
      // the bridge's generic dialog of the raw arguments is not needed.
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["caseRef", "ward", "condition", "ageBand", "arrivalMinutes"],
        properties: {
          caseRef: {
            type: "string",
            minLength: 7,
            maxLength: 7,
            description: "The clinic's case reference, RR- and four digits, such as RR-0412.",
          },
          ward: {
            type: "string",
            enum: HospitalData.wardIds(),
            description: "A ward id from website_get_bed_availability.",
          },
          condition: {
            type: "string",
            enum: Object.keys(HospitalData.CONDITIONS),
            description: "The main condition, from the ward's conditionIds.",
          },
          ageBand: {
            type: "string",
            enum: Object.keys(HospitalData.AGE_BANDS),
            description: "The patient's age band. Never a birth date.",
          },
          gestationWeeks: {
            type: "integer",
            minimum: 1,
            maximum: 45,
            description: "Weeks of pregnancy. Required for an obstetric ward, left out otherwise.",
          },
          arrivalMinutes: {
            type: "integer",
            minimum: 1,
            maximum: 240,
            description: "Minutes until the patient arrives.",
          },
          bloodGroup: {
            type: "string",
            enum: BedDesk.BLOOD_GROUPS,
            description: "The blood group the patient may need, if a transfusion is likely. Left out otherwise.",
          },
        },
      },
      execute: BedHoldWindow.start,
    };
  }

  /**
   * Check the request with the hospital's rules, then show it to the bed manager.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the decline.
   */
  static start(args, context) {
    const desk = new BedDesk(HospitalData);
    // A request the hospital would refuse gets no window, only the reason.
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
      caller: BedHoldWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(BedHoldWindow.showForm.bind(null, state));
  }

  /**
   * Show the referral and the two answers, and wait for the bed manager.
   *
   * :param state: The desk, the request, the caller and whether the window is done.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `${HospitalData.NAME} · Referral`;
    BedHoldWindow.addStyles();
    const box = BedHoldWindow.element("main", "", "window wrap");
    box.append(
      BedHoldWindow.judgeBanner(),
      BedHoldWindow.intro(state),
      BedHoldWindow.summaryCard(state),
      BedHoldWindow.form(state, box),
    );
    document.body.append(BedHoldWindow.notice(), BedHoldWindow.header(), box);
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
    for (const path of BedHoldWindow.STYLES) {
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
    const notice = BedHoldWindow.element("p", "", "demo-notice");
    notice.setAttribute("role", "note");
    notice.append(BedHoldWindow.element("strong", "Demo"), ` ${BedHoldWindow.DEMO_NOTICE}`);
    return notice;
  }

  /**
   * Make the site's header, so the visitor sees whose window this is.
   *
   * :return: The header element.
   */
  static header() {
    const header = BedHoldWindow.element("header", "", "site-header");
    const row = BedHoldWindow.element("div", "", "wrap header-row");
    const brand = BedHoldWindow.element("span", "", "brand");
    const crest = document.createElement("img");
    crest.src = new URL("../../img/crest.svg", import.meta.url).href;
    crest.alt = "";
    crest.width = 40;
    crest.height = 40;
    const name = BedHoldWindow.element("span", "");
    name.append(
      BedHoldWindow.element("span", HospitalData.NAME, "brand-name"),
      BedHoldWindow.element("span", "Referral desk", "brand-sub"),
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
    const banner = BedHoldWindow.element("aside", "", "judge-banner");
    banner.setAttribute("aria-label", "Judge view");
    banner.append(
      BedHoldWindow.element("strong", "Judge view: you are the bed manager. "),
      "In a real network a person at this hospital answers this window. Accept to hold a bed, or decline with a reason.",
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
    const intro = BedHoldWindow.element("section", "", "intro");
    intro.append(
      BedHoldWindow.element("p", "Incoming referral", "kicker"),
      BedHoldWindow.element("h1", "Hold a bed for this patient?"),
      BedHoldWindow.element("p", `The assistant at the clinic on ${state.caller} asks us to hold a bed. The request carries no name, phone number, address or insurance number. The clinic gives those at handover.`, "lede"),
    );
    return intro;
  }

  /**
   * Show the referral and the bed it would take, with the hospital's own terms.
   *
   * :param state: The window's state, with the desk and the request.
   * :return: The summary section.
   */
  static summaryCard(state) {
    const card = BedHoldWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "The referral");
    const list = BedHoldWindow.element("dl", "", "facts");
    for (const [label, value] of BedHoldWindow.summaryLines(state.desk, state.request)) {
      list.append(BedHoldWindow.element("dt", label), BedHoldWindow.element("dd", value));
    }
    card.append(list);
    return card;
  }

  /**
   * List what the bed manager sees before answering.
   *
   * :param desk: The hospital's desk.
   * :param request: The request.
   * :return: A list of [label, value] pairs.
   */
  static summaryLines(desk, request) {
    const ward = desk.availability().find(BedHoldWindow.hasId.bind(null, request.ward));
    const lines = [
      ["Case", request.caseRef.trim()],
      ["Ward", `${ward.name} (${ward.freeBeds} free now)`],
      ["Condition", desk.conditionName(request.condition)],
      ["Age band", HospitalData.AGE_BANDS[request.ageBand]],
    ];
    if (ward.minGestationWeeks) {
      lines.push(["Pregnancy", `${request.gestationWeeks} weeks`]);
    }
    if (request.bloodGroup !== undefined) {
      lines.push(["May need blood", `${request.bloodGroup} (${HospitalData.BLOOD_ON_HAND[request.bloodGroup]} units on hand)`]);
    }
    lines.push(
      ["Arriving in", `${request.arrivalMinutes} minutes`],
      ["Hold lasts", `${HospitalData.HOLD_MINUTES} minutes from acceptance`],
      ["On arrival, ask for", HospitalData.ward(request.ward).askFor],
    );
    return lines;
  }

  /**
   * Tell whether an object has this id.
   *
   * :param id: The id.
   * :param item: The object.
   * :return: True when they match.
   */
  static hasId(id, item) {
    return item.id === id;
  }

  /**
   * Make the answer form: accept, or decline with a reason.
   *
   * :param state: The window's state. The form and its message are stored on it.
   * :param box: The window's content, replaced once the bed manager answers.
   * :return: The form.
   */
  static form(state, box) {
    const form = BedHoldWindow.element("form", "", "panel answer");
    form.noValidate = true;
    state.form = form;
    state.message = BedHoldWindow.element("p", "", "field-error");
    state.message.id = "hold-request-error";
    state.message.setAttribute("role", "alert");
    state.message.hidden = true;
    const accept = BedHoldWindow.element("button", BedHoldWindow.CONFIRM_LABEL);
    accept.type = "submit";
    const reasonLabel = BedHoldWindow.element("label", "Reason to decline");
    reasonLabel.htmlFor = "decline-reason";
    const reason = document.createElement("select");
    reason.id = "decline-reason";
    reason.name = "reason";
    for (const [id, text] of Object.entries(HospitalData.DECLINE_REASONS)) {
      reason.append(new Option(text, id));
    }
    const decline = BedHoldWindow.element("button", BedHoldWindow.DECLINE_LABEL, "secondary");
    decline.type = "button";
    const declineRow = BedHoldWindow.element("div", "", "decline-row");
    declineRow.append(reasonLabel, reason, decline);
    const actions = BedHoldWindow.element("div", "", "actions");
    actions.append(accept, declineRow);
    form.append(state.message, actions);
    form.addEventListener("submit", BedHoldWindow.submit.bind(null, state, box));
    decline.addEventListener("click", BedHoldWindow.decline.bind(null, state, box));
    return form;
  }

  /**
   * Hold the bed with the hospital's rules, checked again now.
   *
   * :param state: The window's state, with the form, the desk and the resolver.
   * :param box: The window's content, replaced once the bed is held.
   * :param event: The submit event.
   */
  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const held = state.desk.placeHold(state.request);
    if (!held.ok) {
      // The board changed since the request, such as the last bed going. Only a decline
      // is left.
      state.message.textContent = `${held.reason} Decline the referral below.`;
      state.message.hidden = false;
      state.form.querySelector("select").focus();
      return;
    }
    state.done = true;
    box.replaceChildren(BedHoldWindow.confirmation(state, held));
    state.resolve(BedHoldWindow.result(held));
  }

  /**
   * Show the held bed in this window.
   *
   * :param state: The window's state, with the caller's host.
   * :param held: The desk's hold.
   * :return: The confirmation section.
   */
  static confirmation(state, held) {
    const box = BedHoldWindow.element("section", "", "panel confirmation");
    box.append(
      BedHoldWindow.element("h2", `Bed held: ${held.reference}`),
      BedHoldWindow.element("p", `${held.wardName}, held until ${held.heldUntilTime} for case ${held.caseRef}. On arrival, ask for ${held.askFor}.`),
      BedHoldWindow.element("p", `This window closes now. The clinic on ${state.caller} gets the reference.`),
    );
    return box;
  }

  /**
   * End the action without a hold, after the bed manager declines.
   *
   * :param state: The window's state, with the form and the resolver.
   * :param box: The window's content.
   */
  static decline(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const reason = HospitalData.DECLINE_REASONS[state.form.querySelector("select").value] || "No reason given";
    const notice = BedHoldWindow.element("section", "", "panel");
    notice.append(
      BedHoldWindow.element("h2", "Referral declined"),
      BedHoldWindow.element("p", `Nothing is held. This window closes now, and the clinic on ${state.caller} is told: ${reason.toLowerCase()}.`),
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      declined: true,
      reason: `${HospitalData.NAME} declined the referral: ${reason.toLowerCase()}. Nothing is held.`,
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
      hospital: HospitalData.NAME,
      reference: held.reference,
      caseRef: held.caseRef,
      ward: held.ward,
      wardName: held.wardName,
      bloodGroup: held.bloodGroup,
      heldUntil: held.heldUntilTime,
      heldUntilIso: held.heldUntil,
      holdMinutes: held.holdMinutes,
      askFor: held.askFor,
      note: "Bed held. The hospital's bed manager accepted it in this site's window, which has now closed.",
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
