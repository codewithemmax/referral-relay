// The clinic desk's page: the shell (top bar, sidebar, tabs, walkthrough), the hash
// router and the methods the page's controls and its site actions share. It makes one
// page object at startup, App.page. Screens live in screens-*.js; the rules live in
// clinic-desk.js, so the page, the actions and the tests use one set of rules.
import { ClinicData } from "./clinic-data.js";
import { ClinicDesk } from "./clinic-desk.js";
import { PrivacyGuard } from "./request-text.js";
import { CaseScreens } from "./screens-case.js";
import { DeskScreens } from "./screens-desk.js";
import { NetworkCheck } from "./network-check.js";
import { NetworkScreens } from "./screens-network.js";
import { TraceCost } from "./trace-cost.js";
import { UI, h, icon } from "./ui.js";

/**
 * The clinic desk's page.
 */
export class ClinicPage {
  /**
   * The route a visit starts on.
   */
  static HOME = "#/cases";

  /**
   * The sidebar's groups: each has a title, an icon and its links.
   */
  static GROUPS = [
    {id: "desk", title: "Desk", icon: "doc", links: [
      {route: "#/cases", label: "Cases today", count: "open"},
      {route: "#/new", label: "New referral"},
      {route: "#/night", label: "Night shift", count: "night"},
    ]},
    {id: "case", title: "Case RR-0412", icon: "bed", live: true, links: [
      {route: "#/case/RR-0412/board", label: "Board"},
      {route: "#/case/RR-0412/ledger", label: "Ledger", count: "ledger"},
      {route: "#/case/RR-0412/ask", label: "Ask the desk"},
      {route: "#/case/RR-0412/handover", label: "Hand over"},
    ]},
    {id: "network", title: "Partner network", icon: "share", links: [
      {route: "#/network/directory", label: "Network directory", count: "partners"},
      {route: "#/network/card", label: "Our agent card"},
      ...Object.entries(ClinicData.PARTNERS).map(([id, partner]) => ({route: `#/network/${id}`, label: partner.short, slow: partner.slow})),
    ]},
    {id: "privacy", title: "Privacy", icon: "shield", links: [
      {route: "#/privacy/guard", label: "Guard log", count: "guard"},
      {route: "#/privacy/injection", label: "Injection blocked", count: "injection"},
      {route: "#/privacy/key", label: "AI key and model"},
      {route: "#/privacy/consent", label: "Consent history"},
    ]},
  ];

  /**
   * Make the page object. Nothing is drawn until start().
   */
  constructor() {
    this.desk = new ClinicDesk();
    this.root = null;
    this.route = ClinicPage.HOME;
    this.view = {
      query: "",
      caseFilter: "all",
      selected: new Set(),
      ledgerFilter: "all",
      // On a phone the menu starts folded, so the case comes first.
      collapsed: typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches,
      open: {desk: true, case: true, network: false, privacy: false},
      sites: [...ClinicData.HOSPITALS],
      form: null,
      join: {value: "", message: ""},
    };
    // What each partner's manifest said when the directory last read it, by partner id.
    this.network = {};
    // The runtime's trace once the assistant boots, and what its model calls used.
    this.trace = null;
    this.cost = new TraceCost();
    this.networkChecked = 0;
    this.toastTimer = null;
    // What site.js reports once the assistant boots: demo mode, or the visitor's key.
    this.assistant = {mock: true, key: false};
  }

  /**
   * Draw the page into the document and follow the address's route.
   *
   * :param root: The element the page draws into.
   */
  start(root) {
    this.root = root;
    window.addEventListener("hashchange", this.onRoute.bind(this));
    window.addEventListener("storage", this.render.bind(this));
    document.addEventListener("keydown", this.onKey.bind(this));
    window.addEventListener("message", this.onHandoverMessage.bind(this));
    setInterval(this.tick.bind(this), 1000);
    window.addEventListener("resize", () => this.slidePills(false));
    if (!location.hash || location.hash === "#") {
      history.replaceState(null, "", ClinicPage.HOME);
    }
    this.onRoute();
  }

  /**
   * Follow a change of address: open its tab and draw it.
   */
  onRoute() {
    this.route = location.hash || ClinicPage.HOME;
    const state = this.desk.state();
    // Keep the walkthrough's step in step with a screen it shows, however it was reached.
    const step = ClinicData.TOUR.findIndex((item) => item.route === this.route);
    if (step >= 0 && step !== state.tourStep) {
      this.desk.update({tourStep: step});
    }
    const tab = ClinicPage.tabRoute(this.route);
    if (tab && !state.tabs.includes(tab)) {
      this.desk.update({tabs: [...state.tabs, tab]});
    }
    const group = ClinicPage.GROUPS.find((item) => item.links.some((link) => this.route.startsWith(link.route)));
    if (group) {
      this.view.open[group.id] = true;
    }
    this.render();
    // A new screen moves focus to its heading, unless a modal took it.
    const heading = this.root && this.root.querySelector("main h1");
    if (heading && !this.root.querySelector("[role=dialog]")) {
      heading.tabIndex = -1;
      heading.focus({preventScroll: false});
    }
  }

  /**
   * Give the route a tab keeps for a route: screens of one case share one tab.
   *
   * :param route: The route.
   * :return: The tab's route, or null for routes without a tab.
   */
  static tabRoute(route) {
    const parts = route.replace(/^#\//, "").split("/");
    if (parts[0] === "case" && parts[1]) {
      return `#/case/${parts[1]}/board`;
    }
    if (parts[0] === "new") {
      return "#/new";
    }
    if (parts[0] === "cases") {
      return "#/cases";
    }
    return null;
  }

  /**
   * Give a tab's label.
   *
   * :param route: The tab's route.
   * :return: The label.
   */
  static tabLabel(route) {
    if (route === "#/cases") {
      return "Cases today";
    }
    if (route === "#/new") {
      return "New referral";
    }
    const ref = route.split("/")[2];
    const kase = ClinicData.CASES.find((item) => item.ref === ref);
    return kase ? `${ref} · ${kase.tab}` : ref;
  }

  /**
   * Close a tab, and go to the next one when it was open.
   *
   * :param route: The tab's route.
   */
  closeTab(route) {
    const tabs = this.desk.state().tabs.filter((item) => item !== route);
    this.desk.update({tabs: tabs});
    if (ClinicPage.tabRoute(this.route) === route) {
      location.hash = tabs[0] || ClinicPage.HOME;
    } else {
      this.render();
    }
  }

  // The page's operations. The page's controls and site-actions.js both call these.

  /**
   * Read the live case.
   *
   * :return: The case, from ClinicDesk.getCase().
   */
  getCase() {
    return this.desk.getCase();
  }

  /**
   * Read the board in the chosen demo state.
   *
   * :return: The board, from ClinicDesk.getBoard().
   */
  getBoard() {
    return this.desk.getBoard();
  }

  /**
   * Read the ledger, and show the same filter on the page.
   *
   * :param args: An object with an optional kind: all, sent, reply, blocked or waiting.
   * :return: The ledger, from ClinicDesk.getLedger().
   */
  getLedger(args = {}) {
    return this.desk.getLedger(args.kind || "all");
  }

  /**
   * Build and keep the draft request, and show it in the new referral form.
   *
   * :param need: The need, as RequestText.build() takes it.
   * :param kept: The details kept at the clinic, from the form.
   * :return: The draft, or {ok: false, reason, field}.
   */
  draftRequest(need, kept) {
    const result = this.desk.draftRequest(need, kept);
    if (result.ok) {
      this.view.form = null;
      this.render();
    }
    return result;
  }

  /**
   * Open the handover window of the hospital holding a bed. The nurse types her name and
   * family phone there, on the hospital's own site; they never pass through this page's
   * agent. Irreversible once she confirms in that window: the caller confirms first.
   *
   * :param args: An object with caseRef and hospital.
   * :return: {ok: true, status, hospital, url} or {ok: false, reason, field}.
   */
  confirmHandover(args) {
    const result = this.desk.handoverWindow(args, globalThis.location ? globalThis.location.hostname : "");
    if (!result.ok) {
      return result;
    }
    const opened = window.open(result.url, "rr-handover", "popup,width=560,height=720");
    if (!opened) {
      return {ok: false, reason: `The browser blocked ${result.hospitalName}'s window. Allow pop-ups for this site, then try again.`, field: "hospital"};
    }
    this.pendingHandover = {origin: result.origin, hospital: result.hospital, caseRef: result.caseRef};
    this.toast(`${result.hospitalName}'s window is open.`, "Type her name and family phone there. Nothing is shared until you confirm in that window.");
    return {
      ok: true,
      status: "window_open",
      caseRef: result.caseRef,
      hospital: result.hospital,
      hospitalName: result.hospitalName,
      note: `${result.hospitalName}'s handover window is open. The nurse types the name and phone there. Nothing has been shared yet.`,
    };
  }

  /**
   * Hear back from a hospital's handover window. Only the window this page opened, on
   * the hospital's exact origin, is heard, and its message never holds the name or phone.
   *
   * :param event: The message event.
   */
  onHandoverMessage(event) {
    const pending = this.pendingHandover;
    const data = event.data;
    if (!pending || event.origin !== pending.origin || !data || data.type !== "rr-handover") {
      return;
    }
    this.pendingHandover = null;
    if (!data.ok || data.caseRef !== pending.caseRef) {
      this.toast("Nothing was shared.", String(data.reason || "The hospital's window closed without a handover.").slice(0, 160));
      return;
    }
    const result = this.desk.recordHandover({caseRef: data.caseRef, hospital: pending.hospital, reference: data.reference});
    this.render();
    if (result.ok) {
      this.toast(`${result.hospitalName} has her details.`, `Typed in its own window at ${result.time}. No other site received them.`, "#/case/RR-0412/ledger", "View ledger");
    }
  }

  /**
   * Read every partner's manifest, at most once a minute, and update the directory's
   * status pills in place, so a form being typed in is left alone.
   */
  checkNetwork() {
    if (typeof fetch !== "function" || Date.now() - this.networkChecked < 60000) {
      return;
    }
    this.networkChecked = Date.now();
    for (const id of Object.keys(ClinicData.PARTNERS)) {
      const url = `${ClinicData.partnerUrl(id, location.hostname)}/agent-manifest.json`;
      NetworkCheck.manifest(url).then((result) => {
        this.network[id] = result;
        const status = NetworkCheck.status(result);
        const pill = document.querySelector(`[data-status="${id}"]`);
        if (pill) {
          pill.className = `chip ${status.tone}`;
          pill.title = result.ok ? "" : result.reason;
          pill.replaceChildren(icon(status.tone === "cobalt" ? "check_circle" : "clock", 13), status.text);
        }
        const count = document.querySelector(`[data-actions="${id}"]`);
        if (count) {
          count.textContent = NetworkScreens.actionCount(result);
        }
      });
    }
  }

  /**
   * The manifest this site serves, read once, for the agent card.
   *
   * :return: null while it is read, then {ok: true, text} or {ok: false, reason}.
   */
  ownManifest() {
    if (this.manifest === undefined) {
      this.manifest = null;
      fetch("./agent-manifest.json", {cache: "no-store"})
        .then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))
        .then((body) => ({ok: true, text: JSON.stringify(body, null, 2)}), () => ({ok: false, reason: "The manifest could not be read. Open /agent-manifest.json to see it."}))
        .then((result) => {
          this.manifest = result;
          if (this.route === "#/network/card") {
            this.render();
          }
        });
    }
    return this.manifest;
  }

  /**
   * Save one call's trace, with everything that ran inside it, as a JSON file. Anything
   * that looks like her name, phone or cover number is masked first.
   *
   * :param id: The trace span's id.
   */
  downloadTrace(id) {
    if (!this.trace) {
      this.toast("No trace yet.", "The assistant has not started in this tab, so there is no trace to save.");
      return;
    }
    const events = TraceCost.subtree(this.trace.events, id);
    if (!events.length) {
      this.toast("That trace is gone.", "Traces live in this tab only. Reloading the page starts a new one.");
      return;
    }
    const data = {version: 1, span: id, case: ClinicData.CASE.ref, note: "From the runtime's trace in this browser. Invented demo data.", events: events};
    const text = JSON.stringify(data, (key, value) => typeof value === "string" ? PrivacyGuard.mask(value, ClinicData.CASE.kept) : value, 2);
    UI.download(`trace-${ClinicData.CASE.ref}-${id}.json`, "application/json", `${text}\n`);
  }

  /**
   * Draw the page again after the live case changed.
   */
  refresh() {
    this.render();
  }

  /**
   * Note how the assistant booted, for the top bar.
   *
   * :param info: An object with mock and key.
   */
  setAssistant(info) {
    this.assistant = {...this.assistant, ...info};
    this.render();
  }

  /**
   * Open the Ask screen, where the chat and its consent cards live.
   */
  showAssistant() {
    if (!document.querySelector("#assistant-slot")) {
      location.hash = "#/case/RR-0412/ask";
      this.onRoute();
    }
  }

  /**
   * Open the Ask screen with the assistant's AI model settings showing.
   */
  openModelSettings() {
    this.showAssistant();
    const settings = document.querySelector("#agent-app .ns-settings");
    if (settings) {
      settings.open = true;
      settings.scrollIntoView({block: "center"});
      const summary = settings.querySelector("summary");
      if (summary) {
        summary.focus();
      }
    }
  }

  /**
   * Put the one assistant section in the Ask screen's slot, or back in its hidden home.
   * The same element moves, so the chat, its cards and its settings survive each redraw.
   *
   * :param focused: The element inside the chat that had focus before the redraw, or null.
   */
  placeAssistant(focused) {
    const assistant = document.querySelector("#assistant");
    const home = document.querySelector("#assistant-home");
    if (!assistant || !home) {
      return;
    }
    const slot = this.root.querySelector("#assistant-slot");
    (slot || home).append(assistant);
    if (slot && focused && assistant.contains(focused)) {
      focused.focus({preventScroll: true});
    }
  }

  /**
   * Choose a demo state and show its board.
   *
   * :param id: A state id.
   * :return: The board, or {ok: false, reason, field}.
   */
  setDemoState(id) {
    const result = this.desk.setDemoState(id);
    this.render();
    return result;
  }

  // Drawing.

  /**
   * Draw the whole page for the current route. Does nothing before start().
   */
  render() {
    if (!this.root) {
      return;
    }
    const scrollY = window.scrollY;
    // Take the chat out before the redraw, so it is moved, never thrown away.
    const assistant = document.querySelector("#assistant");
    const focused = assistant && assistant.contains(document.activeElement) ? document.activeElement : null;
    const home = document.querySelector("#assistant-home");
    if (assistant && home) {
      home.append(assistant);
    }
    const sameRoute = this.root.dataset.route === this.route;
    const state = this.desk.state();
    const screen = this.screen(state);
    document.title = `${screen.title} · Referral Relay`;
    const parts = [
      this.topBar(),
      h("div.layout" + (this.view.collapsed ? ".collapsed" : ""), {},
        this.sidebar(state),
        h("div.work", {},
          this.tabs(state),
          state.tourOpen ? this.tourBar(state) : null,
          h("main", {id: "main", class: "screen"}, screen.body),
        ),
      ),
      h("div", {id: "toast-slot", "aria-live": "polite"}),
    ];
    if (screen.modal) {
      parts.push(screen.modal);
    }
    this.root.replaceChildren(...parts);
    this.slidePills(true);
    this.placeAssistant(focused);
    this.root.dataset.route = this.route;
    if (sameRoute) {
      window.scrollTo(0, scrollY);
    }
    this.tick();
    if (screen.modal) {
      const first = screen.modal.querySelector("[data-autofocus]") || screen.modal.querySelector("button");
      if (first) {
        first.focus();
      }
    }
  }

  /**
   * Put a sliding highlight behind the chosen pill in each pill group. The page
   * is redrawn on every click, so the highlight starts where it was last drawn
   * for that group and moves to the new pill, which lets the CSS transition run.
   *
   * :param animate: Whether to slide from the last spot or jump straight there.
   */
  slidePills(animate) {
    this.pillSpots ??= new Map();
    for (const group of this.root.querySelectorAll(".pills")) {
      const on = group.querySelector(".pill.on");
      if (!on) {
        continue;
      }
      let slider = group.querySelector(".pill-slider");
      if (!slider) {
        slider = h("span.pill-slider", {"aria-hidden": "true"});
        group.prepend(slider);
        group.classList.add("sliding");
      }
      // Measure after "sliding" makes the group the pills' offset parent.
      const key = group.getAttribute("aria-label");
      const spot = {x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight};
      const place = ({x, y, w, h: height}) => {
        slider.style.transform = `translate(${x}px, ${y}px)`;
        slider.style.width = `${w}px`;
        slider.style.height = `${height}px`;
      };
      const from = this.pillSpots.get(key);
      this.pillSpots.set(key, spot);
      // Jump to the start spot with no transition, then let it slide.
      slider.style.transition = "none";
      place(animate && from ? from : spot);
      slider.getBoundingClientRect();
      slider.style.transition = "";
      place(spot);
    }
  }

  /**
   * Give the current route's screen.
   *
   * :param state: The saved state.
   * :return: An object with title, body and an optional modal.
   */
  screen(state) {
    const parts = this.route.replace(/^#\//, "").split("/");
    const [first, second, third] = parts;
    if (first === "cases") {
      return DeskScreens.cases(this, state);
    }
    if (first === "new") {
      return DeskScreens.newReferral(this, state, second || "need");
    }
    if (first === "night") {
      return DeskScreens.night(this, state);
    }
    if (first === "case" && second === ClinicData.CASE.ref) {
      return CaseScreens.screen(this, state, third || "board");
    }
    if (first === "case" && second) {
      return CaseScreens.otherCase(this, state, second);
    }
    if (first === "judge") {
      return NetworkScreens.judge(this, state);
    }
    if (first === "network") {
      return NetworkScreens.screen(this, state, second || "directory");
    }
    if (first === "privacy") {
      return NetworkScreens.privacy(this, state, second || "guard");
    }
    return DeskScreens.notFound(this);
  }

  /**
   * Draw the top bar.
   *
   * :return: The header.
   */
  topBar() {
    const search = h("input", {type: "search", id: "search", placeholder: "Search cases, hospitals, ledger", "aria-label": "Search cases, hospitals and the ledger", value: this.view.query});
    search.value = this.view.query;
    const form = h("form.search", {role: "search", onsubmit: (event) => {
      event.preventDefault();
      this.view.query = search.value.trim();
      if (this.route.startsWith("#/cases")) {
        this.render();
      } else {
        location.hash = "#/cases";
      }
    }}, icon("search", 16), search);
    const slow = Object.values(ClinicData.PARTNERS).filter((partner) => partner.slow).length;
    const fast = Object.keys(ClinicData.PARTNERS).length - slow;
    return h("header.topbar", {},
      h("button.icon-button.menu-button", {type: "button", "aria-label": this.view.collapsed ? "Show the menu" : "Hide the menu", "aria-expanded": String(!this.view.collapsed), onclick: () => {
        this.view.collapsed = !this.view.collapsed;
        this.render();
      }}, icon("apps", 18)),
      h("a.brand", {href: "#/cases"}, h("span.brand-mark", {"aria-hidden": "true"}, "RR"), h("span.brand-name", {}, "Referral Relay")),
      form,
      h("a.speed", {href: "#/network/directory", title: "Partner sites answering now"},
        h("span.bars", {"aria-hidden": "true"}, h("i"), h("i"), h("i"), h("i"), h("i.slow")),
        h("span", {}, `${fast} fast · ${slow} slow`)),
      h("a.demo-key", {href: "#/privacy/key"}, icon("key", 14), h("span", {}, this.assistant.key ? "Your key · connected" : "Demo mode · add key")),
      h("a.icon-button.bell", {href: "#/case/RR-0412/ledger", "aria-label": "Latest replies, in the ledger"}, icon("bell", 18), h("span.dot", {"aria-hidden": "true"})),
      h("button.icon-button", {type: "button", "aria-label": "Start the demo walkthrough", onclick: () => this.startTour()}, icon("help", 18)),
      h("div.nurse", {},
        h("span.avatar", {"aria-hidden": "true"}, ClinicData.NURSE.initials),
        h("span.nurse-text", {}, h("strong", {}, ClinicData.NURSE.name), h("small", {}, ClinicData.NURSE.role))),
    );
  }

  /**
   * Give a sidebar link's count.
   *
   * :param kind: The count's kind.
   * :return: The number, or null for none.
   */
  count(kind) {
    const state = this.desk.state();
    if (kind === "open") {
      return this.visibleCases(state).filter((item) => ClinicData.STATUSES[this.caseStatus(item, state)].open).length;
    }
    if (kind === "night") {
      return ClinicData.CASES.filter((item) => item.shift === "night").length;
    }
    if (kind === "ledger") {
      return this.desk.getLedger().counts.all;
    }
    if (kind === "partners") {
      return Object.keys(ClinicData.PARTNERS).length + 1;
    }
    if (kind === "guard") {
      return 2;
    }
    if (kind === "injection") {
      return 1;
    }
    return null;
  }

  /**
   * Draw the sidebar.
   *
   * :param state: The saved state.
   * :return: The nav.
   */
  sidebar(state) {
    const groups = ClinicPage.GROUPS.map((group) => {
      const open = this.view.open[group.id];
      const current = group.links.some((link) => this.route.startsWith(link.route));
      const listId = `nav-${group.id}`;
      return h("div.nav-group" + (current ? ".current" : ""), {},
        h("button.nav-head", {type: "button", "aria-expanded": String(open), "aria-controls": listId, onclick: () => {
          this.view.open[group.id] = !open;
          this.render();
        }},
          icon(group.icon, 16),
          h("span.nav-title", {}, group.title),
          group.live ? h("span.live", {}, "Live") : null,
          icon(open ? "chevron_down" : "chevron", 14)),
        h("ul", {id: listId, hidden: !open}, group.links.map((link) => {
          const here = this.route === link.route;
          const number = link.count ? this.count(link.count) : null;
          return h("li", {}, h("a" + (here ? ".here" : ""), {href: link.route, "aria-current": here ? "page" : false},
            h("span", {}, link.label),
            number !== null ? h("span.count", {}, String(number)) : null,
            link.slow ? h("span.slow-tag", {}, "slow") : null));
        })),
      );
    });
    const judge = this.route === "#/judge";
    return h("nav.sidebar", {"aria-label": "Clinic desk"},
      h("div.clinic-card", {},
        h("span.clinic-pin", {"aria-hidden": "true"}, icon("pin", 16)),
        h("span", {}, h("strong", {}, ClinicData.CLINIC.name), h("small", {}, ClinicData.CLINIC.desk))),
      h("div.nav-groups", {}, groups),
      h("div.judge-box", {},
        h("p.caps", {}, "Judge view · see both sides"),
        h("div.segmented", {role: "group", "aria-label": "Judge view"},
          h("a" + (judge ? "" : ".on"), {href: "#/cases", "aria-current": judge ? false : "page"}, "Clinic desk"),
          h("a" + (judge ? ".on" : ""), {href: "#/judge", "aria-current": judge ? "page" : false}, "Hospital A"))),
      h("p.key-note", {}, icon("lock", 14), h("span", {}, "AI key: your own · sent straight to the provider")),
      h("button.collapse", {type: "button", onclick: () => {
        this.view.collapsed = true;
        this.render();
      }}, icon("back", 14), "Collapse menu"),
    );
  }

  /**
   * Draw the tabs row.
   *
   * :param state: The saved state.
   * :return: The tabs row.
   */
  tabs(state) {
    const current = ClinicPage.tabRoute(this.route);
    const items = state.tabs.map((route) => {
      const ref = route.split("/")[2];
      const kase = ClinicData.CASES.find((item) => item.ref === ref);
      const dot = kase ? (this.caseStatus(kase, state) === "waiting" ? "danfo" : "cobalt") : null;
      return h("li.tab" + (route === current ? ".on" : ""), {},
        h("a", {href: route, "aria-current": route === current ? "page" : false},
          dot ? h(`span.tab-dot.${dot}`, {"aria-hidden": "true"}) : null,
          ClinicPage.tabLabel(route)),
        h("button.tab-close", {type: "button", "aria-label": `Close tab ${ClinicPage.tabLabel(route)}`, onclick: () => this.closeTab(route)}, icon("x", 12)));
    });
    return h("div.tabs", {},
      h("ul", {"aria-label": "Open tabs"}, items),
      state.tabs.length ? h("button.close-all", {type: "button", onclick: () => {
        this.desk.update({tabs: []});
        this.render();
      }}, icon("x", 12), "Close all tabs") : null);
  }

  /**
   * Draw the demo walkthrough bar.
   *
   * :param state: The saved state.
   * :return: The bar.
   */
  tourBar(state) {
    const steps = ClinicData.TOUR;
    const index = Math.min(state.tourStep, steps.length - 1);
    const step = steps[index];
    const last = index === steps.length - 1;
    return h("section.tour", {"aria-label": "Demo walkthrough"},
      icon("play", 14),
      h("strong.tour-title", {}, "Demo walkthrough"),
      this.tourDots(steps.length, index),
      h("span.tour-step", {}, `Step ${index + 1} of ${steps.length}`),
      h("p.tour-text", {"aria-live": "polite"}, h("strong", {}, step.bold), " ", step.text),
      index > 0 ? h("button.button.small", {type: "button", onclick: () => this.goTour(index - 1)}, "Back") : null,
      h("button.button.small.dark", {type: "button", onclick: () => last ? this.endTour() : this.goTour(index + 1)}, last ? "Finish" : "Next", icon("arrow", 14)),
      h("button.link-button", {type: "button", onclick: () => this.endTour()}, "End tour"));
  }

  /**
   * Draw the walkthrough progress dots. The page is redrawn on every step, so
   * the dots start at the last step shown and move to the new one after a
   * paint. That lets the CSS transitions run.
   *
   * :param count: How many steps there are.
   * :param index: The current step's index.
   * :return: The dots.
   */
  tourDots(count, index) {
    const from = this.shownTourStep ?? index;
    this.shownTourStep = index;
    const mark = (dots, at) => dots.forEach((dot, i) => {
      dot.classList.toggle("on", i === at);
      dot.classList.toggle("done", i < at);
    });
    const dots = Array.from({length: count}, () => h("i"));
    mark(dots, from);
    if (from !== index) {
      requestAnimationFrame(() => requestAnimationFrame(() => mark(dots, index)));
    }
    return h("span.tour-dots", {"aria-hidden": "true"}, dots);
  }

  /**
   * Go to a walkthrough step.
   *
   * :param index: The step's index.
   */
  goTour(index) {
    this.desk.update({tourStep: index, tourOpen: true});
    const route = ClinicData.TOUR[index].route;
    if (location.hash === route) {
      this.render();
    } else {
      location.hash = route;
    }
  }

  /**
   * Start the walkthrough from its first step.
   */
  startTour() {
    this.goTour(0);
  }

  /**
   * Close the walkthrough.
   */
  endTour() {
    this.desk.update({tourOpen: false, tourStep: 0});
    this.shownTourStep = undefined;
    this.render();
  }

  /**
   * Give a case's status: the live case follows the demo state.
   *
   * :param kase: A row of ClinicData.CASES.
   * :param state: The saved state.
   * :return: A status id.
   */
  caseStatus(kase, state) {
    return kase.ref === ClinicData.CASE.ref ? this.desk.caseStatus(state) : kase.status;
  }

  /**
   * Give today's cases that are not archived.
   *
   * :param state: The saved state.
   * :return: The cases.
   */
  visibleCases(state) {
    return ClinicData.CASES.filter((item) => !state.archived.includes(item.ref));
  }

  /**
   * Show a short message in the corner.
   *
   * :param bold: The message's first words.
   * :param text: The rest.
   * :param route: An optional route to link to.
   * :param linkText: The link's text.
   */
  toast(bold, text, route = null, linkText = "View") {
    const slot = document.querySelector("#toast-slot");
    if (!slot) {
      return;
    }
    clearTimeout(this.toastTimer);
    const close = h("button.icon-button", {type: "button", "aria-label": "Close message", onclick: () => slot.replaceChildren()}, icon("x", 14));
    slot.replaceChildren(h("div.toast", {role: "status"},
      icon("check_circle", 18),
      h("p", {}, h("strong", {}, bold), " ", text),
      route ? h("a", {href: route}, linkText) : null,
      close));
    this.toastTimer = setTimeout(() => slot.replaceChildren(), 8000);
  }

  /**
   * Update the clock and the countdowns once a second, without drawing the page again.
   */
  tick() {
    if (!this.root) {
      return;
    }
    if (this.desk.liveExpire()) {
      this.render();
      return;
    }
    const clock = document.querySelector("#scene-clock");
    if (clock) {
      const date = ClinicDesk.dateOf(this.desk.now());
      clock.textContent = `Lagos · ${date.short} · ${this.desk.sceneTime(false)}`;
    }
    const counters = this.root.querySelectorAll("[data-count]");
    if (!counters.length) {
      return;
    }
    const board = this.desk.getBoard();
    for (const el of counters) {
      const kind = el.dataset.count;
      let seconds = null;
      if (kind === "bed") {
        seconds = board.bedHoldSeconds;
      } else {
        const row = board.rows.find((item) => item.site === kind);
        seconds = row ? row.holdSeconds : null;
      }
      if (seconds === null) {
        continue;
      }
      if (el.dataset.bar !== undefined) {
        el.style.width = `${Math.round(100 * seconds / Number(el.dataset.bar))}%`;
      } else {
        el.textContent = UI.clock(seconds);
      }
    }
  }

  /**
   * Close an open modal with Escape.
   *
   * :param event: The key event.
   */
  onKey(event) {
    if (event.key === "Escape" && this.route === "#/new/consent") {
      location.hash = "#/new/sites";
    }
  }
}

/**
 * Keeps the one page object.
 */
export class App {
  static page = new ClinicPage();
}

if (typeof document !== "undefined" && document.querySelector) {
  const root = document.querySelector("#app");
  if (root) {
    App.page.start(root);
  }
}
