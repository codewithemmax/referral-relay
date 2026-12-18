// The stock page. It makes one page object at startup, App.page, which the page's own
// controls, site-actions.js and site.js all use, so they share one set of rules and state.
import { BloodData } from "./blood-data.js";
import { UnitDesk } from "./unit-desk.js";

/**
 * The page object: reads the stock, filters it by group and releases holds.
 */
export class BloodPage {
  /**
   * Find the page's elements, fill the fixed text and draw the stock.
   */
  constructor() {
    this.desk = new UnitDesk();
    this.groupShown = "all";
    this.el = {
      today: document.getElementById("today"),
      timeNow: document.getElementById("time-now"),
      filter: document.getElementById("group-filter"),
      summary: document.getElementById("stock-summary"),
      rows: document.getElementById("stock-rows"),
      holds: document.getElementById("holds-list"),
      holdsEmpty: document.getElementById("holds-empty"),
      holdsMessage: document.getElementById("holds-message"),
    };
    document.getElementById("desk-hours").textContent = BloodData.DESK.hours;
    document.getElementById("desk-how").textContent = BloodData.DESK.how;
    document.getElementById("desk-holds").textContent = BloodData.DESK.holds;
    document.getElementById("desk-privacy").textContent = BloodData.DESK.privacy;
    document.getElementById("desk-hospitals").textContent = Object.values(BloodData.HOSPITALS).join(", ");
    this.el.filter.replaceChildren(new Option("All groups", "all"));
    for (const group of BloodData.groups()) {
      this.el.filter.append(new Option(group, group));
    }
    this.el.filter.value = this.groupShown;
    this.el.filter.addEventListener("change", this.onFilter.bind(this));
    this.render();
  }

  /**
   * Give the values the group filter takes.
   *
   * :return: "all" and each blood group.
   */
  static filterIds() {
    return ["all", ...BloodData.groups()];
  }

  /**
   * Read the stock as plain data: today, every group's units, the filter, the hospitals
   * supplied and this browser's holds.
   *
   * :return: The page state.
   */
  getState() {
    const now = this.desk.now();
    const holds = [];
    for (const hold of this.desk.holds()) {
      holds.push({
        reference: hold.reference,
        caseRef: hold.caseRef,
        bloodGroup: hold.bloodGroup,
        units: hold.units,
        forHospital: hold.forHospitalName,
        status: hold.status,
        heldUntil: hold.heldUntilTime,
      });
    }
    return {
      service: BloodData.NAME,
      page: new URL("./", document.URL).href,
      today: this.desk.dateOf(now),
      timeNow: `${this.desk.timeOfDay(now)} WAT`,
      groupShown: this.groupShown,
      stock: this.desk.stock(),
      hospitals: {...BloodData.HOSPITALS},
      holdMinutes: BloodData.HOLD_MINUTES,
      maxUnits: BloodData.MAX_UNITS,
      maxNeededMinutes: BloodData.MAX_NEEDED_MINUTES,
      holds: holds,
      desk: {...BloodData.DESK},
    };
  }

  /**
   * Show one blood group, or all of them.
   *
   * :param group: "all" or a group.
   * :return: The new state, or {ok: false, reason, field}.
   */
  showGroup(group) {
    if (!BloodPage.filterIds().includes(group)) {
      return {ok: false, reason: `This service does not know the blood group ${group}.`, field: "group"};
    }
    this.groupShown = group;
    this.el.filter.value = group;
    this.render();
    return this.getState();
  }

  /**
   * Release held units through the desk's rules, and show the result in the holds panel.
   *
   * :param args: An object with reference.
   * :return: The released hold, or {ok: false, reason, field}.
   */
  releaseHold(args) {
    const result = this.desk.releaseHold(args);
    if (result.ok) {
      this.el.holdsMessage.textContent = `Released ${result.reference}. ${UnitDesk.unitsText(result.units)} of ${result.bloodGroup} ${result.units === 1 ? "is" : "are"} back in stock.`;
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
   * Draw the date, the stock and the holds.
   */
  render() {
    const state = this.getState();
    this.el.today.textContent = state.today.text;
    this.el.today.setAttribute("datetime", state.today.iso);
    this.el.timeNow.textContent = state.timeNow;
    let free = 0;
    const rows = [];
    for (const item of state.stock) {
      free += item.free;
      if (state.groupShown === "all" || state.groupShown === item.group) {
        rows.push(BloodPage.stockRow(item));
      }
    }
    this.el.rows.replaceChildren(...rows);
    this.el.summary.textContent = `${free} units free to hold across ${state.stock.length} groups at ${state.timeNow}.`;
    const items = [];
    for (const hold of state.holds) {
      items.push(this.holdItem(hold));
    }
    this.el.holds.replaceChildren(...items);
    this.el.holdsEmpty.hidden = items.length > 0;
  }

  /**
   * Make one row of the stock table.
   *
   * :param item: The group's units.
   * :return: The table row.
   */
  static stockRow(item) {
    const row = document.createElement("tr");
    const group = BloodPage.cell("th", item.group);
    group.setAttribute("scope", "row");
    const status = BloodPage.cell("td", "");
    const badge = document.createElement("span");
    badge.className = item.free > 0 ? (item.free <= 2 ? "level level-low" : "level level-ok") : "level level-out";
    badge.textContent = item.free > 0 ? (item.free <= 2 ? "Low" : "In stock") : "Out";
    status.append(badge);
    row.append(
      group,
      BloodPage.cell("td", String(item.free)),
      BloodPage.cell("td", String(item.held)),
      BloodPage.cell("td", String(item.onShelf)),
      status,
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
    title.textContent = `${hold.reference} · ${UnitDesk.unitsText(hold.units)} ${hold.bloodGroup}`;
    const detail = document.createElement("span");
    const words = {held: `Held until ${hold.heldUntil}`, released: "Released", expired: `Ran out at ${hold.heldUntil}`};
    detail.textContent = `Case ${hold.caseRef}, for ${hold.forHospital}. ${words[hold.status]}.`;
    item.append(title, detail);
    if (hold.status === "held") {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Release units";
      button.setAttribute("aria-label", `Release units ${hold.reference}`);
      button.addEventListener("click", this.onRelease.bind(this, hold.reference));
      item.append(button);
    }
    return item;
  }

  /**
   * Filter the stock when the visitor picks a group.
   */
  onFilter() {
    this.showGroup(this.el.filter.value);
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
  static page = new BloodPage();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", App.page.onStorage.bind(App.page));
  setInterval(App.page.render.bind(App.page), 60000);
}
