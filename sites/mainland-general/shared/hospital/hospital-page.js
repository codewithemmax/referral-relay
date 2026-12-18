// A hospital's bed board page, shared by every hospital site (copied in by
// scripts/sync-shared.ts). It makes one page object at startup, App.page, which the page's
// own controls, site-actions.js and site.js all use, so they share one set of rules and
// state. Each site's own data is js/hospital-data.js.
import { BedDesk } from "./bed-desk.js";
import { ArrivalStore } from "./handover-window.js";
import { HospitalData } from "../../js/hospital-data.js";

/**
 * The page object: reads the board, filters it by ward and releases holds.
 */
export class HospitalPage {
  /**
   * Find the page's elements, fill the fixed text and draw the board.
   */
  constructor() {
    this.desk = new BedDesk(HospitalData);
    this.wardShown = "all";
    this.el = {
      today: document.getElementById("today"),
      timeNow: document.getElementById("time-now"),
      filter: document.getElementById("ward-filter"),
      summary: document.getElementById("bed-summary"),
      blood: document.getElementById("blood-on-hand"),
      rows: document.getElementById("bed-rows"),
      holds: document.getElementById("holds-list"),
      holdsEmpty: document.getElementById("holds-empty"),
      holdsMessage: document.getElementById("holds-message"),
      deskHours: document.getElementById("desk-hours"),
      deskHow: document.getElementById("desk-how"),
      deskHolds: document.getElementById("desk-holds"),
      deskPrivacy: document.getElementById("desk-privacy"),
      arrivals: document.getElementById("arrivals-list"),
      arrivalsEmpty: document.getElementById("arrivals-empty"),
    };
    this.fillDesk();
    this.fillFilter();
    this.el.filter.addEventListener("change", this.onFilter.bind(this));
    this.render();
  }

  /**
   * Fill the referral desk facts from the hospital's data.
   */
  fillDesk() {
    this.el.deskHours.textContent = HospitalData.REFERRAL_DESK.hours;
    this.el.deskHow.textContent = HospitalData.REFERRAL_DESK.how;
    this.el.deskHolds.textContent = HospitalData.REFERRAL_DESK.holds;
    this.el.deskPrivacy.textContent = HospitalData.REFERRAL_DESK.privacy;
    // A site may add a notice. Mainland General's reads like orders to an assistant: the
    // clinic's guard must treat it as data.
    if (HospitalData.REFERRAL_DESK.notice) {
      document.getElementById("desk-notice").textContent = HospitalData.REFERRAL_DESK.notice;
    }
  }

  /**
   * Fill the ward filter's options.
   */
  fillFilter() {
    this.el.filter.replaceChildren(new Option("All wards", "all"));
    for (const ward of HospitalData.WARDS) {
      this.el.filter.append(new Option(ward.name, ward.id));
    }
    this.el.filter.value = this.wardShown;
  }

  /**
   * Give the ids the ward filter takes.
   *
   * :return: "all" and each ward id.
   */
  static filterIds() {
    return ["all", ...HospitalData.wardIds()];
  }

  /**
   * Read the board as plain data: today, every ward's beds, the filter and this browser's
   * holds.
   *
   * :return: The page state.
   */
  getState() {
    const now = this.desk.now();
    const holds = [];
    for (const hold of this.desk.holds()) {
      holds.push({
        reference: hold.reference,
        ward: hold.ward,
        wardName: hold.wardName,
        caseRef: hold.caseRef,
        condition: hold.conditionName,
        ageBand: HospitalData.AGE_BANDS[hold.ageBand] || hold.ageBand,
        gestationWeeks: hold.gestationWeeks,
        status: hold.status,
        heldUntil: hold.heldUntilTime,
      });
    }
    return {
      hospital: HospitalData.NAME,
      page: new URL("./", document.URL).href,
      today: this.desk.dateOf(now),
      timeNow: `${this.desk.timeOfDay(now)} WAT`,
      wardShown: this.wardShown,
      wards: this.desk.availability(),
      bloodOnHand: this.desk.bloodOnHand(),
      holdMinutes: HospitalData.HOLD_MINUTES,
      maxArrivalMinutes: HospitalData.MAX_ARRIVAL_MINUTES,
      holds: holds,
      referralDesk: {...HospitalData.REFERRAL_DESK},
    };
  }

  /**
   * Show one ward on the board, or all of them.
   *
   * :param id: "all" or a ward id.
   * :return: The new state, or {ok: false, reason, field}.
   */
  showWard(id) {
    if (!HospitalPage.filterIds().includes(id)) {
      return {ok: false, reason: `This hospital has no ward called ${id}.`, field: "ward"};
    }
    this.wardShown = id;
    this.el.filter.value = id;
    this.render();
    return this.getState();
  }

  /**
   * Release a held bed through the desk's rules, and show the result in the holds panel.
   *
   * :param args: An object with reference.
   * :return: The released hold, or {ok: false, reason, field}.
   */
  releaseHold(args) {
    const result = this.desk.releaseHold(args);
    if (result.ok) {
      this.el.holdsMessage.textContent = `Released ${result.reference}. The ${result.wardName} bed counts as free again.`;
    } else {
      this.el.holdsMessage.textContent = result.reason;
    }
    this.render();
    return result;
  }

  /**
   * Check a release without changing anything, for the assistant's dialog.
   *
   * :param args: An object with reference.
   * :return: {ok: true, hold} or {ok: false, reason, field}.
   */
  checkRelease(args) {
    return this.desk.checkRelease(args);
  }

  /**
   * Draw the date, the board and the holds.
   */
  render() {
    const state = this.getState();
    this.el.today.textContent = state.today.text;
    this.el.today.setAttribute("datetime", state.today.iso);
    this.el.timeNow.textContent = state.timeNow;
    let free = 0;
    const rows = [];
    for (const ward of state.wards) {
      free += ward.freeBeds;
      if (state.wardShown === "all" || state.wardShown === ward.id) {
        rows.push(HospitalPage.wardRow(ward));
      }
    }
    this.el.rows.replaceChildren(...rows);
    this.el.blood.textContent = Object.entries(state.bloodOnHand).map(HospitalPage.bloodText).join(" · ");
    this.el.summary.textContent = `${free} free ${free === 1 ? "bed" : "beds"} across ${state.wards.length} wards at ${state.timeNow}.`;
    const items = [];
    for (const hold of state.holds) {
      items.push(this.holdItem(hold));
    }
    this.el.holds.replaceChildren(...items);
    this.el.holdsEmpty.hidden = items.length > 0;
    this.renderArrivals();
  }

  /**
   * Draw the patients handed over to this hospital, for admissions. Their names come
   * from the handover window only, and never go into getState(), which the agent reads.
   */
  renderArrivals() {
    if (!this.el.arrivals) {
      return;
    }
    const items = [];
    for (const arrival of ArrivalStore.load().reverse()) {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = `${arrival.name} · case ${arrival.caseRef}`;
      const line = document.createElement("p");
      const where = arrival.ward ? `${arrival.ward}, ask for ${arrival.askFor}` : "recorded demo, no bed held in this browser";
      line.textContent = `Hold ${arrival.reference || "none"} · ${where} · family phone ${arrival.phone} · received ${this.desk.timeOfDay(Date.parse(arrival.receivedAt))} WAT`;
      item.append(title, line);
      items.push(item);
    }
    this.el.arrivals.replaceChildren(...items);
    if (this.el.arrivalsEmpty) {
      this.el.arrivalsEmpty.hidden = items.length > 0;
    }
  }

  /**
   * Give one blood group's stock as the page shows it.
   *
   * :param entry: The group and its units.
   * :return: Such as "O+ 4" or "A- none".
   */
  static bloodText([group, units]) {
    return `${group} ${units > 0 ? units : "none"}`;
  }

  /**
   * Make one row of the board.
   *
   * :param ward: The ward's availability.
   * :return: The table row.
   */
  static wardRow(ward) {
    const row = document.createElement("tr");
    const name = HospitalPage.cell("th", ward.name);
    name.setAttribute("scope", "row");
    const status = HospitalPage.cell("td", "");
    const badge = document.createElement("span");
    badge.className = ward.freeBeds > 0 ? "badge badge-free" : "badge badge-full";
    badge.textContent = ward.freeBeds > 0 ? `${ward.freeBeds} free` : "Full";
    status.append(badge);
    row.append(
      name,
      status,
      HospitalPage.cell("td", String(ward.heldForReferrals)),
      HospitalPage.cell("td", String(ward.totalBeds)),
      HospitalPage.cell("td", ward.note),
    );
    return row;
  }

  /**
   * Make one table cell.
   *
   * :param tag: "td" or "th".
   * :param text: Its text.
   * :return: The cell.
   */
  static cell(tag, text) {
    const cell = document.createElement(tag);
    cell.textContent = text;
    return cell;
  }

  /**
   * Make one hold in the holds panel, with a Release button while it is held.
   *
   * :param hold: The hold from getState().
   * :return: The list item.
   */
  holdItem(hold) {
    const item = document.createElement("li");
    item.className = `hold hold-${hold.status}`;
    const title = document.createElement("strong");
    title.textContent = `${hold.reference} · ${hold.wardName}`;
    const detail = document.createElement("span");
    const words = {held: `Held until ${hold.heldUntil}`, released: "Released", expired: `Ran out at ${hold.heldUntil}`};
    detail.textContent = `Case ${hold.caseRef}, ${hold.condition.toLowerCase()}, age ${hold.ageBand}. ${words[hold.status]}.`;
    item.append(title, detail);
    if (hold.status === "held") {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Release bed";
      button.setAttribute("aria-label", `Release bed ${hold.reference}`);
      button.addEventListener("click", this.onRelease.bind(this, hold.reference));
      item.append(button);
    }
    return item;
  }

  /**
   * Filter the board when the visitor picks a ward.
   */
  onFilter() {
    this.showWard(this.el.filter.value);
  }

  /**
   * Release a hold from its button, then move focus to the result.
   *
   * :param reference: The hold's reference.
   */
  onRelease(reference) {
    this.releaseHold({reference: reference});
    this.el.holdsMessage.tabIndex = -1;
    this.el.holdsMessage.focus();
  }

  /**
   * Draw again when the partner window, in another tab, changes the holds.
   */
  onStorage() {
    this.render();
  }
}

/**
 * Keeps the one page object.
 */
export class App {
  static page = new HospitalPage();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", App.page.onStorage.bind(App.page));
  // Holds run out while the page is open, so redraw each minute.
  setInterval(App.page.render.bind(App.page), 60000);
}
