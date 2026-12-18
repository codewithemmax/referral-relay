// The plans page. It makes one page object at startup, App.page, which the page's own
// controls, site-actions.js and site.js all use, so they share one set of rules and state.
import { CoverData } from "./cover-data.js";
import { CoverDesk } from "./cover-desk.js";

/**
 * The page object: shows the plans, filters them and answers cover checks.
 */
export class CoverPage {
  /**
   * Find the page's elements, fill the fixed text and the form, and draw the plans.
   */
  constructor() {
    this.desk = new CoverDesk();
    this.planShown = "all";
    this.el = {
      today: document.getElementById("today"),
      timeNow: document.getElementById("time-now"),
      filter: document.getElementById("plan-filter"),
      cards: document.getElementById("plan-cards"),
      coverRows: document.getElementById("cover-rows"),
      form: document.getElementById("check-form"),
      plan: document.getElementById("check-plan"),
      hospital: document.getElementById("check-hospital"),
      care: document.getElementById("check-care"),
      result: document.getElementById("check-result"),
    };
    document.getElementById("desk-hours").textContent = CoverData.DESK.hours;
    document.getElementById("desk-how").textContent = CoverData.DESK.how;
    document.getElementById("desk-preauth").textContent = CoverData.DESK.preauth;
    document.getElementById("desk-privacy").textContent = CoverData.DESK.privacy;
    document.getElementById("desk-emergency").textContent = `Every plan pays for the first ${CoverData.EMERGENCY_HOURS} hours of emergency care at any hospital listed here, even outside its network.`;
    this.el.filter.replaceChildren(new Option("All plans", "all"));
    this.el.plan.replaceChildren();
    for (const plan of CoverData.PLANS) {
      this.el.filter.append(new Option(plan.name, plan.id));
      this.el.plan.append(new Option(plan.name, plan.id));
    }
    this.el.hospital.replaceChildren();
    for (const [id, name] of Object.entries(CoverData.HOSPITALS)) {
      this.el.hospital.append(new Option(name, id));
    }
    this.el.care.replaceChildren();
    for (const [id, name] of Object.entries(CoverData.CARE_TYPES)) {
      this.el.care.append(new Option(name, id));
    }
    this.el.filter.value = this.planShown;
    this.el.filter.addEventListener("change", this.onFilter.bind(this));
    this.el.form.addEventListener("submit", this.onCheck.bind(this));
    this.drawCoverTable();
    this.render();
  }

  /**
   * Give the values the plan filter takes.
   *
   * :return: "all" and each plan id.
   */
  static filterIds() {
    return ["all", ...CoverData.planIds()];
  }

  /**
   * Read the plans as plain data: today, every plan, the filter, the network, the kinds
   * of care and the desk facts.
   *
   * :return: The state.
   */
  getState() {
    const now = this.desk.now();
    return {
      insurer: CoverData.NAME,
      page: new URL("./", document.URL).href,
      today: this.desk.dateOf(now),
      timeNow: `${this.desk.timeOfDay(now)} WAT`,
      planShown: this.planShown,
      plans: this.desk.plans(),
      hospitals: {...CoverData.HOSPITALS},
      careTypes: {...CoverData.CARE_TYPES},
      preauthCare: [...CoverData.PREAUTH_CARE],
      emergencyHours: CoverData.EMERGENCY_HOURS,
      desk: {...CoverData.DESK},
    };
  }

  /**
   * Show one plan, or all of them.
   *
   * :param plan: "all" or a plan id.
   * :return: The new state, or {ok: false, reason, field}.
   */
  showPlan(plan) {
    if (!CoverPage.filterIds().includes(plan)) {
      return CoverDesk.refuse(`${CoverData.NAME} has no plan ${plan}.`, "plan");
    }
    this.planShown = plan;
    this.el.filter.value = plan;
    this.render();
    return this.getState();
  }

  /**
   * Check cover with the insurer's rules. It reads only and changes nothing on the page.
   *
   * :param args: An object with plan, hospital and careType.
   * :return: The answer, or {ok: false, reason, field}.
   */
  checkCover(args) {
    return this.desk.checkCover(args);
  }

  /**
   * Draw the date and the plan cards.
   */
  render() {
    const state = this.getState();
    this.el.today.textContent = state.today.text;
    this.el.today.setAttribute("datetime", state.today.iso);
    this.el.timeNow.textContent = state.timeNow;
    const cards = [];
    for (const plan of state.plans) {
      if (state.planShown === "all" || state.planShown === plan.id) {
        cards.push(CoverPage.planCard(plan));
      }
    }
    this.el.cards.replaceChildren(...cards);
  }

  /**
   * Draw the table of which plan covers which care. It does not change.
   */
  drawCoverTable() {
    const rows = [];
    for (const [id, name] of Object.entries(CoverData.CARE_TYPES)) {
      const row = document.createElement("tr");
      const head = CoverPage.element("th", name);
      head.setAttribute("scope", "row");
      row.append(head);
      for (const plan of CoverData.PLANS) {
        const covered = plan.careTypes.includes(id);
        row.append(CoverPage.element("td", covered ? "Covered" : "Not covered", covered ? "yes" : "no"));
      }
      rows.push(row);
    }
    this.el.coverRows.replaceChildren(...rows);
  }

  /**
   * Make one plan's card.
   *
   * :param plan: The plan from getState().
   * :return: The list item.
   */
  static planCard(plan) {
    const card = CoverPage.element("li", "", "plan");
    const facts = CoverPage.element("dl", "", "plan-facts");
    facts.append(
      CoverPage.element("dt", "Yearly limit"),
      CoverPage.element("dd", plan.yearlyLimitText),
      CoverPage.element("dt", "Co-payment"),
      CoverPage.element("dd", plan.copayPercent ? `${plan.copayPercent}% of each bill` : "None"),
      CoverPage.element("dt", "Network"),
      CoverPage.element("dd", plan.hospitals.map((id) => CoverData.HOSPITALS[id]).join(", ")),
    );
    card.append(
      CoverPage.element("h3", plan.name),
      CoverPage.element("p", plan.summary, "plan-summary"),
      facts,
    );
    return card;
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: Its text.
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

  /**
   * Filter the plans when the visitor changes the select.
   */
  onFilter() {
    this.showPlan(this.el.filter.value);
  }

  /**
   * Answer the page's own cover check, and move focus to the answer.
   *
   * :param event: The submit event.
   */
  onCheck(event) {
    event.preventDefault();
    const answer = this.checkCover({
      plan: this.el.plan.value,
      hospital: this.el.hospital.value,
      careType: this.el.care.value,
    });
    this.el.result.textContent = answer.ok ? CoverPage.answerText(answer) : answer.reason;
    this.el.result.className = `check-result cover-${answer.ok ? answer.cover : "error"}`;
    this.el.result.focus();
  }

  /**
   * Put a cover answer in one or two sentences.
   *
   * :param answer: The answer from checkCover().
   * :return: The text.
   */
  static answerText(answer) {
    const headline = {covered: "Covered.", emergency_only: "Emergency care only.", not_covered: "Not covered."}[answer.cover];
    return `${headline} ${answer.summary}`;
  }
}

/**
 * Holds the page object, made once when the page loads.
 */
export class App {
  /**
   * The page object the page, its actions and site.js share.
   */
  static page = new CoverPage();
}

// Keep the date and time current while the page stays open.
if (typeof window !== "undefined") {
  setInterval(App.page.render.bind(App.page), 60000);
}
