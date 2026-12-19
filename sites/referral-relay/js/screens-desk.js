// The desk's screens: today's cases, the new referral (need, sites, consent) and the
// night shift. Each returns {title, body, modal}. They read through the page object and
// change things only through its methods or the desk's rules.
import { ClinicData } from "./clinic-data.js";
import { ClinicDesk } from "./clinic-desk.js";
import { PrivacyGuard, RequestText } from "./request-text.js";
import { UI, badge, h, icon } from "./ui.js";

/**
 * The desk's screens.
 */
export class DeskScreens {
  /**
   * Draw a case's status badge.
   *
   * :param status: A status id from ClinicData.STATUSES.
   * :return: The badge.
   */
  static chip(status) {
    const info = ClinicData.STATUSES[status];
    return badge(info.label, info.tone);
  }

  /**
   * Draw a screen's heading block.
   *
   * :param crumbs: Links before the title, as [label, route] pairs.
   * :param title: The title.
   * :param lead: Text under the title, or null.
   * :param actions: Buttons on the right.
   * :param after: Elements after the title, such as a chip.
   * :return: The block.
   */
  static heading(crumbs, title, lead, actions = [], after = []) {
    return h("div.heading", {},
      h("div.heading-text", {},
        crumbs.length ? h("nav.crumbs", {"aria-label": "Breadcrumb"}, crumbs.map(([label, route], i) => route
          ? [h("a", {href: route}, label), h("span", {"aria-hidden": "true"}, " › ")]
          : h("span", {"aria-current": "page"}, label))) : null,
        h("div.title-row", {}, h("h1", {}, title), after),
        lead ? h("p.lead", {}, lead) : null),
      actions.length ? h("div.heading-actions", {}, actions) : null);
  }

  /**
   * Today's cases.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The screen.
   */
  static cases(page, state) {
    const all = page.visibleCases(state);
    const status = (item) => page.caseStatus(item, state);
    const filters = {
      all: {label: "All", test: () => true},
      needs_you: {label: "Needs you", test: (item) => ClinicData.STATUSES[status(item)].needsYou},
      open: {label: "Open", test: (item) => ClinicData.STATUSES[status(item)].open},
      handed_over: {label: "Handed over", test: (item) => status(item) === "handed_over"},
    };
    const query = page.view.query.toLowerCase();
    const matches = (item) => !query || [item.ref, item.need, item.patient, item.where, ClinicData.STATUSES[status(item)].label].join(" ").toLowerCase().includes(query);
    const shown = all.filter(filters[page.view.caseFilter].test).filter(matches);
    const selected = page.view.selected;
    for (const ref of [...selected]) {
      if (!all.some((item) => item.ref === ref)) {
        selected.delete(ref);
      }
    }
    const date = ClinicDesk.dateOf(page.desk.now());
    const held = all.filter((item) => status(item) === "held").length;
    const tiles = h("div.tiles", {},
      DeskScreens.tile("bed", "Open cases", all.filter(filters.open.test).length, held === 1 ? "1 bed held now" : `${held} beds held now`),
      DeskScreens.tile("warn", "Need you", all.filter(filters.needs_you.test).length, "declined, waiting, blocked", "danfo"),
      DeskScreens.tile("clock", "Median time to a bed", "11m", "last 30 days"),
      DeskScreens.tile("check", "Handed over today", all.filter(filters.handed_over.test).length, "both before 10:00", "muted"));
    const pills = h("div.pills", {role: "group", "aria-label": "Show cases"}, Object.entries(filters).map(([id, filter]) => h("button.pill" + (page.view.caseFilter === id ? ".on" : ""), {type: "button", "aria-pressed": String(page.view.caseFilter === id), onclick: () => {
      page.view.caseFilter = id;
      page.render();
    }}, filter.label, h("span.count", {}, String(all.filter(filter.test).length)))));
    const toolbar = h("div.table-tools", {},
      pills,
      query ? h("p.search-note", {}, `Matching “${page.view.query}”`, h("button.link-button", {type: "button", onclick: () => {
        page.view.query = "";
        page.render();
      }}, "Clear search")) : null,
      state.archived.length ? h("button.link-button", {type: "button", onclick: () => {
        page.desk.update({archived: []});
        page.render();
      }}, `Bring back ${state.archived.length} archived`) : null);
    const selection = selected.size ? h("div.selection", {role: "region", "aria-label": "Selected cases"},
      h("strong", {}, `${selected.size} selected`),
      h("button.button.small", {type: "button", onclick: () => DeskScreens.exportCases(all.filter((item) => selected.has(item.ref)), "summary", page, state)}, icon("download", 14), "Export summary"),
      h("button.button.small", {type: "button", onclick: () => {
        const refs = [...selected];
        page.desk.update({archived: [...state.archived, ...refs]});
        selected.clear();
        page.render();
        page.toast(`${refs.length} archived.`, "Archived cases leave today's list.", null);
      }}, icon("doc", 14), "Archive"),
      h("button.link-button.push", {type: "button", onclick: () => {
        selected.clear();
        page.render();
      }}, "Clear selection")) : null;
    const everyShown = shown.length > 0 && shown.every((item) => selected.has(item.ref));
    const rows = shown.map((item) => {
      const live = item.ref === ClinicData.CASE.ref;
      const route = `#/case/${item.ref}/board`;
      return h("tr" + (selected.has(item.ref) ? ".picked" : ""), {},
        h("td", {}, h("input", {type: "checkbox", "aria-label": `Select case ${item.ref}`, checked: selected.has(item.ref), onchange: (event) => {
          if (event.target.checked) {
            selected.add(item.ref);
          } else {
            selected.delete(item.ref);
          }
          page.render();
        }})),
        h("td", {}, h("a.mono", {href: route}, item.ref)),
        h("td", {}, h("strong.cell-title", {}, item.need), h("small", {}, item.patient)),
        h("td", {}, item.asked),
        h("td", {}, DeskScreens.chip(status(item))),
        h("td", {}, live && status(item) === "handed_over" ? ClinicData.PARTNERS[state.handover.hospital].short : item.where),
        h("td.muted", {}, item.age),
        h("td.row-actions", {},
          live ? h("a.icon-button", {href: "#/case/RR-0412/ask", "aria-label": `Ask the desk about ${item.ref}`}, icon("chat", 16)) : null,
          h("a.icon-button", {href: route, "aria-label": `Open case ${item.ref}`}, icon("arrow", 16))));
    });
    const table = h("table.cases", {},
      h("caption.visually-hidden", {}, "Today's cases"),
      h("thead", {}, h("tr", {},
        h("th", {scope: "col"}, h("input", {type: "checkbox", "aria-label": "Select every case shown", checked: everyShown, onchange: (event) => {
          for (const item of shown) {
            if (event.target.checked) {
              selected.add(item.ref);
            } else {
              selected.delete(item.ref);
            }
          }
          page.render();
        }})),
        h("th", {scope: "col"}, "Case"), h("th", {scope: "col"}, "Patient and need"), h("th", {scope: "col"}, "Asked"),
        h("th", {scope: "col"}, "Status"), h("th", {scope: "col"}, "Where"), h("th", {scope: "col"}, "Age"), h("th", {scope: "col"}, h("span.visually-hidden", {}, "Actions")))),
      h("tbody", {}, rows.length ? rows : h("tr", {}, h("td.empty", {colspan: "8"}, "No case matches. Clear the search or choose All."))));
    return {
      title: "Cases today",
      body: [
        DeskScreens.heading([], "Cases today", null, [
          h("button.button", {type: "button", onclick: () => DeskScreens.exportCases(all, "day", page, state)}, icon("download", 16), "Export day"),
          h("a.button.primary", {href: "#/new"}, icon("plus", 16), "New referral"),
        ]),
        h("p.kicker.above", {}, `${date.long} · day shift`),
        tiles,
        h("section.card.table-card", {"aria-label": "Cases"},
          toolbar,
          selection,
          h("div.table-scroll", {}, table),
          h("div.table-foot", {}, h("span", {}, `Showing ${shown.length} of ${all.length} cases`), h("span", {}, "Patient names never appear in this list."))),
      ],
    };
  }

  /**
   * Draw a figure tile.
   *
   * :param iconName: The icon.
   * :param label: The label.
   * :param value: The figure.
   * :param note: The line under it.
   * :param tone: The icon's colour: cobalt, danfo or muted.
   * :return: The tile.
   */
  static tile(iconName, label, value, note, tone = "cobalt") {
    return h("div.tile", {},
      h(`span.tile-icon.${tone}`, {"aria-hidden": "true"}, icon(iconName, 18)),
      h("div", {}, h("p.tile-label", {}, label), h("p.tile-value", {}, String(value)), h("p.tile-note", {}, note)));
  }

  /**
   * Download cases as CSV. Patient names are never in the case list, so never in the file.
   *
   * :param cases: The cases.
   * :param kind: "day" or "summary", for the file name.
   * :param page: The page object.
   * :param state: The saved state.
   */
  static exportCases(cases, kind, page, state) {
    const date = ClinicDesk.dateOf(page.desk.now());
    const lines = [["case", "need", "patient", "asked", "status", "where"].join(",")];
    for (const item of cases) {
      lines.push([item.ref, item.need, item.patient, item.asked, ClinicData.STATUSES[page.caseStatus(item, state)].label, item.where].map(UI.csvCell).join(","));
    }
    UI.download(`referral-relay-${kind}-${date.iso}.csv`, "text/csv", `${lines.join("\n")}\n`);
    page.toast(`${cases.length} cases exported.`, "The file has no patient names.");
  }

  /**
   * The form's current values: what the nurse typed, or the saved draft, or the case.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: An object with need and kept.
   */
  static formValues(page, state) {
    if (!page.view.form) {
      const need = state.draft ? state.draft.need : ClinicData.CASE.need;
      page.view.form = {
        need: structuredClone(need),
        bloodPressure: ClinicData.CASE.details.bloodPressure,
        kept: {name: ClinicData.CASE.kept.name, phone: ClinicData.CASE.kept.phone, cover: ClinicData.CASE.kept.cover},
      };
    }
    return page.view.form;
  }

  /**
   * Draw the new referral's steps.
   *
   * :param current: The current step, 1 to 4.
   * :return: The steps.
   */
  static stepper(current) {
    const steps = [
      ["doc", "Describe the need", "No names or phone numbers"],
      ["pin", "Choose who to ask", "Sites within 30 minutes"],
      ["shield", "Agree what is sent", "You see the exact text"],
      ["list", "Track replies", "Live board and ledger"],
    ];
    return h("ol.stepper", {}, steps.map(([name, title, note], i) => h("li" + (i + 1 === current ? ".on" : i + 1 < current ? ".done" : ""), {"aria-current": i + 1 === current ? "step" : false},
      h("span.step-icon", {"aria-hidden": "true"}, icon(i + 1 < current ? "check" : name, 16)),
      h("span.step-bar", {"aria-hidden": "true"}),
      h("strong", {}, `${i + 1}. ${title}`),
      h("small", {}, note))));
  }

  /**
   * The new referral: the need, the sites, or the consent card over the sites.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param step: "need", "sites" or "consent".
   * :return: The screen.
   */
  static newReferral(page, state, step) {
    if (step === "sites" || step === "consent") {
      const screen = DeskScreens.sites(page, state);
      if (step === "consent") {
        screen.modal = DeskScreens.consent(page, state);
        screen.title = "Agree what is sent";
      }
      return screen;
    }
    return DeskScreens.need(page, state);
  }

  /**
   * Read the need from the form's fields.
   *
   * :param form: The form element.
   * :return: An object with need, bloodPressure and kept.
   */
  static readForm(form) {
    const data = new FormData(form);
    const weeks = String(data.get("gestationWeeks") || "").trim();
    const units = Number(data.get("bloodUnits"));
    return {
      need: {
        ageBand: data.get("ageBand"),
        sex: data.get("sex"),
        condition: data.get("condition"),
        gestationWeeks: weeks === "" ? undefined : Number(weeks),
        needs: data.getAll("needs"),
        bloodGroup: data.get("bloodGroup"),
        bloodUnits: Number.isInteger(units) && units > 0 ? units : 2,
        urgency: data.get("urgency"),
      },
      bloodPressure: String(data.get("bloodPressure") || ""),
      kept: {name: String(data.get("keptName") || ""), phone: String(data.get("keptPhone") || ""), cover: String(data.get("keptCover") || "")},
    };
  }

  /**
   * Draw a labelled select.
   *
   * :param name: The field's name.
   * :param label: The label.
   * :param options: [value, text] pairs.
   * :param value: The chosen value.
   * :return: The field.
   */
  static select(name, label, options, value) {
    const id = `field-${name}`;
    return h("div.field", {},
      h("label", {for: id}, label),
      h("select", {id: id, name: name}, options.map(([key, text]) => h("option", {value: key, selected: key === value}, text))));
  }

  /**
   * Draw a labelled text input.
   *
   * :param name: The field's name.
   * :param label: The label.
   * :param value: The value.
   * :param extra: More attributes.
   * :return: The field.
   */
  static input(name, label, value, extra = {}) {
    const id = `field-${name}`;
    return h("div.field", {}, h("label", {for: id}, label), h("input", {id: id, name: name, value: value ?? "", ...extra}));
  }

  /**
   * Step 1: describe the need.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The screen.
   */
  static need(page, state) {
    const values = DeskScreens.formValues(page, state);
    const need = values.need;
    const preview = h("div.preview-body", {"aria-live": "polite"});
    const error = h("p.form-error", {role: "alert", hidden: true});
    const needCards = Object.entries(RequestText.NEEDS).map(([id, info]) => {
      const label = id === "blood" ? `${need.bloodGroup || "O+"} blood, ${need.bloodUnits || 2} units` : info.label;
      return h("label.check-card", {}, h("input", {type: "checkbox", name: "needs", value: id, checked: (need.needs || []).includes(id)}), h("span", {}, label));
    });
    const form = h("form.referral-form", {novalidate: true, "aria-describedby": "kept-note"},
      h("fieldset.card", {},
        h("legend", {}, "Clinical need"),
        h("div.grid-3", {},
          DeskScreens.select("ageBand", "Age band", Object.entries(RequestText.AGE_BANDS).map(([id, text]) => [id, text[0].toUpperCase() + text.slice(1)]), need.ageBand),
          DeskScreens.select("sex", "Sex", Object.entries(RequestText.SEXES).map(([id, info]) => [id, info.label]), need.sex),
          DeskScreens.input("gestationWeeks", "Weeks pregnant", need.gestationWeeks, {inputmode: "numeric", pattern: "[0-9]*", "aria-describedby": "weeks-hint"})),
        h("p.hint", {id: "weeks-hint"}, "Leave weeks empty when she is not pregnant."),
        h("div.grid-2", {},
          DeskScreens.select("condition", "Condition", Object.entries(RequestText.CONDITIONS), need.condition),
          DeskScreens.input("bloodPressure", "Blood pressure (handover sheet only)", values.bloodPressure, {autocomplete: "off"}))),
      h("fieldset.card", {},
        h("legend", {}, "What she needs"),
        h("div.grid-3.check-grid", {}, needCards),
        h("div.grid-3", {},
          DeskScreens.select("bloodGroup", "Blood group", RequestText.BLOOD_GROUPS.map((group) => [group, group]), need.bloodGroup || "O+"),
          DeskScreens.input("bloodUnits", "Units of blood", need.bloodUnits || 2, {inputmode: "numeric", pattern: "[0-9]*"})),
        h("fieldset.radios", {},
          h("legend", {}, "Urgency"),
          Object.entries(RequestText.URGENCY).map(([id, info]) => h("label", {}, h("input", {type: "radio", name: "urgency", value: id, checked: need.urgency === id}), info.label)))),
      h("fieldset.card.kept", {},
        h("legend", {}, icon("lock", 14), "Kept at the clinic"),
        h("p", {id: "kept-note"}, "Never sent with the request. A hospital sees these only after it accepts and you confirm."),
        h("div.grid-3", {},
          DeskScreens.input("keptName", "Full name", values.kept.name, {autocomplete: "off"}),
          DeskScreens.input("keptPhone", "Family phone", values.kept.phone, {autocomplete: "off", class: "mono"}),
          DeskScreens.input("keptCover", "Cover number", values.kept.cover, {autocomplete: "off", class: "mono"}))),
      error,
      h("div.form-actions", {},
        h("button.button.primary", {type: "submit"}, "Next: choose who to ask", icon("arrow", 16)),
        h("button.button", {type: "button", "data-save": "1"}, "Save as draft")));
    const update = () => {
      page.view.form = DeskScreens.readForm(form);
      DeskScreens.drawPreview(preview, page.view.form);
    };
    const save = () => {
      update();
      const result = page.desk.draftRequest(page.view.form.need, page.view.form.kept);
      if (!result.ok) {
        error.hidden = false;
        error.textContent = result.reason;
        const field = form.querySelector(`[name="${result.field}"]`);
        if (field) {
          field.focus();
        }
      } else {
        error.hidden = true;
      }
      return result;
    };
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (save().ok) {
        location.hash = "#/new/sites";
      }
    });
    form.querySelector("[data-save]").addEventListener("click", () => {
      if (save().ok) {
        page.toast("Draft saved.", "Nothing has left the clinic.");
      }
    });
    DeskScreens.drawPreview(preview, values);
    return {
      title: "New referral",
      body: [
        DeskScreens.heading([["Cases today", "#/cases"], ["New referral", null]], "New referral", null),
        DeskScreens.stepper(1),
        h("div.split", {},
          form,
          h("aside.preview", {"aria-label": "What hospitals will see"}, h("p.caps.danfo-text", {}, "What hospitals will see"), preview)),
      ],
    };
  }

  /**
   * Draw the request preview from the form's values.
   *
   * :param el: The preview's element.
   * :param values: The form's values.
   */
  static drawPreview(el, values) {
    const built = RequestText.build(values.need);
    if (!built.ok) {
      el.replaceChildren(h("p.preview-problem", {}, icon("warn", 16), built.reason));
      return;
    }
    const found = PrivacyGuard.scan(built.text, values.kept);
    const checks = ["Name removed", "Phone number removed", "Cover number removed", "Age shown as a 10-year band"];
    el.replaceChildren(
      h("p.preview-text", {}, built.text),
      h("p.preview-count", {}, h("span", {}, `${built.characters} characters`), h("span", {}, `consent card shows ${RequestText.MAX}`)),
      found.length
        ? h("p.preview-problem", {}, icon("shield", 16), `The privacy guard found a ${found.join(" and ")}. Change the need before you go on.`)
        : h("ul.preview-checks", {}, checks.map((text) => h("li", {}, icon("check", 14), text))));
  }

  /**
   * Step 2: choose who to ask.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The screen.
   */
  static sites(page, state) {
    const chosen = page.view.sites;
    const rows = Object.entries(ClinicData.PARTNERS).map(([id, partner]) => {
      const hospital = partner.role === "hospital";
      const on = hospital && chosen.includes(id);
      const chip = !hospital
        ? badge("Later", "grey")
        : partner.slow ? badge("Slow today", "danfo") : badge(on ? "Will ask" : "Not asked", on ? "cobalt" : "plain");
      return h("tr" + (on ? ".picked" : ""), {},
        h("td", {}, h("input", {type: "checkbox", id: `site-${id}`, checked: on, disabled: !hospital, "aria-describedby": hospital ? false : "later-note", onchange: (event) => {
          page.view.sites = event.target.checked ? [...chosen, id] : chosen.filter((item) => item !== id);
          page.render();
        }})),
        h("td", {}, h("label", {for: `site-${id}`}, h("strong.cell-title", {}, partner.name), h("small", {}, partner.kind))),
        h("td.mono", {}, partner.travel ? `${partner.travel} min` : "online"),
        h("td", {}, partner.usually),
        h("td", {}, chip));
    });
    const count = chosen.length;
    return {
      title: "Choose who to ask",
      body: [
        DeskScreens.heading([["Cases today", "#/cases"], ["New referral", "#/new"], ["Choose who to ask", null]], "Choose who to ask", "Sites within 30 minutes of the clinic. Each hospital gets the same text."),
        DeskScreens.stepper(2),
        h("section.card.table-card", {"aria-label": "Sites"},
          h("div.table-scroll", {}, h("table.sites", {},
            h("thead", {}, h("tr", {}, h("th", {scope: "col"}, h("span.visually-hidden", {}, "Ask")), h("th", {scope: "col"}, "Site"), h("th", {scope: "col"}, "Travel"), h("th", {scope: "col"}, "Usually"), h("th", {scope: "col"}, "Status"))),
            h("tbody", {}, rows))),
          h("p.table-foot", {id: "later-note"}, "The blood bank and the insurer get their own request, with its own consent card, after a hospital accepts.")),
        h("div.form-actions", {},
          h("a.button", {href: "#/new"}, icon("back", 16), "Back to the need"),
          count ? h("a.button.primary", {href: "#/new/consent"}, `Review and agree · ${count} ${count === 1 ? "hospital" : "hospitals"}`, icon("arrow", 16))
            : h("p.form-error", {role: "alert"}, "Choose at least one hospital to ask.")),
      ],
    };
  }

  /**
   * Step 3: the consent card over the sites.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The modal.
   */
  static consent(page, state) {
    const chosen = page.view.sites;
    const text = state.draft ? state.draft.text : ClinicData.REQUEST_TEXT;
    const many = chosen.length === 1 ? "hospital" : "hospitals";
    const send = () => {
      const result = page.desk.recordConsent(chosen);
      if (!result.ok) {
        page.toast("Nothing was sent.", result.reason);
        return;
      }
      page.desk.setDemoState("bed_held");
      location.hash = "#/case/RR-0412/board";
      page.toast(`You agreed at ${result.time}.`, "The board shows the replies.", "#/case/RR-0412/ledger", "View ledger");
    };
    // A routing slip: who it goes to, the exact words, and what stays behind.
    const near = text.length > RequestText.MAX - 15;
    const kept = ["Name", "Phone", "Address", "Cover number"];
    return h("div.scrim", {},
      h("div.modal.slip", {role: "dialog", "aria-modal": "true", "aria-labelledby": "consent-title", "aria-describedby": "consent-lead"},
        h("a.icon-button.modal-close", {href: "#/new/sites", "aria-label": "Close and go back"}, icon("x", 18)),
        h("p.slip-ref", {}, ClinicData.CASE.ref),
        h("h2", {id: "consent-title"}, `Send this request to ${chosen.length} ${many}?`),
        h("p.slip-lead", {id: "consent-lead"}, "Nothing leaves the clinic until you agree. Each hospital gets the same text."),
        h("ol.slip-route", {"aria-label": "Hospitals"}, chosen.map((id) => {
          const partner = ClinicData.PARTNERS[id];
          return h("li", {}, h("span.slip-code", {}, partner.code), h("span.slip-name", {}, partner.short), partner.travel ? h("span.slip-travel", {}, `${partner.travel} min`) : null);
        })),
        h("section.slip-text", {"aria-labelledby": "slip-text-title"},
          h("h3", {id: "slip-text-title"}, "Exact text they receive"),
          h("blockquote.exact", {}, text),
          h("p.slip-count" + (near ? ".near" : ""), {}, `${text.length} of ${RequestText.MAX} characters`)),
        h("section.slip-kept", {"aria-labelledby": "slip-kept-title"},
          h("h3", {id: "slip-kept-title"}, "Not included"),
          h("ul", {}, kept.map((item) => h("li", {}, h("span", {}, item), h("span.slip-bar", {"aria-hidden": "true"}), h("span.slip-removed", {}, "kept at the clinic"))))),
        h("p.slip-next", {}, h("strong", {}, "Next: "), "Blood bank and insurer get their own card after a hospital accepts"),
        h("div.modal-actions", {},
          h("a.button", {href: "#/new"}, "Edit request"),
          h("button.button.primary", {type: "button", "data-autofocus": "1", onclick: send}, icon("send", 16), `Send to ${chosen.length} ${many}`))));
  }

  /**
   * The night shift: no cases yet.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The screen.
   */
  static night(page, state) {
    return {
      title: "Night shift",
      body: [
        DeskScreens.heading([["Cases today", "#/cases"], ["Night shift", null]], "Night shift", "Cases opened from 20:00 to 08:00."),
        h("section.card.empty-card", {}, icon("clock", 24), h("h2", {}, "No night shift cases yet"), h("p", {}, "The night shift starts at 20:00. Cases it opens will show here and in today's list."), h("a.button", {href: "#/cases"}, "Back to today's cases")),
      ],
    };
  }

  /**
   * A route this page does not have.
   *
   * :param page: The page object.
   * :return: The screen.
   */
  static notFound(page) {
    return {
      title: "Page not found",
      body: [
        DeskScreens.heading([], "This page is not on the desk", "The link may be old."),
        h("a.button.primary", {href: "#/cases"}, "Go to today's cases"),
      ],
    };
  }
}
