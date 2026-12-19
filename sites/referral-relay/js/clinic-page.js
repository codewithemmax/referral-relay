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
    {id: "desk", title: "Desk", links: [
      {route: "#/cases", label: "Cases today", icon: "list", count: "open"},
      {route: "#/new", label: "New referral", icon: "plus"},
      {route: "#/night", label: "Night shift", icon: "moon", count: "night"},
    ]},
    {id: "case", title: "Case RR-0412", live: true, links: [
      {route: "#/case/RR-0412/board", label: "Board", icon: "apps"},
      {route: "#/case/RR-0412/ledger", label: "Ledger", icon: "doc", count: "ledger"},
      {route: "#/case/RR-0412/ask", label: "Ask the desk", icon: "chat"},
      // Handing over cannot be undone, so its row keeps a warning marker.
      {route: "#/case/RR-0412/handover", label: "Hand over", icon: "send", irreversible: true},
    ]},
    {id: "network", title: "Partner network", links: [
      {route: "#/network/directory", label: "Network directory", icon: "share", count: "partners"},
      {route: "#/network/card", label: "Our agent card", icon: "code"},
      ...Object.entries(ClinicData.PARTNERS).map(([id, partner]) => ({route: `#/network/${id}`, label: partner.short, icon: "pin", slow: partner.slow, partner: true})),
    ]},
    {id: "privacy", title: "Privacy", links: [
      {route: "#/privacy/guard", label: "Guard log", icon: "shield", count: "guard"},
      {route: "#/privacy/injection", label: "Injection blocked", icon: "slash", count: "injection"},
      {route: "#/privacy/key", label: "AI key and model", icon: "key"},
      {route: "#/privacy/consent", label: "Consent history", icon: "check_circle"},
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
      // Ledger entries whose Details are open, by CaseScreens.entryKey. Kept across redraws.
      details: new Set(),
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
    // What the agent is doing, read from the runtime's trace: how many runs are open, the
    // last questions asked (masked), and each blocked or quarantined entry seen this session.
    this.agent = {running: 0, asks: [], guard: new Map()};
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
    window.addEventListener("scroll", () => this.placeModal(), {passive: true});
    window.addEventListener("resize", () => this.placeModal());
    // The demo notice's "See how it works" (shared/demo-notice.js) starts the walkthrough.
    document.addEventListener("demo-notice:how", () => this.startTour());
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
    // On a phone the menu is a drawer: following one of its links closes it.
    if (ClinicPage.phone()) {
      this.view.collapsed = true;
    }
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
          UI.setBadge(pill, status.text, NetworkScreens.tone(status));
          pill.title = result.ok ? "" : result.reason;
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
    // On a phone the open menu is a drawer under the demo notice, which stays on screen.
    const drawer = ClinicPage.phone() && !this.view.collapsed;
    document.documentElement.classList.toggle("drawer-open", drawer);
    const notice = document.querySelector(".demo-notice");
    document.documentElement.style.setProperty("--rr-notice-height", drawer && notice ? `${notice.offsetHeight}px` : "0px");
    this.slidePills(true);
    this.placeAssistant(focused);
    this.root.dataset.route = this.route;
    if (sameRoute) {
      window.scrollTo(0, scrollY);
    }
    this.tick();
    this.placeModal();
    if (screen.modal) {
      const first = screen.modal.querySelector("[data-autofocus]") || screen.modal.querySelector("button");
      if (first) {
        // Focus without scrolling, so a short screen still opens the modal at its title.
        first.focus({preventScroll: true});
      }
    }
  }

  /**
   * Start an open modal below the walkthrough bar, which stays above the scrim so its
   * Back and Next still work. With no bar on screen, the modal is centred as before.
   */
  placeModal() {
    const scrim = this.root && this.root.querySelector(".scrim");
    if (!scrim) {
      return;
    }
    const tour = this.root.querySelector(".tour");
    const bottom = tour ? tour.getBoundingClientRect().bottom : 0;
    scrim.style.setProperty("--rr-modal-top", `${Math.max(0, Math.round(bottom + 16))}px`);
  }

  /**
   * The groups with one chosen item that get a sliding highlight: filter pills, the
   * case's tabs (Board, Ledger...) and the segmented switches (demo state, judge view).
   */
  static SLIDERS = ".pills, .case-tabs, .segmented";

  /**
   * Put a sliding highlight behind the chosen item in each group of SLIDERS. The page
   * is redrawn on every click, so the highlight starts where it was last drawn
   * for that group and moves to the new item, which lets the CSS transition run.
   *
   * :param animate: Whether to slide from the last spot or jump straight there.
   */
  slidePills(animate) {
    this.pillSpots ??= new Map();
    for (const group of this.root.querySelectorAll(ClinicPage.SLIDERS)) {
      const on = group.querySelector(":scope > .on");
      // A hidden group (the judge view in a closed menu) measures 0 x 0: leave its
      // last spot alone, so it does not grow from the corner when it shows again.
      if (!on || on.offsetParent === null) {
        continue;
      }
      let slider = group.querySelector(".pill-slider");
      if (!slider) {
        slider = h("span.pill-slider", {"aria-hidden": "true"});
        group.prepend(slider);
        group.classList.add("sliding");
      }
      // Measure after "sliding" makes the group the pills' offset parent.
      // The group's own name, so each group remembers its own last spot. The demo-state
      // switch is named by its wrapper, the same on the board and the ledger.
      const named = group.matches("[aria-label]") ? group : group.closest(".state-switch");
      const key = named ? named.getAttribute("aria-label") || named.getAttribute("aria-labelledby") : null;
      if (!key) {
        continue;
      }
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
        // The phone's drawer covers the page, so focus moves into it.
        if (!this.view.collapsed && ClinicPage.phone()) {
          document.querySelector(".sidebar .side-search")?.focus();
        }
      }}, icon("apps", 18)),
      h("a.brand", {href: "#/cases"}, h("img.brand-mark", {src: "./img/mark.svg", alt: "", width: 30, height: 30}), h("span.brand-name", {}, "Referral Relay")),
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
   * Tell whether the page is a phone's width, where the menu is a drawer.
   *
   * :return: True on a phone.
   */
  static phone() {
    return typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches;
  }

  /**
   * Draw the sidebar: the clinic, a search field, the groups of links, the agent's
   * block and the judge view.
   *
   * :param state: The saved state.
   * :return: The nav, with the drawer's backdrop on a phone.
   */
  sidebar(state) {
    const hide = () => {
      this.view.collapsed = true;
      this.render();
      const menu = document.querySelector(".menu-button");
      if (menu) {
        menu.focus();
      }
    };
    const groups = ClinicPage.GROUPS.map((group) => {
      const open = this.view.open[group.id];
      const listId = `nav-${group.id}`;
      return h("section.side-group", {"aria-labelledby": `${listId}-head`},
        h("button.side-label.side-toggle", {type: "button", id: `${listId}-head`, "aria-expanded": String(open), "aria-controls": listId, onclick: () => {
          this.view.open[group.id] = !open;
          this.render();
        }},
          h("span", {}, group.title),
          group.live ? h("span.live-tag", {}, "Live") : null,
          icon(open ? "chevron_down" : "chevron", 14)),
        h("ul.side-rows", {id: listId, hidden: !open}, group.links.map((link) => {
          const here = this.route === link.route;
          const number = link.count ? this.count(link.count) : null;
          return h("li", {}, h("a.side-row" + (here ? ".here" : "") + (link.partner ? ".side-partner" : ""), {href: link.route, title: link.label, "aria-current": here ? "page" : false},
            icon(link.icon, 18),
            h("span.row-label", {}, link.label),
            number !== null ? h("span.side-count", {}, String(number)) : null,
            link.slow ? h("span.slow-tag", {}, "slow") : null,
            link.irreversible ? h("span.side-warn", {title: "Cannot be undone"}, icon("warn", 14), h("span.visually-hidden", {}, ", cannot be undone")) : null));
        })));
    });
    const judge = this.route === "#/judge";
    const nav = h("nav.sidebar", {"aria-label": "Clinic desk", onkeydown: (event) => ClinicPage.moveInMenu(event)},
      h("div.side-head", {},
        h("img.side-mark", {src: "./img/mark.svg", alt: "", width: "28", height: "28"}),
        h("span.side-clinic", {}, h("strong", {}, ClinicData.CLINIC.name), h("small", {}, ClinicData.CLINIC.desk)),
        h("button.icon-button.side-close", {type: "button", "aria-label": "Hide the menu", onclick: hide}, icon("x", 18))),
      h("button.side-search", {type: "button", title: "Search cases, hospitals, ledger", "aria-keyshortcuts": "/", onclick: () => this.focusSearch()},
        icon("search", 18),
        h("span.row-label", {}, "Search cases, hospitals, ledger"),
        h("kbd", {"aria-hidden": "true"}, "/")),
      h("div.side-groups", {}, groups),
      this.agentBox(state),
      h("div.judge-box", {},
        h("p.side-label", {}, "Judge view · see both sides"),
        h("div.segmented", {role: "group", "aria-label": "Judge view"},
          h("a" + (judge ? "" : ".on"), {href: "#/cases", "aria-current": judge ? false : "page"}, "Clinic desk"),
          h("a" + (judge ? ".on" : ""), {href: "#/judge", "aria-current": judge ? "page" : false}, "Hospital A"))),
      h("p.key-note", {}, icon("lock", 14), h("span", {}, "AI key: your own · sent straight to the provider")),
      h("button.collapse", {type: "button", title: "Collapse menu", onclick: hide}, icon("back", 18), h("span.row-label", {}, "Collapse menu")),
    );
    return [h("button.side-backdrop", {type: "button", tabindex: "-1", "aria-label": "Hide the menu", onclick: hide}), nav];
  }

  /**
   * Move through the menu's rows with the arrow keys, Home and End.
   *
   * :param event: The key event.
   */
  static moveInMenu(event) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }
    const nav = event.currentTarget;
    const items = [...nav.querySelectorAll("a, button:not(.side-backdrop)")].filter((el) => el.offsetParent !== null);
    const at = items.indexOf(document.activeElement);
    if (at < 0) {
      return;
    }
    event.preventDefault();
    const next = {ArrowDown: Math.min(at + 1, items.length - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: items.length - 1}[event.key];
    items[next].focus();
  }

  /**
   * Put focus in the top bar's search, showing it where the bar hides it.
   */
  focusSearch() {
    const bar = document.querySelector(".topbar");
    const input = document.querySelector("#search");
    if (!bar || !input) {
      return;
    }
    if (ClinicPage.phone() && !this.view.collapsed) {
      this.view.collapsed = true;
      this.render();
      this.focusSearch();
      return;
    }
    bar.classList.add("searching");
    input.addEventListener("blur", () => bar.classList.remove("searching"), {once: true});
    input.focus();
    input.select();
  }

  /**
   * Follow the agent in the runtime's trace: each question it is asked, and whether a run
   * is going, so the sidebar can say so.
   *
   * :param trace: The runtime's trace.
   */
  watchAgent(trace) {
    trace.addEventListener("event", (event) => {
      const detail = event.detail || {};
      if (detail.kind !== "run" || (detail.phase !== "start" && detail.phase !== "end")) {
        return;
      }
      if (detail.phase === "start") {
        this.agent.running += 1;
        const text = PrivacyGuard.mask(String(detail.input || "").replace(/\s+/g, " ").trim(), ClinicData.CASE.kept);
        if (text) {
          this.agent.asks = [text, ...this.agent.asks.filter((item) => item !== text)].slice(0, 3);
        }
      } else {
        this.agent.running = Math.max(0, this.agent.running - 1);
      }
      this.render();
    });
  }

  /**
   * Say what the agent is doing, from the live case and the runtime's open runs.
   *
   * :param state: The saved state.
   * :return: {text, acting}.
   */
  agentStatus(state) {
    if (state.demoState === "live") {
      const rows = this.desk.getBoard().rows.filter((row) => ClinicData.HOSPITALS.includes(row.site));
      const asked = rows.filter((row) => row.status !== "not_asked");
      const waiting = asked.filter((row) => row.status === "waiting");
      if (waiting.length) {
        return {acting: true, text: `Asking ${asked.length} ${asked.length === 1 ? "hospital" : "hospitals"} · ${asked.length - waiting.length} answered`};
      }
    }
    return this.agent.running ? {acting: true, text: "Working on your question"} : {acting: false, text: "Idle"};
  }

  /**
   * Count the requests the guard blocked and the replies it quarantined this session. The
   * live case's entries are kept as they are seen, so changing the demo state keeps them.
   *
   * :param state: The saved state.
   * :return: {blocked, quarantined}.
   */
  guardCounts(state) {
    if (state.demoState === "live") {
      for (const entry of this.desk.liveCase(state).entries) {
        if (entry.kind === "blocked" || entry.kind === "quarantined") {
          this.agent.guard.set(`${state.stateSince}|${entry.time}|${entry.kind}|${entry.site}`, entry.kind);
        }
      }
    }
    const kinds = [...this.agent.guard.values()];
    return {blocked: kinds.filter((kind) => kind === "blocked").length, quarantined: kinds.filter((kind) => kind === "quarantined").length};
  }

  /**
   * Draw the agent's block: what it is doing, how it answers, what the guard stopped,
   * and the last questions. Every question is masked before it is drawn.
   *
   * :param state: The saved state.
   * :return: The block.
   */
  agentBox(state) {
    const status = this.agentStatus(state);
    const guard = this.guardCounts(state);
    const stopped = [guard.blocked ? `${guard.blocked} blocked` : null, guard.quarantined ? `${guard.quarantined} quarantined` : null].filter(Boolean).join(" · ");
    const tokens = `${this.cost.total.toLocaleString("en-GB")} ${this.cost.total === 1 ? "token" : "tokens"}`;
    return h("section.agent-box" + (status.acting ? ".acting" : ""), {"aria-labelledby": "agent-title", title: `Agent: ${status.text}`},
      h("h2.side-label", {id: "agent-title"}, "Agent"),
      h("p.agent-status", {role: "status"}, h("span.agent-dot", {"aria-hidden": "true"}), h("span.row-label", {}, status.text)),
      h("dl.agent-facts", {},
        h("div", {}, h("dt", {}, "Mode"), h("dd", {}, this.assistant.key ? "Your key" : "Demo script", h("span.quiet", {}, ` · ${tokens}`))),
        h("div", {}, h("dt", {}, "Guard"), h("dd", {}, h("a", {href: "#/case/RR-0412/ledger"}, stopped || "Nothing blocked")))),
      h("h3.side-label", {}, "Recent asks"),
      this.agent.asks.length
        ? h("ul.agent-asks", {}, this.agent.asks.map((text) => h("li", {}, h("button.side-row", {type: "button", title: text, onclick: () => this.reopenAsk(text)}, icon("chat", 18), h("span.row-label", {}, text)))))
        : h("p.agent-none", {}, "Nothing asked yet"));
  }

  /**
   * Open Ask the desk with an earlier question in the chat box, ready to send again.
   *
   * :param text: The question, masked.
   */
  reopenAsk(text) {
    if (ClinicPage.phone()) {
      this.view.collapsed = true;
    }
    if (document.querySelector("#assistant-slot")) {
      this.render();
    } else {
      this.showAssistant();
    }
    const input = document.querySelector("#ns-input");
    if (input) {
      input.value = text;
      input.dispatchEvent(new Event("input", {bubbles: true}));
      input.focus();
    }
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
      const status = kase ? ClinicData.STATUSES[this.caseStatus(kase, state)] : null;
      return h("li.tab" + (route === current ? ".on" : ""), {},
        h("a", {href: route, "aria-current": route === current ? "page" : false},
          ClinicPage.tabLabel(route),
          status ? UI.badge(status.label, status.tone) : null),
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
    if (event.key === "Escape" && ClinicPage.phone() && !this.view.collapsed) {
      this.view.collapsed = true;
      this.render();
      document.querySelector(".menu-button")?.focus();
    }
    // "/" jumps to the search, as the sidebar's hint says, unless the nurse is typing.
    const target = event.target;
    const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.focusSearch();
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
